import std/[base64, json, locks, options, os, sets, strutils, tables, times, uri]
import qummy
import auth_middleware
import clock
import community_context
import community_time
import community/domain/community as communityDomain
import community/infrastructure/community_store
import community/infrastructure/invite as inviteStore
import community/infrastructure/join_request as joinRequestStore
import community/infrastructure/membership as membershipStore
import community/infrastructure/membership_sql as membershipSql
import config as edgeConfig
import config_routes
import errors as platformErrors
import flow_budget
import live
import logger
import quota_route
import ratelimit
import route_access
import security_headers
import server
import db/db
import hex
import sha256
import share/crypto
import share/store as shareStore
import session/write as sessionWrite
import session/application/detail as sessionDetail
import session/application/list as sessionList
import session/standings as sessionStandings
import session/schedule as sessionSchedule
import session/scoring as sessionScoring
import session/sides as sessionSides
import session/swap as sessionSwap
import token
import tournament/store as tournamentStore
import platform/ws_ticket as wsTicket
import platform/idempotency
import player/domain/player as playerDomain
import player/store as playerStore
import player/claim as playerClaim
import player/merge as playerMerge
import rating/domain/rating as ratingDomain
import rating/infrastructure/ingest as ratingIngest
import rating/infrastructure/ledger as ratingLedger
import rating/infrastructure/jobs as ratingJobs
import rating/infrastructure/tournament as ratingTournament
import rating/infrastructure/params as ratingParams
import rating/infrastructure/sources as ratingSources
import rating/read as ratingRead
import rating/recap as ratingRecap
import rating/domain/recap as recapDomain
import achievement/infrastructure/backfill as achievementBackfill
import account/domain/lifecycle as accountLifecycle
import account/domain/audit
import account/domain/roles
import account/infrastructure/audit_store
import account/infrastructure/oidc
import account/infrastructure/ops_token as opsToken

# The running build reports its version from the repository VERSION file, so a
# release and `GET /version` cannot drift. A build may override both values.
const
  appVersion* {.strdefine.} = staticRead("../../../VERSION").strip()
  appCommit* {.strdefine.} = "none"
import account/infrastructure/session_store
import platform/config/store

type
  IdentityEntry = object
    userId: string
    expires: float

  IdentityCache = ref object
    ## Token hash to user id for a few seconds. A browser sends one cookie and
    ## reuses it on every request, so without this the limiter's own identity
    ## check is a `SELECT` per request. The bound keeps random cookies from
    ## growing the table, and `lookups` is the count the suites read to prove
    ## that a rejected cookie does not reach the database.
    lock: Lock
    entries: Table[string, IdentityEntry]
    lookups: int

  App* = ref object
    db*: Db
    oidc*: OidcConfig
    keyring*: Keyring
    config*: ConfigCache
    limiter*: Limiter
    identityCache: IdentityCache
    flowBudget*: FlowBudget
    ratingJobs*: ratingJobs.RatingJobs
    hub*: LiveHub
    cookieSecure*: bool
    bootstrapOwner*: string

  AuthUser = object
    id*: string
    emailHash*: string
    displayName*: string
    isOwner*: bool
    token*: string

var application: App

# The community the current request acts on, once `scoped()` has resolved it.
# Each connection is served on one worker thread, so a threadvar cannot carry a
# tenant into the next request; `route()` clears it on both exits. Until it is
# set, `database()` is the plain pool.
var currentScopedDb {.threadvar.}: Db

proc database(): Db =
  ## The process pool, named once. A handler receives it from here instead of
  ## reaching for the global in every routine; the archcheck allowlist records
  ## this single routine as the documented exception (BE-06).
  ##
  ## While a request has a community installed, this is the scoped facade over
  ## the same pool, so every statement the handler and the modules behind it
  ## issue declares that community without threading a parameter through 108
  ## call sites. The facade owns no connection: `poolStats` and `close` behind it
  ## still answer about the pool.
  if currentScopedDb != nil: currentScopedDb else: application.db

# `route()` computes the quota label once and `send` hands it to the counter
# instead of deriving it again. Each connection is served on a single worker
# thread, so a threadvar cannot leak a label between requests.
var currentRouteLabel {.threadvar.}: string

proc b64url*(value: string): string =
  encode(value).replace('+', '-').replace('/', '_').strip(chars = {'='})

proc b64url*(value: openArray[byte]): string =
  var raw = newString(value.len)
  for index in 0 ..< value.len:
    raw[index] = char(value[index])
  b64url(raw)

proc evidenceEvent(action: string, communityId: string, user: AuthUser,
                   targetKind: string, targetId: string, after: JsonNode,
                   role: string): AuditEvent =
  ## The row every privileged write leaves. Field names outside the domain
  ## allowlist are dropped inside the adapter, never written. The role is what
  ## the membership actually granted, so a host write does not read as admin.
  auditEvent(action, communityId,
    actorId = user.id,
    actorRole = (if user.isOwner: "platform_owner"
                 elif role.len > 0: role
                 else: "admin"),
    targetKind = targetKind, targetId = targetId,
    requestId = currentRequestId()).withEvidence(
      newJObject(), after)

proc auditConn(conn: DbConn, action: string, communityId: string, user: AuthUser,
               targetKind: string, targetId: string,
               after: JsonNode = newJObject(), role = "") =
  ## Same evidence, written on the connection of the transaction that performs
  ## the privileged write, so the row and the write commit together.
  recordAuditConn(conn, evidenceEvent(action, communityId, user, targetKind,
    targetId, after, role))

proc auditConn(conn: DbConn, action: string, ctx: CommunityContext, user: AuthUser,
               targetKind: string, targetId: string,
               after: JsonNode = newJObject()) =
  ## Community route overload: the membership role is already resolved.
  auditConn(conn, action, ctx.communityId, user, targetKind, targetId, after,
    $ctx.role)

proc authAudit(action: string, user: AuthUser, outcome = arAllow,
               reason = "") =
  ## Auth events belong to no community, so the row carries none. The role is
  ## the platform one, because a lesson learned here is about a person's
  ## sessions, not about a membership.
  recordAudit(database(), auditEvent(action, communityId = "",
    actorId = user.id,
    actorRole = (if user.isOwner: "platform_owner" else: "member"),
    outcome = outcome, targetKind = "user", targetId = user.id,
    reason = reason, requestId = currentRequestId()))

proc authRejected(action, reason: string, userId = "") =
  ## A rejected attempt before any session exists: who is unknown unless the
  ## account was already resolved. Only the reason is kept, never the token.
  recordAudit(database(), auditEvent(action, communityId = "",
    actorId = userId, actorRole = "anonymous", outcome = arDeny,
    targetKind = (if userId.len > 0: "user" else: ""), targetId = userId,
    reason = reason, requestId = currentRequestId()))

type WriteRefusal* = object of CatchableError
  ## Raised inside `auditedWrite` when the write must not land but the route
  ## still has a normal 4xx answer. The transaction rolls back and the caller
  ## turns the refusal into the response.

proc auditedWrite(body: proc(tx: Db, conn: DbConn)) =
  ## One transaction for a privileged write and its evidence. The store helper
  ## receives a facade bound to this connection, so a helper that takes a `Db`
  ## cannot check out a second connection and commit before the audit row. If
  ## either the write or the audit fails, both roll back.
  database().tx(proc(conn: DbConn) =
    body(database().boundTo(conn), conn))

proc send(request: Request, status: int,
          headers: openArray[(string, string)], body: string) =
  ## Single response path: every response carries the security headers, so a new
  ## route cannot silently ship without CSP or nosniff. A response with a body
  ## is never cacheable either, and 204 is the one bodiless status that still
  ## needs the directive; a caller that set `Cache-Control` itself keeps it.
  var merged = @headers
  var declaresCache = false
  for pair in merged:
    if cmpIgnoreCase(pair[0], "Cache-Control") == 0:
      declaresCache = true
  if not declaresCache and (status == 204 or body.len > 0):
    merged.add(("Cache-Control", "no-store"))
  for pair in securityHeaders(application.cookieSecure):
    merged.add(pair)
  request.respond(status, merged, body)
  # The pool is sampled on every answer so `/metrics` reports the state of the
  # last request; a scrape-only read would need the listener to hold the pool.
  let pool = database().poolStats()
  recordPool(pool.size, pool.available, pool.inUse)
  discard recordResponse(request.httpMethod, request.path, status,
    currentRouteLabel, currentRequestId())

proc send(request: Request, status: int) =
  send(request, status, newSeq[(string, string)](), "")

proc send(request: Request, status: int, body: string) =
  send(request, status, @[("Content-Type", "application/json")], body)

proc jsonResponse(request: Request, status: int, body: JsonNode,
                  extra: openArray[(string, string)] = [],
                  cacheable = false) =
  ## A JSON body belongs to a session or a community, so `no-store` is the
  ## default; a caller that really wants a shared cache opts in.
  var headers = @[("Content-Type", "application/json")]
  if not cacheable:
    headers.add(("Cache-Control", "no-store"))
  for pair in extra:
    headers.add(pair)
  send(request, status, headers, $body)

proc sendProblem(request: Request, status: int, contentType: string,
                 body: platformErrors.Problem, extra: JsonNode = nil,
                 headers: openArray[(string, string)] = []) =
  ## `extra` adds members the envelope does not carry on every route (`issues`,
  ## `retryAfter`); it is merged over the canonical fields rather than replacing
  ## them, so the shape stays one shape.
  var node = parseJson(body.toJson())
  if extra != nil:
    for key, value in extra:
      node[key] = value
  var merged = @[("Content-Type", contentType)]
  for pair in headers:
    merged.add(pair)
  send(request, status, merged, $node)

proc problem(request: Request, status: int, code, detail: string,
             extra: JsonNode = nil,
             headers: openArray[(string, string)] = []) =
  ## One envelope for every rejection. The body is built by platform-lib so the
  ## shape, the i18nKey lookup and the detail redaction cannot drift per route.
  sendProblem(request, status, "application/problem+json",
    platformErrors.newProblem(status, code, platformErrors.i18nKeyFor(code),
      detail), extra, headers)

proc redactIssues(issues: JsonNode): JsonNode =
  ## The wizard renders each `detail` verbatim and the domain echoes the
  ## submitted values there, so every message goes through the same redactor as
  ## the envelope's own detail.
  result = newJArray()
  for issue in issues:
    if issue.kind != JObject:
      result.add(issue)
      continue
    var copy = newJObject()
    for key, value in issue:
      copy[key] = value
    if copy.hasKey("detail") and copy["detail"].kind == JString:
      copy["detail"] = %redact(copy["detail"].getStr())
    result.add(copy)

proc invalidBodyResponse(request: Request, code, detail: string,
                         snapshot: JsonNode) =
  ## A rejected tournament body keeps the field-level `issues` the wizard
  ## renders, but it is still a 4xx and must carry the one error envelope:
  ## status, code and i18nKey. The issues are an extension of that envelope,
  ## not a second body, so a client never has to read two shapes.
  var extra: JsonNode = nil
  if snapshot.hasKey("issues"):
    extra = newJObject()
    extra["issues"] = redactIssues(snapshot["issues"])
  problem(request, 400, code, detail, extra)

proc methodNotAllowed(request: Request) =
  ## A known path with an unsupported verb answers 405, so a caller can tell a
  ## typo apart from the 404 that hides a community it may not see.
  problem(request, 405, "METHOD", "")

proc routeNotFound(request: Request) =
  ## SQ-05: a shape the contract declares, asked with a verb that shape does
  ## not accept, is a 405. Before this the answer came from a second,
  ## hand-maintained list of sub-paths beside the dispatch chain, and a missed
  ## entry answered 404 for a route that exists. The generated contract is that
  ## list, and it is the same table the quota label reads.
  if contractShapeKnown(request.path):
    methodNotAllowed(request)
    return
  problem(request, 404, "NOT_FOUND", "route not found")

proc originNotAllowed(request: Request) =
  ## The one refusal for an origin outside the allowlist. The request chain and
  ## the WebSocket handshake reach it from different guards but answer alike.
  problem(request, 403, "CSRF_REJECTED", "origin is not allowed")

proc cookieValue(request: Request, name: string): string =
  let header = request.headers["Cookie"]
  for part in header.split(';'):
    let pair = part.strip().split('=', maxsplit = 1)
    if pair.len == 2 and pair[0] == name:
      return pair[1]
  ""

proc configSnapshot(): Snapshot =
  ## Every call probes `platform.config_version` before it can reuse the cache,
  ## so `route` takes one snapshot per request and hands it to the handler. This
  ## stays for helpers that read a single key and are called outside that chain.
  application.config.snapshot(database())

proc scoringPresets(snapshot: Snapshot): seq[sessionScoring.ScoringRules] =
  ## The platform list. It is reference data for the wizard, not a community
  ## setting, so every community sees the same formats.
  sessionScoring.parsePresets(
    snapshot.jsonValue(%*{}, keySessionScoringPresets))

proc findPreset(snapshot: Snapshot,
                id: string): Option[sessionScoring.ScoringRules] =
  for preset in scoringPresets(snapshot):
    if preset.id == id:
      return some(preset)
  none(sessionScoring.ScoringRules)

proc bodyJson(request: Request, snapshot: Snapshot): JsonNode =
  if request.body.len == 0:
    return %*{}
  # Refused before parsing: `parseJson` walks the nesting, so the depth can only
  # be checked on the raw text. `/auth/start` is unauthenticated and parses
  # before anything else, which is why this door enforces the limit.
  if jsonTooDeep(request.body,
      snapshot.intValue(%*{}, keySecurityMaxJsonDepth)):
    raise newException(ValueError, "body is nested too deeply")
  let parsed =
    try:
      parseJson(request.body)
    except JsonParsingError:
      raise newException(ValueError, "invalid JSON body")
  # Every route reads the body as an object. A valid scalar or array would reach
  # `hasKey` and raise a defect, which the handler reports as a 500.
  if parsed.kind != JObject:
    raise newException(ValueError, "body must be a JSON object")
  parsed

proc jsonBody(request: Request, snapshot: Snapshot,
              body: var JsonNode): bool =
  ## `false` means the 400 was already sent, so every handler branches the same
  ## way instead of repeating the try/except.
  try:
    body = bodyJson(request, snapshot)
    true
  except ValueError:
    problem(request, 400, "INVALID_BODY", "body must be JSON")
    false

proc optStr(body: JsonNode, key: string, fallback = ""): string =
  ## `getStr` answers "" on a kind mismatch, which silently drops a numeric
  ## value; a non-string is treated as absent instead.
  if body.kind == JObject and body.hasKey(key) and body[key].kind == JString:
    body[key].getStr()
  else:
    fallback

type
  RateIdentity = object
    ## The limiter key plus the address that minted it. The address travels
    ## with the key so the limiter can bound how many buckets one client owns.
    key: string
    address: string

const
  ## A validated cookie is reused for this many seconds before it is looked up
  ## again. Revocation already happens in `resolve` on the route that needs the
  ## user; this cache only decides the limiter key.
  identityCacheSeconds = 15.0
  ## Hard bound on the table. Reaching it evicts the entry closest to expiry,
  ## so random cookies cannot grow it without limit.
  identityCacheMaxEntries = 2048
  ## QAE-05: how many pending OIDC flows one address may hold. The rows are
  ## reclaimed by the janitor eventually, so without this cap one scripted
  ## minute writes hundreds of rows; 32 leaves room for a shared club network
  ## and still bounds one address to a few dozen rows per flow lifetime.
  maxPendingFlowsPerAddress* = 32
  ## The session cookie carries its lifetime in seconds; the registry stores
  ## days. Named so the conversion is not a magic number at the call site
  ## (SQ-20).
  secondsPerDay = 86400

proc newIdentityCache(): IdentityCache =
  result = IdentityCache(entries: initTable[string, IdentityEntry]())
  initLock(result.lock)

proc identityLookups(cache: IdentityCache): int =
  ## How many token-to-user lookups reached the database. A test reads this to
  ## prove that a rejected cookie does not query `account.sessions`.
  acquire(cache.lock)
  try:
    result = cache.lookups
  finally:
    release(cache.lock)

proc knows(cache: IdentityCache, token: string, now: float): bool =
  ## True when the token was validated recently. The pre-limit consults this
  ## first, so a browser that keeps the same cookie costs one lookup per
  ## window instead of one per request.
  let key = sha256Hex(token)
  acquire(cache.lock)
  try:
    let entry = cache.entries.getOrDefault(key)
    result = entry.userId.len > 0 and entry.expires > now
  finally:
    release(cache.lock)

proc cachedUserId(cache: IdentityCache, db: Db, token: string, idleDays: int,
                  now: float): Option[string] =
  ## Validates a token once per window and bounds the table. Called without
  ## the cache lock so a slow PostgreSQL round trip never serialises other
  ## requests' cache hits.
  let key = sha256Hex(token)
  acquire(cache.lock)
  try:
    let entry = cache.entries.getOrDefault(key)
    if entry.userId.len > 0 and entry.expires > now:
      return some(entry.userId)
    if entry.userId.len > 0:
      cache.entries.del(key)
    inc cache.lookups
  finally:
    release(cache.lock)
  let found = validUserId(db, token, idleDays)
  if found.isSome:
    acquire(cache.lock)
    try:
      if cache.entries.len >= identityCacheMaxEntries:
        var oldestKey = ""
        var oldest = 0.0
        for candidate, entry in cache.entries:
          if oldestKey.len == 0 or entry.expires < oldest:
            oldestKey = candidate
            oldest = entry.expires
        if oldestKey.len > 0:
          cache.entries.del(oldestKey)
      cache.entries[key] = IdentityEntry(userId: found.get,
        expires: now + identityCacheSeconds)
    finally:
      release(cache.lock)
  found

const identityPreLimitFactor* = 4

proc rateLimited(request: Request, decision: Decision) =
  ## A 429 is not a second shape: it is the same envelope with `retryAfter`
  ## added, and the header repeats it for clients that do not read the body.
  problem(request, 429, "RATE_LIMITED", "too many requests",
    %*{"retryAfter": decision.retryAfter},
    [("Retry-After", $decision.retryAfter), ("Cache-Control", "no-store")])

proc preLimit(request: Request, snapshot: Snapshot, address: string,
              now: float): bool =
  ## Address budget charged only before a database validation. A genuine
  ## browser is validated once per cache window, so a busy NAT of signed-in
  ## users is far below it; an unknown cookie is validated on every request it
  ## arrives on, so this is what stops random cookies before a query. `true`
  ## means the 429 was already sent.
  let limit = snapshot.intValue(%*{}, keySecurityRateLimitPerMinute) *
    identityPreLimitFactor
  let budget = application.limiter.hit("identity|" & address, limit, now,
    address)
  if budget.allowed:
    return false
  rateLimited(request, budget)
  true

proc requestIdentity(request: Request, snapshot: Snapshot,
                     address: string): RateIdentity =
  ## Production sits behind a CDN edge, so the TCP-derived address is the same
  ## for everyone and a per-address quota would be a platform-wide quota. A
  ## genuine session is keyed by its user id; an anonymous caller, and any
  ## client that presents an unknown, expired or malformed cookie, keeps the
  ## address. The cookie only becomes a key after `account.sessions` confirms
  ## it, so rotating a random cookie cannot mint buckets.
  let token = cookieValue(request, "majadu_session")
  if token.len > 0:
    let idleDays = snapshot.intValue(%*{}, keySessionIdleDays)
    try:
      let userId = application.identityCache.cachedUserId(database(),
        token, idleDays, utcNow().toTime.toUnixFloat)
      if userId.isSome:
        recordIdentitySource("cookie")
        return RateIdentity(key: "user:" & userId.get, address: address)
    except DbError:
      # A session lookup that cannot reach the database must not turn a read
      # into a 500: the address path is a safe, coarser fallback.
      discard
  # An anonymous caller, or a cookie the database did not confirm, is named by
  # the edge when a trusted proxy asserted an address and by the TCP peer
  # otherwise. The metric makes a misconfigured trusted-proxy list visible:
  # everything collapses to `peer` and the per-viewer budget becomes one global
  # budget.
  let source =
    if edgeConfig.forwardedIp(request, edgeConfig.trustedProxies()).len > 0:
      "header"
    else:
      "peer"
  recordIdentitySource(source)
  RateIdentity(key: address, address: address)

proc quota(request: Request, snapshot: Snapshot, scope, key, address: string,
           limit: int, evictable = false): bool =
  ## One limiter call and one 429 for every budget. `scope` names the bucket and
  ## `key` is what is counted inside it, so the route budget, a share link and an
  ## invite request share the window and the body instead of each keeping their
  ## own copy. `true` means the 429 was already sent.
  let budget = application.limiter.hit(scope & "|" & key, limit,
    utcNow().toTime.toUnixFloat, address, evictable)
  if budget.allowed:
    return false
  rateLimited(request, budget)
  true

proc quota(request: Request, snapshot: Snapshot, scope: string,
           identity: RateIdentity, limit: int, evictable = false): bool =
  quota(request, snapshot, scope, identity.key, identity.address, limit,
    evictable)

proc sessionCookie(token: string, snapshot: Snapshot): string =
  let days = snapshot.intValue(%*{}, keySessionAbsoluteDays)
  result = "majadu_session=" & token &
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" & $(days * secondsPerDay)
  if application.cookieSecure:
    result.add("; Secure")

proc clearCookie*(name: string, secure: bool): string =
  ## Expires a cookie with the attributes it was set with, Secure included: a
  ## clear without the flag does not name the cookie the browser holds.
  result = name & "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
  if secure:
    result.add("; Secure")

proc authFlowCookie(state: string): string =
  ## Binds an OIDC flow to the browser that started it. Without it an attacker
  ## can start the flow themselves and hand the callback URL to a victim, who
  ## then ends up signed in as the attacker (login CSRF). The value is a hash of
  ## the state, so the cookie is useless on its own and a mismatch is cheap.
  ## No Max-Age on purpose: this is a session cookie, and the flow row in the
  ## database already carries the expiry.
  result = "majadu_auth_flow=" & sha256Hex(state) &
    "; Path=/; HttpOnly; SameSite=Lax"
  if application.cookieSecure:
    result.add("; Secure")

proc createSessionToken(userId: string, snapshot: Snapshot): string =
  let days = snapshot.intValue(%*{}, keySessionAbsoluteDays)
  createSession(database(), userId, days)

proc currentUser(request: Request, snapshot: Snapshot): Option[AuthUser] =
  let token = cookieValue(request, "majadu_session")
  if token.len == 0:
    return none(AuthUser)
  let idleDays = snapshot.intValue(%*{}, keySessionIdleDays)
  let user = resolve(database(), token, idleDays)
  if user.isNone:
    return none(AuthUser)
  some(AuthUser(
    id: user.get.userId,
    emailHash: user.get.emailHash,
    displayName: user.get.displayName,
    isOwner: user.get.isPlatformOwner,
    token: token,
  ))

proc requireUser(request: Request, snapshot: Snapshot): Option[AuthUser] =
  result = currentUser(request, snapshot)
  if result.isNone:
    problem(request, 401, "UNAUTHENTICATED", "login required")

proc actorOf(user: AuthUser): Actor =
  Actor(userId: user.id, isPlatformOwner: user.isOwner,
    sessionToken: user.token)

proc decide(user: AuthUser, slug: string,
            access: Access): (Gate, Option[CommunityContext]) =
  ## Membership is resolved before the gate so a foreign slug is a 404, not a
  ## 403 that confirms the community exists.
  let ctx = loadCommunity(database(), user.id, slug)
  (gate(access, some(actorOf(user)), ctx), ctx)

proc respondGate(request: Request, decision: Gate) =
  problem(request, statusFor(decision), codeFor(decision), codeFor(decision))

proc denyAudit(user: AuthUser, community: Option[CommunityContext],
               slug: string) =
  ## A refused request from an authenticated principal leaves one row. Without
  ## it a member walking another community's surface, or a script probing a
  ## route it may not use, leaves only a counter nobody scrapes.
  ##
  ## Anonymous refusals are not recorded here: they have no actor and their
  ## volume is one row per scanner request. The route is the matched contract
  ## shape, never the raw path, so the evidence cannot carry a slug-shaped
  ## invention. A failed insert must not turn the refusal into a 500.
  let communityId = if community.isSome: community.get.communityId else: ""
  let role =
    if user.isOwner: "platform_owner"
    elif community.isSome: $community.get.role
    else: "member"
  # This runs before `scoped()` installs the request tenant, so the write must
  # name its community here or the row lands with no tenant: under the policy
  # set the insert fails its `with check`, the `DbError` below swallows it, and
  # the refusal that exists to leave a trace leaves none.
  let sink =
    if community.isSome: database().scoped(community.get.communityId)
    else: database()
  try:
    recordAudit(sink, auditEvent("authz.denied", communityId,
      actorId = user.id, actorRole = role, outcome = arDeny,
      targetKind = "route", targetId = currentRouteLabel,
      reason = "denied " & currentRouteLabel,
      requestId = currentRequestId()).withEvidence(newJObject(),
        %*{"route": currentRouteLabel, "slug": slug}))
  except DbError as error:
    logError("denied request not audited",
      [("error", error.msg), ("route", currentRouteLabel)])

proc authorizeUrl(config: OidcConfig, state, nonce, challenge: string): string =
  let separator = if '?' in config.authorizeUrl: "&" else: "?"
  config.authorizeUrl & separator &
    "client_id=" & encodeUrl(config.clientId) &
    "&redirect_uri=" & encodeUrl(config.redirectUri) &
    "&response_type=code&scope=openid%20email%20profile" &
    "&state=" & encodeUrl(state) &
    "&nonce=" & encodeUrl(nonce) &
    "&code_challenge=" & encodeUrl(challenge) &
    "&code_challenge_method=S256"

proc startAuth(request: Request, snapshot: Snapshot) =
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  let returnTo = optStr(body, "returnTo", "/")
  let safeReturn = safeReturnPath(returnTo)
  let ttl = snapshot.intValue(%*{}, keyAuthFlowTtlMinutes)
  let started = utcNow()
  let now = started.toTime.toUnixFloat
  let expires = (started + minutes(ttl)).toTime.toUnixFloat
  # QAE-05: the address budget is charged here, before the row is written, so
  # an address that already holds the cap cannot add another pending flow. The
  # slot is reserved once the state exists, and the callback or the expiry
  # frees it.
  let address = clientIp(request, trustedProxies())
  let state = newOpaqueToken()
  let stateKey = sha256Hex(state)
  let wait = application.flowBudget.admit(stateKey, address, expires, now,
    maxPendingFlowsPerAddress)
  if wait > 0:
    rateLimited(request, Decision(allowed: false, retryAfter: wait))
    return
  let nonce = newOpaqueToken()
  let verifier = newOpaqueToken()
  let challenge = b64url(sha256Raw(verifier))
  let (keyId, encrypted) = encryptWith(application.keyring, verifier, state)
  try:
    discard database().execUpdate(
      """insert into auth.oauth_flows
         (state_hash, nonce_hash, code_verifier_enc, key_id, return_to, expires_at)
         values (decode($1,'hex'), decode($2,'hex'), decode($3,'hex'), $4, $5,
                 now() + make_interval(mins => $6))""",
      @[textParam(sha256Hex(state)), textParam(sha256Hex(nonce)),
        textParam(bytesHex(encrypted)), textParam(keyId),
        textParam(safeReturn), intParam(ttl.int64)])
  except DbError:
    # The row did not land, so the reserved slot must not be held until expiry.
    application.flowBudget.release(stateKey)
    raise
  jsonResponse(request, 200, %*{
    "authorizeUrl": authorizeUrl(application.oidc, state, nonce, challenge),
  }, [("Set-Cookie", authFlowCookie(state))])

proc finishAuth(request: Request, snapshot: Snapshot) =
  let code = request.queryParams["code"]
  let state = request.queryParams["state"]
  if code.len == 0 or state.len == 0:
    problem(request, 400, "INVALID_CALLBACK", "code and state are required")
    return
  let stateKey = sha256Hex(state)
  # Checked before the flow row is consumed, so a callback posted from a foreign
  # browser cannot burn a flow that belongs to someone else.
  if cookieValue(request, "majadu_auth_flow") != stateKey:
    authRejected("auth.login.rejected", "flow cookie missing or foreign")
    problem(request, 400, "INVALID_STATE",
      "flow not found, expired or already used")
    return
  # One-shot read: the row is deleted even when the tokens below fail, so a
  # replayed callback can never reuse a flow. Expiry is evaluated by the database.
  let row = database().queryOne(
    """with deleted as (
         delete from auth.oauth_flows
         where state_hash = decode($1,'hex') and expires_at > now()
         returning nonce_hash, code_verifier_enc, key_id, return_to)
       select encode(nonce_hash,'hex') as nonce_hash,
              encode(code_verifier_enc,'hex') as verifier_enc,
              key_id, return_to
       from deleted""",
    @[textParam(stateKey)])
  # The delete above is one-shot: whether the row was there or not, this state
  # no longer holds a pending flow, so its address gets the slot back.
  application.flowBudget.release(stateKey)
  if row.isNone:
    problem(request, 400, "INVALID_STATE", "flow not found, expired or already used")
    return
  let flow = row.get
  var verifier = ""
  try:
    # The key that encrypted the verifier, not the key that happens to be
    # active now: a rotation between start and finish must not break the login.
    verifier = decryptWith(application.keyring, flow.get("key_id"),
      hexBytes(flow.get("verifier_enc")), state)
  except ShareKeyError:
    problem(request, 500, "KEY_ERROR", "cannot decrypt flow")
    return
  var idToken = ""
  try:
    idToken = exchangeCode(application.oidc, code, verifier)
  except CatchableError as error:
    logError("token exchange failed",
      [("error", error.msg), ("path", request.path)])
    problem(request, 400, "TOKEN_EXCHANGE_FAILED", "token exchange failed")
    return
  var claims: JsonNode
  try:
    claims = verifyIdTokenWithRefresh(application.oidc, idToken,
      application.oidc.issuer, application.oidc.clientId, "",
      utcNow().toTime.toUnix)
  except CatchableError as error:
    authRejected("auth.login.rejected", "invalid id token")
    logError("id token rejected",
      [("error", error.msg), ("path", request.path)])
    problem(request, 401, "INVALID_ID_TOKEN", "id token is invalid")
    return
  # A provider that omits a claim the flow reads is refused with the same 401 as
  # a bad token. Without this check the read below is a KeyError, which the
  # handler reports as a 500.
  for claim in ["sub", "nonce", "email"]:
    if not claims.hasKey(claim):
      authRejected("auth.login.rejected", "id token has no " & claim)
      problem(request, 401, "INVALID_ID_TOKEN", "id token is invalid")
      return
  if sha256Hex(claims["nonce"].getStr()) != flow.get("nonce_hash"):
    authRejected("auth.login.rejected", "nonce mismatch")
    problem(request, 401, "NONCE_MISMATCH", "nonce mismatch")
    return
  let subject = claims["sub"].getStr()
  let tombstone = database().queryOne(
    """select id, email_hash from platform.user where google_sub = $1""",
    @[textParam(sha256Hex(subject))])
  if tombstone.isSome and accountLifecycle.isAnonymized(
      tombstone.get.get("email_hash"), tombstone.get.get("id")):
    authRejected("auth.login.rejected", "account anonymized",
      tombstone.get.get("id"))
    problem(request, 403, "ACCOUNT_ANONYMIZED", "this account was deactivated")
    return
  # One normalization for the whole flow: invites are stored lowercased, so a
  # provider that echoes the address with different capitals would otherwise
  # never match its pending row.
  let email = claims["email"].getStr().strip().toLowerAscii()
  let displayName =
    if claims.hasKey("name"): claims["name"].getStr() else: email
  let owner = application.bootstrapOwner.len > 0 and email == application.bootstrapOwner
  let userRow = database().queryOne(
    """insert into platform.user
       (google_sub, email_hash, display_name, is_platform_owner)
       values ($1, $2, $3, $4)
       on conflict (google_sub) do update
         set display_name = excluded.display_name,
             is_platform_owner = platform.user.is_platform_owner
                                 or excluded.is_platform_owner
       returning id, is_platform_owner""",
    @[textParam(subject), textParam(sha256Hex(email)),
      textParam(displayName), boolParam(owner)])
  if userRow.isNone:
    problem(request, 500, "USER_UPSERT_FAILED", "cannot create user")
    return
  # Invitations bound to this address (including the first-admin invite created
  # with the community) are honoured at login. Only a membership this login
  # created is audited: a returning member already holds the grant, and a second
  # `community.join` row would claim they joined twice.
  let loginUser = AuthUser(id: userRow.get.get("id"),
    isOwner: userRow.get.get("is_platform_owner") == "t")
  database().tx(proc(conn: DbConn) =
    let granted = inviteStore.acceptPendingForEmail(database().boundTo(conn),
      loginUser.id, sha256Hex(email))
    for grant in granted:
      # One row per grant, and each row declares its own community through the
      # facade before it is written. `auditConn(conn, ...)` cannot do that: the
      # tenant setting lives on the session, so the connection still carries the
      # last community the loop above claimed. Under the policy set `with check`
      # refuses a row for any other community, `statusForSqlState` turns 42501
      # into a 500, and the membership rows roll back with it.
      recordAudit(database().scoped(grant.communityId).boundTo(conn),
        evidenceEvent("community.join", grant.communityId, loginUser,
          "community", grant.communityId, %*{"role": grant.role},
          grant.role)))
  let token = createSessionToken(userRow.get.get("id"), snapshot)
  authAudit("auth.login", AuthUser(id: userRow.get.get("id"),
    isOwner: userRow.get.get("is_platform_owner") == "t"))
  send(request, 302,
    @[("Location", safeReturnPath(flow.get("return_to"))),
      ("Set-Cookie", sessionCookie(token, snapshot)),
      ("Set-Cookie",
        clearCookie("majadu_auth_flow", application.cookieSecure))], "")

proc listAuthSessions(request: Request, snapshot: Snapshot) =
  let user = requireUser(request, snapshot)
  if user.isNone: return
  var items = newJArray()
  # REL-BE-10: the same configured cap `pageParams` applies to every other list
  # route. A device past the cap drops off this page; it is still a live session
  # and still listed by `revoke others`, which is the only action this route
  # offers.
  let cap = snapshot.intValue(%*{}, keyApiPageSizeMax)
  for row in listSessions(database(), user.get.id, user.get.token, cap):
    items.add(%*{"id": row.id, "createdAt": row.createdAt,
      "lastSeenAt": row.lastSeenAt, "current": row.current})
  jsonResponse(request, 200, %*{"items": items})

proc revokeOtherSessions(request: Request, snapshot: Snapshot) =
  let user = requireUser(request, snapshot)
  if user.isNone: return
  # The revoke and its evidence share one transaction: a crash between them
  # would otherwise leave a privileged write with no row in account.audit.
  auditedWrite(proc(tx: Db, conn: DbConn) =
    revokeOthers(tx, user.get.id, user.get.token)
    auditConn(conn, "auth.sessions.revoke_others", "", user.get, "user",
      user.get.id, newJObject(),
      (if user.get.isOwner: "platform_owner" else: "member")))
  application.hub.revokePrincipal(user.get.id)
  send(request, 204)

proc me(request: Request, snapshot: Snapshot) =
  let user = requireUser(request, snapshot)
  if user.isNone: return
  ## The body names the caller, so a shared cache must never hold it.
  jsonResponse(request, 200, %*{
    "id": user.get.id,
    "displayName": user.get.displayName,
    "platformOwner": user.get.isOwner,
  })

proc logout(request: Request, snapshot: Snapshot) =
  let token = cookieValue(request, "majadu_session")
  let user = currentUser(request, snapshot)
  # Logging out deletes rows, so the evidence belongs to that transaction too.
  # A cookie with no live session behind it still answers 204 and writes nothing.
  if user.isSome:
    auditedWrite(proc(tx: Db, conn: DbConn) =
      if token.len > 0:
        revoke(tx, token)
      auditConn(conn, "auth.logout", "", user.get, "user", user.get.id,
        newJObject(), (if user.get.isOwner: "platform_owner" else: "member")))
  elif token.len > 0:
    revoke(database(), token)
  # Sockets and every ticket of the principal close with the session.
  if user.isSome:
    application.hub.revokePrincipal(user.get.id)
  send(request, 204, @[("Set-Cookie",
    clearCookie("majadu_session", application.cookieSecure))], "")

proc ownerOnly(request: Request, snapshot: Snapshot): Option[AuthUser] =
  ## Platform-owner management routes: 401 before 403, never a community check.
  result = requireUser(request, snapshot)
  if result.isNone:
    return
  if not result.get.isOwner:
    problem(request, 403, "FORBIDDEN", "platform owner only")
    return none(AuthUser)

proc scoped(request: Request, snapshot: Snapshot, slug: string,
            access: Access): Option[(AuthUser, CommunityContext)] =
  ## The shared preamble of every `/c/{slug}/...` prefix: resolve the caller,
  ## load the membership and answer the gate. A foreign slug stays a 404, so
  ## the role check never confirms that a community exists.
  let user = requireUser(request, snapshot)
  if user.isNone:
    return none((AuthUser, CommunityContext))
  let (decision, ctx) = decide(user.get, slug, access)
  if decision != gAllowed:
    if decision == gForbidden:
      denyAudit(user.get, ctx, slug)
    respondGate(request, decision)
    return none((AuthUser, CommunityContext))
  # Every `/c/{slug}/...` arm reaches the handler below through this one
  # routine, so the community is installed here once instead of being passed to
  # 64 `tx` sites. Anything the handler reads or writes afterwards declares this
  # community to the database, and a statement that forgets its own predicate
  # still cannot reach another community's rows.
  currentScopedDb = database().scoped(ctx.get.communityId)
  some((user.get, ctx.get))

proc createCommunity(request: Request, snapshot: Snapshot) =
  let user = ownerOnly(request, snapshot)
  if user.isNone:
    return
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  let slug = optStr(body, "slug")
  let name = optStr(body, "name")
  let adminEmail = optStr(body, "adminEmail")
  let rawTimezone = optStr(body, "timezone")
  let timezone = if rawTimezone.len > 0: some(rawTimezone) else: none(string)
  let check = communityDomain.checkCreate(slug, name, adminEmail,
    snapshot.stringValue(%*{}, keyCommunityDefaultTimezone), timezone)
  if check.problems.len > 0:
    problem(request, 400, "INVALID_COMMUNITY", $check.problems[0])
    return
  # The zone decides which calendar day a session belongs to, so an unknown name
  # is a bad request, not a value to store and fail on later.
  if not validTimezone(database(), check.timezone):
    problem(request, 400, "INVALID_COMMUNITY",
      "timezone is not a known IANA zone")
    return
  var created: communityStore.CreateResult
  auditedWrite(proc(tx: Db, conn: DbConn) =
    created = communityStore.create(tx, check.slug, name.strip(),
      adminEmail, check.timezone, user.get.id)
    if created.status == csOk:
      auditConn(conn, "community.create", created.communityId, user.get,
        "community", created.communityId, %*{"slug": check.slug}))
  case created.status
  of csSlugTaken:
    problem(request, 409, "SLUG_TAKEN", "community slug already exists")
  of csOk:
    jsonResponse(request, 201, %*{
      "id": created.communityId,
      "slug": check.slug,
      "name": name.strip(),
      "timezone": check.timezone,
    })

proc listCommunities(request: Request,
                    snapshot: Snapshot) =
  ## The caller's own memberships. The route has no `{slug}`, so dispatch never
  ## installs a tenant and the membership join below matched nothing under the
  ## policy set: every signed-in user got `{"items":[]}` and the web client,
  ## which takes its membership list from here, landed on the empty state. The
  ## root table names the communities; this user's role in each is read on a
  ## facade that declares it. Same order, same four fields, same empty answer.
  let user = requireUser(request, snapshot)
  if user.isNone: return
  var items = newJArray()
  for community in database().query(
      "select id, slug, name from platform.community order by slug"):
    let communityId = community.get("id")
    let member = database().scoped(communityId).queryOne(
      """select role from community.membership
         where community_id = $1::uuid and user_id = $2::uuid""",
      @[textParam(communityId), textParam(user.get.id)])
    if member.isNone:
      continue
    items.add(%*{"id": community.get("id"), "slug": community.get("slug"),
      "name": community.get("name"), "role": member.get.get("role")})
  jsonResponse(request, 200, %*{"items": items})

proc jsonString(body: JsonNode, key: string): string =
  if body[key].kind != JString:
    raise newException(ValueError, key & " must be a string")
  body[key].getStr()

proc validSessionDate(value: string): bool =
  ## A real calendar day in YYYY-MM-DD; the round trip rejects 2026-02-30.
  try:
    parse(value, "yyyy-MM-dd", utc()).format("yyyy-MM-dd") == value
  except TimeParseError:
    false

proc normalizeClockTime(value: string): Option[string] =
  ## Two-digit fields, so "9:00" is refused rather than guessed. Some write
  ## responses format a `time::text` as HH:MM:SS, so that shape round-trips;
  ## non-zero seconds are refused because the column only stores minutes.
  for pattern in ["HH:mm", "HH:mm:ss"]:
    try:
      let parsed = parse(value, pattern, utc())
      if parsed.format(pattern) == value and parsed.second == 0:
        return some(parsed.format("HH:mm"))
    except TimeParseError:
      discard
  none(string)

proc idempotencyKey(communityId, key, resource: string): string =
  ## The key is scoped to the resource the write touches. Without the resource,
  ## the same key and body sent to two different sessions or tournaments
  ## replayed the first response and left the second unchanged.
  scopedKey(communityId & (if resource.len > 0: "/" & resource else: ""), key)

type
  WriteKey = object
    ## One write's claim on `platform.idempotency_keys`. Claim, release, and
    ## complete read the same four fields, so they cannot disagree about which
    ## row they own; a hand-typed scope per branch used to let them.
    userId: string
    communityId: string
    key: string
    resource: string

proc storageKey(w: WriteKey): string =
  ## The single place that turns a claim into the row's key.
  idempotencyKey(w.communityId, w.key, w.resource)

proc release(w: WriteKey) =
  ## A failed attempt must not own the key: the retry with a corrected body
  ## would otherwise answer 409 for the rest of the TTL. It stays on the pool on
  ## purpose: every caller decides a refusal only after the write's transaction
  ## is finished, and a delete inside a transaction that is about to roll back
  ## would be rolled back with it and leave the key owned.
  if w.key.len == 0:
    return
  idempotency.release(database(), w.userId, storageKey(w))

proc complete(w: WriteKey, status: int, body: JsonNode, tx: Db) =
  ## Stores the response under the row the claim took, so a replay returns it.
  ## `tx` must be the write's own transaction: bookkeeping on a second
  ## connection leaves a window where the write committed and the key still reads
  ## as in progress, and every retry then answers 409 for the rest of the TTL.
  ## Bookkeeping and write therefore commit or roll back together.
  if w.key.len == 0:
    return
  complete(tx, w.userId, storageKey(w), status, body)

proc claimWrite(request: Request, ctx: CommunityContext, user: AuthUser,
                resource = ""): Option[WriteKey] =
  ## None means the answer was already sent: a replay of the same body gets the
  ## stored response, and the same key with a different body gets a 409. Some
  ## means the caller owns the key and must do the work.
  let w = WriteKey(userId: user.id, communityId: ctx.communityId,
    key: request.headers["Idempotency-Key"], resource: resource)
  if w.key.len == 0:
    return some(w)
  let entry = claim(database(), w.userId, storageKey(w),
    bodyHash(request.body))
  case entry.status
  of idempotencyNew:
    some(w)
  of idempotencyReplay:
    jsonResponse(request, entry.statusCode, entry.response)
    none(WriteKey)
  of idempotencyInProgress:
    problem(request, 409, "IDEMPOTENCY_IN_PROGRESS",
      "this key is still being processed; retry shortly",
      %*{"retryAfter": 2}, [("Retry-After", "2")])
    none(WriteKey)
  of idempotencyConflict:
    problem(request, 409, "IDEMPOTENCY_CONFLICT",
      "this key was used with a different body")
    none(WriteKey)

proc createSession(request: Request, ctx: CommunityContext, user: AuthUser,
                   snapshot: Snapshot) =
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  var title = ""
  var date = ""
  var startTime = "00:00"
  var presetId = ""
  var slot = snapshot.intValue(%*{}, keySessionSlotMinutesDefault)
  try:
    # `getStr`/`getInt` answer their default on a kind mismatch, so each field
    # is type-checked before it is read: a numeric title must not become "".
    if body.hasKey("title"): title = jsonString(body, "title")
    if body.hasKey("date"): date = jsonString(body, "date")
    if body.hasKey("startTime"): startTime = jsonString(body, "startTime")
    if body.hasKey("scoringPreset"): presetId = jsonString(body, "scoringPreset")
    if body.hasKey("slotMinutes"):
      if body["slotMinutes"].kind != JInt:
        raise newException(ValueError, "slotMinutes must be an integer")
      slot = body["slotMinutes"].getInt()
  except ValueError:
    problem(request, 400, "INVALID_BODY",
      "title, date, startTime, scoringPreset and slotMinutes must have the documented types")
    return
  # Without these checks the insert reached PostgreSQL and a bad date, time or
  # slot became a 500. The contract already documents a 400 for this route.
  if not validSessionDate(date):
    problem(request, 400, "INVALID_BODY", "date must be a real YYYY-MM-DD day")
    return
  let clock = normalizeClockTime(startTime)
  if clock.isNone:
    problem(request, 400, "INVALID_BODY", "startTime must be HH:MM or HH:MM:SS")
    return
  startTime = clock.get
  if slot < 1 or slot > 240:
    problem(request, 400, "INVALID_BODY", "slotMinutes must be between 1 and 240")
    return
  try:
    # A blank title used to be stored as-is, so the list showed nameless
    # drafts; the create form always sends one.
    title = sessionWrite.parseTitle(title)
  except ValueError as error:
    logWarn("session title rejected",
      [("error", error.msg), ("path", request.path)])
    problem(request, 400, "INVALID_BODY", error.msg)
    return
  if presetId.len == 0:
    presetId = snapshot.stringValue(ctx.settings, keySessionDefaultScoringPreset)
  let chosen = findPreset(snapshot, presetId)
  if chosen.isNone:
    problem(request, 400, "INVALID_PRESET", "unknown scoring preset")
    return
  # Claim the key only once the body is known to be valid: a 400 must not leave
  # the key owned, or every retry would answer 409 for the rest of the day.
  let claimed = claimWrite(request, ctx, user)
  if claimed.isNone:
    return
  let w = claimed.get
  var row: Option[Row]
  var created: JsonNode
  auditedWrite(proc(tx: Db, conn: DbConn) =
    row = sessionWrite.create(tx, ctx.communityId, title, date, startTime,
      slot, presetId, $sessionScoring.rulesJson(chosen.get))
    if row.isSome:
      auditConn(conn, "session.create", ctx, user, "session",
        row.get.get("id"),
        %*{"title": row.get.get("title"), "date": row.get.get("session_date"),
            "status": row.get.get("status")})
      created = %*{
        "id": row.get.get("id"),
        "title": row.get.get("title"),
        "date": row.get.get("session_date"),
        "status": row.get.get("status"),
      }
      # The key is settled on this transaction, so a crash right after the
      # commit cannot leave the write applied and the key owned.
      w.complete(201, created, tx))
  if row.isNone:
    # Nothing was written, so release the key instead of leaving it owned until
    # the TTL turns every retry into a 409.
    w.release()
    problem(request, 400, "INVALID_SESSION", "cannot create session")
    return
  jsonResponse(request, 201, created)

proc pageParams(request: Request, snapshot: Snapshot): tuple[limit, offset: int] =
  ## One clamp for every list route: a value outside the range is pulled to the
  ## nearest bound instead of silently falling back, so the page a caller asks
  ## for is the page it gets.
  let fallback = snapshot.intValue(%*{}, keyApiPageSizeDefault)
  let pageSizeMax = snapshot.intValue(%*{}, keyApiPageSizeMax)
  var requested = fallback
  let limitParam = request.queryParams["limit"]
  if limitParam.len > 0:
    try:
      requested = parseInt(limitParam)
    except ValueError:
      requested = fallback
  result.limit = max(1, min(requested, pageSizeMax))
  let offsetMax = snapshot.intValue(%*{}, keyApiPageOffsetMax)
  let offsetParam = request.queryParams["offset"]
  if offsetParam.len > 0:
    try:
      result.offset = max(0, min(parseInt(offsetParam), offsetMax))
    except ValueError:
      result.offset = 0

proc pagedJson(request: Request, items: JsonNode, total, limit,
               offset: int) =
  ## The one page envelope every collection route answers. `nextCursor` is the
  ## next offset when more rows remain, and an empty string on the last page,
  ## so a client follows the same rule on every list.
  let nextCursor =
    if offset + items.len < total: $(offset + limit) else: ""
  jsonResponse(request, 200, %*{"items": items, "total": total,
    "nextCursor": nextCursor})

proc sessionStatusFilter(request: Request): string =
  ## An unknown status is not a filter. The route validates against the column
  ## check constraint so a typo narrows nothing instead of answering 400 for a
  ## read the caller already knows how to retry.
  let status = request.queryParams["status"].strip()
  if status in ["draft", "locked", "published", "completed", "archived"]:
    status
  else:
    ""

proc listSessions(request: Request, ctx: CommunityContext,
                  snapshot: Snapshot) =
  ## One page, never a silently truncated history: the caller pages with
  ## `offset` and filters on the server, so a search is not limited to the
  ## newest page.
  let (limit, offset) = pageParams(request, snapshot)
  var date = request.queryParams["date"]
  if date.len > 0 and not validSessionDate(date):
    date = ""
  let q = request.queryParams["q"].strip()
  let status = sessionStatusFilter(request)
  var items = newJArray()
  for row in sessionList.page(database(), ctx.communityId, date, q, status,
      limit, offset):
    items.add(%*{"id": row.get("id"), "title": row.get("title"),
      "date": row.get("session_date"), "status": row.get("status"),
      "version": parseInt(row.get("version")),
      "playerCount": parseInt(row.get("player_count")),
      "totalGames": parseInt(row.get("total_games"))})
  let total = sessionList.total(database(), ctx.communityId, date, q, status)
  pagedJson(request, items, total, limit, offset)

proc createShare(request: Request, ctx: CommunityContext, user: AuthUser,
                 sessionId: string, snapshot: Snapshot) =
  let status = shareStore.sessionStatus(database(), ctx.communityId, sessionId)
  if status.isNone:
    problem(request, 404, "NOT_FOUND", "session not found")
    return
  # A code hands the session to anyone holding it. A session still in draft is
  # shareable now, because the host hands the link out on the day and fills the
  # scores in while people watch; a finished season (`archived`) is not, since a
  # code would keep publishing it for the rest of its TTL.
  if not shareStore.shareable(status.get):
    problem(request, 409, "SESSION_NOT_SHAREABLE",
      "session status is " & status.get &
      "; an archived session is not shareable")
    return
  # A link minted while the session is a draft is capped short: the schedule it
  # serves is still being edited, so the code must not outlive the day it was
  # handed out. Once the session is approved the configured TTL applies.
  let configuredTtl = snapshot.intValue(%*{}, keyShareLinkTtlDays)
  let ttlDays = shareStore.linkTtlDays(status.get, configuredTtl)
  # Issuing a link revokes the previous one in the same transaction, so its
  # watchers and their tickets go too. The ids come from the revoke that runs
  # inside the write, so a link another request issued a moment earlier is
  # never missed.
  var code = ""
  var previous: seq[string] = @[]
  auditedWrite(proc(tx: Db, conn: DbConn) =
    previous = shareStore.revokeLive(tx, ctx.communityId, sessionId)
    code = shareStore.issue(tx, application.keyring,
      ctx.communityId, sessionId, user.id, ttlDays)
    auditConn(conn, "share.issue", ctx, user, "session", sessionId,
      %*{"sessionId": sessionId}))
  for linkId in previous:
    application.hub.revokeShare(linkId)
  jsonResponse(request, 201, %*{"code": code, "sessionId": sessionId})

proc deleteShareLink(request: Request, ctx: CommunityContext, user: AuthUser,
                     sessionId: string) =
  var revoked: seq[string] = @[]
  auditedWrite(proc(tx: Db, conn: DbConn) =
    revoked = shareStore.revokeLive(tx, ctx.communityId, sessionId)
    if revoked.len > 0:
      auditConn(conn, "share.revoke", ctx, user, "session", sessionId,
        %*{"sessionId": sessionId}))
  if revoked.len == 0:
    problem(request, 404, "NOT_FOUND", "no live share link")
    return
  for linkId in revoked:
    application.hub.revokeShare(linkId)
  send(request, 204)

proc issueSessionTicket(request: Request, ctx: CommunityContext, user: AuthUser,
                        sessionId: string, snapshot: Snapshot) =
  ## Read access is enough: any member may watch. The ticket is bound to the
  ## session row, so a foreign-community id is a 404 before anything is issued.
  if not sessionDetail.exists(database(), ctx.communityId, sessionId):
    problem(request, 404, "NOT_FOUND", "session not found")
    return
  let ttl = snapshot.intValue(%*{}, keyWsTicketTtlSeconds)
  let ticket = wsTicket.issueSession(database(), user.id, sessionId, ttl)
  jsonResponse(request, 200, %*{"ticket": ticket, "expiresIn": ttl})

proc shareKeyProblemLine*(linkId, requestId: string): string =
  ## The line a key problem writes. Pure so a suite can assert its fields
  ## without racing the worker thread that owns stdout.
  renderLog("error", "share link key missing",
    [("linkId", linkId), ("request_id", requestId)])

proc shareKeyUnavailable(request: Request,
                         error: ref shareStore.ShareKeyProblem) =
  ## One refusal for a live row whose key this process does not hold. 503, not
  ## 404: the row exists and the operator has to restore the key, so "no link"
  ## would send them to issue a new one. The link id is logged, never the code.
  recordShareKeyProblem()
  writeLogLine shareKeyProblemLine(error.linkId, currentRequestId())
  problem(request, 503, "UNAVAILABLE", "share link key is not available")

proc issueShareTicket(request: Request, code: string, snapshot: Snapshot) =
  ## Anonymous path: the share limiter has already run in `route`, before this
  ## insert. Only a `share` channel ticket is ever minted here.
  let found = shareStore.resolve(database(), application.keyring, code)
  if found.isNone:
    problem(request, 404, "NOT_FOUND", "link not found")
    return
  let ttl = snapshot.intValue(%*{}, keyWsTicketTtlSeconds)
  let ticket = wsTicket.issueShare(database(), found.get.linkId, ttl)
  jsonResponse(request, 200, %*{"ticket": ticket, "expiresIn": ttl},
    [("X-Robots-Tag", "noindex")])

proc ifMatch(request: Request): Option[int] =
  ## OCC precondition. Missing is 428, not 400: the client must opt in.
  ## Only a strong validator is accepted. `W/"7"` says the entity may not be
  ## byte-identical, so honouring it would let a downgraded validator overwrite
  ## a concurrent edit the precondition exists to reject. `*` names no version,
  ## so it is refused like any other value this API cannot compare (400 via
  ## `requireIfMatch`), rather than treated as "any".
  var text = request.headers["If-Match"].strip()
  if text.len == 0:
    return none(int)
  if text.len >= 2 and text[0 .. 1].toLowerAscii() == "w/":
    return none(int)
  if text[0] == '"':
    if text.len < 2 or text[^1] != '"':
      return none(int)
    text = text[1 .. ^2]
  try:
    some(parseInt(text))
  except ValueError:
    none(int)

proc requireIfMatch(request: Request): Option[int] =
  ## A header that is present but unparsable is a client bug, not a request to
  ## skip the precondition: only a missing one is 428.
  if request.headers["If-Match"].strip().len == 0:
    problem(request, 428, "PRECONDITION_REQUIRED", "If-Match is required")
    return none(int)
  result = ifMatch(request)
  if result.isNone:
    problem(request, 400, "INVALID_PRECONDITION",
      "If-Match must be a version number")

proc ifNoneMatchHits(request: Request, etag: string): bool =
  ## Conditional read for the session detail route. Only If-None-Match is read,
  ## so the optimistic-concurrency If-Match path stays exactly as it was.
  let header = request.headers["If-None-Match"].strip()
  if header.len == 0:
    return false
  for raw in header.split(','):
    var candidate = raw.strip()
    if candidate.len >= 2 and candidate[0 .. 1].toLowerAscii() == "w/":
      candidate = candidate[2 .. ^1].strip()
    if candidate == "*" or candidate == etag:
      return true
  false

proc patchSession(request: Request, ctx: CommunityContext, user: AuthUser,
                  sessionId: string, snapshot: Snapshot) =
  let version = requireIfMatch(request)
  if version.isNone: return
  let claimed = claimWrite(request, ctx, user, "session/" & sessionId)
  if claimed.isNone:
    return
  let w = claimed.get
  var patchBody: SessionPatch
  try:
    patchBody = sessionWrite.parsePatch(bodyJson(request, snapshot))
  except ValueError as error:
    w.release()
    logWarn("session patch rejected",
      [("error", error.msg), ("path", request.path)])
    problem(request, 400, "INVALID_PATCH", error.msg)
    return
  # The patch used to hand raw strings to `::date` / `::time`: a bad day became
  # a 500 and a loose "9:00" was normalised where create rejects it.
  if patchBody.date.isSome and not validSessionDate(patchBody.date.get):
    w.release()
    problem(request, 400, "INVALID_PATCH", "date must be a real YYYY-MM-DD day")
    return
  if patchBody.startTime.isSome:
    let clock = normalizeClockTime(patchBody.startTime.get)
    if clock.isNone:
      w.release()
      problem(request, 400, "INVALID_PATCH",
        "startTime must be HH:MM or HH:MM:SS")
      return
    patchBody.startTime = clock
  if patchBody.scoringPreset.isSome:
    # The id is resolved against the current list; a removed preset cannot be
    # chosen even though an old session keeps its own snapshot.
    let chosen = findPreset(snapshot, patchBody.scoringPreset.get)
    if chosen.isNone:
      w.release()
      problem(request, 400, "INVALID_PRESET", "unknown scoring preset")
      return
    patchBody.scoringRules = some(chosen.get)
  var result: sessionWrite.WriteResult
  auditedWrite(proc(tx: Db, conn: DbConn) =
    result = sessionWrite.patch(tx, ctx.communityId, sessionId,
      version.get, patchBody)
    if result.status == wsOk:
      auditConn(conn, "session.patch", ctx, user, "session", sessionId,
        result.record)
      # Settled with the write: a replay after a crash returns the same record
      # instead of 409 for the rest of the TTL.
      w.complete(200, result.record, tx))
  case result.status
  of wsOk:
    application.hub.sessionChanged(sessionId, result.record["version"].getInt())
    jsonResponse(request, 200, result.record,
      [("ETag", "\"" & $result.record["version"].getInt() & "\"")])
  of wsStale:
    w.release()
    problem(request, 412, "STALE_VERSION", "session changed since If-Match")
  of wsNotFound:
    w.release()
    problem(request, 404, "NOT_FOUND", "session not found")
  of wsInvalid:
    w.release()
    problem(request, 400, "INVALID_PATCH", "cannot apply patch")
  of wsPresetLocked:
    w.release()
    problem(request, 409, "PRESET_LOCKED",
      "clear the recorded sets before changing the format")
  of wsUnscoredGames:
    # Only `setLock` reads the games, so a patch cannot produce this state; the
    # branch keeps the case total.
    w.release()
    problem(request, 409, "INVALID_PATCH", "cannot apply patch")

proc swapSession(request: Request, ctx: CommunityContext, user: AuthUser,
                 sessionId: string,
                    snapshot: Snapshot) =
  ## Session-level OCC: an If-Match version, one transaction, then the same
  ## `session.changed` broadcast every other schedule write sends.
  let version = requireIfMatch(request)
  if version.isNone: return
  let claimed = claimWrite(request, ctx, user, "session/" & sessionId & "/swap")
  if claimed.isNone:
    return
  let w = claimed.get
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    w.release()
    return
  var result: sessionSwap.SwapOutcome
  var record: JsonNode
  auditedWrite(proc(tx: Db, conn: DbConn) =
    result = sessionSwap.swapMembers(tx, ctx.communityId,
      sessionId, version.get, sessionSwap.parseSwap(body))
    if result.status == sessionSwap.swOk:
      record = %*{"version": result.version,
        "status": result.sessionStatus}
      auditConn(conn, "session.swap", ctx, user, "session", sessionId,
        record)
      w.complete(200, record, tx))
  case result.status
  of sessionSwap.swOk:
    application.hub.sessionChanged(sessionId, result.version)
    jsonResponse(request, 200, record,
      [("ETag", "\"" & $result.version & "\"")])
  of sessionSwap.swInvalid:
    w.release()
    problem(request, 400, "INVALID_SWAP", result.detail)
  of sessionSwap.swStale:
    w.release()
    problem(request, 412, "STALE_VERSION", "session changed since If-Match")
  of sessionSwap.swNotFound:
    w.release()
    let detail = if result.detail.len > 0: result.detail else: "session not found"
    problem(request, 404, "NOT_FOUND", detail)
  of sessionSwap.swLocked:
    w.release()
    problem(request, 403, "FORBIDDEN", "session is locked")

proc ratingParamsFor(ctx: CommunityContext,
                     snapshot: Snapshot): ratingDomain.RatingParams =
  ratingParams.loadRatingParams(snapshot, ctx.settings)

proc setSessionLock(request: Request, ctx: CommunityContext, user: AuthUser,
                    sessionId: string, locked: bool, snapshot: Snapshot) =
  let version = requireIfMatch(request)
  if version.isNone: return
  # A sign-off freezes the source: unlocking withdraws its event, and re-locking
  # used to rewrite `approved_at`/`approved_by`, so a host could re-stamp a
  # result an admin had approved. Both directions refuse now. The sign-off is
  # read on the write's own connection, so a finalize cannot slip in between
  # the check and the revert it guards.
  var outcome: sessionWrite.WriteResult
  var removed = 0
  var finalized = false
  var params: ratingDomain.RatingParams
  if locked:
    params = ratingParamsFor(ctx, snapshot)
  try:
    auditedWrite(proc(tx: Db, conn: DbConn) =
      if ratingLedger.sourceFinalizedConn(conn, ctx.communityId, sessionId):
        finalized = true
        raise newException(WriteRefusal, "rating source is finalized")
      outcome = sessionWrite.setLock(tx, ctx.communityId, sessionId,
        user.id, version.get, locked)
      if outcome.status == wsOk:
        if locked:
          discard ratingIngest.ingestSession(tx, ctx.communityId,
            sessionId, params)
        else:
          removed = ratingIngest.revertSource(tx, ctx.communityId, sessionId)
        auditConn(conn, (if locked: "session.lock" else: "session.unlock"),
          ctx, user, "session", sessionId, outcome.record))
  except WriteRefusal:
    discard
  if finalized:
    problem(request, 403, "FORBIDDEN", "rating source is finalized")
    return
  case outcome.status
  of wsOk:
    # Approval is the rating gate: locking rates the session now, unlocking
    # withdraws what it contributed. The withdraw is immediate; the ledger
    # replay and the badge reconciliation that follow are queued, because a
    # full rebuild must not run under this request's connection and advisory
    # lock. The response record is unchanged, only the derived board lags by
    # one worker pass.
    if locked:
      discard application.ratingJobs.enqueue(ratingJobs.jkReconcile,
        ctx.communityId)
    elif removed > 0:
      discard application.ratingJobs.enqueue(ratingJobs.jkRebuild,
        ctx.communityId)
    jsonResponse(request, 200, outcome.record,
      [("ETag", "\"" & $outcome.record["version"].getInt() & "\"")])
  of wsStale:
    problem(request, 412, "STALE_VERSION", "session changed since If-Match")
  of wsNotFound:
    problem(request, 404, "NOT_FOUND", "session not found")
  of wsInvalid:
    problem(request, 400, "INVALID_PATCH", "cannot lock session")
  of wsPresetLocked:
    problem(request, 409, "PRESET_LOCKED", "session has recorded sets")
  of wsUnscoredGames:
    problem(request, 409, "INVALID_PATCH",
      "a played game has no score; enter the score or unmark the game")
  if outcome.status == wsOk:
    application.hub.sessionChanged(sessionId,
      outcome.record["version"].getInt())

proc getCommunitySettings(request: Request, ctx: CommunityContext,
                          snapshot: Snapshot) =
  let settings = ctx.settings
  jsonResponse(request, 200, %*{
    "values": visibleSettings(settings),
    "effective": effectiveConfig(snapshot, settings),
  })

proc patchCommunitySettings(request: Request, ctx: CommunityContext,
                            user: AuthUser, snapshot: Snapshot) =
  var body: JsonNode
  try:
    body = bodyJson(request, snapshot)
  except ValueError:
    problem(request, 400, "INVALID_BODY", "settings patch must be JSON")
    return
  let result = applyPatch(database(), snapshot, ctx.communityId,
    user.id, body, currentRequestId(), $ctx.role)
  case result.outcome
  of soOk:
    jsonResponse(request, 200,
      %*{"values": visibleSettings(currentSettings(database(),
        ctx.communityId))})
  of soUnknownKey:
    problem(request, 400, "UNKNOWN_CONFIG_KEY", result.detail & ": " & result.key)
  of soPlatformScope:
    problem(request, 400, "PLATFORM_CONFIG_KEY", result.detail & ": " & result.key)
  of soOutOfCeiling:
    problem(request, 400, "OVERRIDE_TOO_HIGH", result.detail & ": " & result.key)
  of soInvalidType:
    problem(request, 400, "INVALID_CONFIG_VALUE", result.detail & ": " & result.key)

proc directory(request: Request, snapshot: Snapshot) =
  ## Public listing. Outsiders only see communities that opted in; a member also
  ## sees their own. Entries carry the slug and the name, nothing else.
  let user = currentUser(request, snapshot)
  let items = communityStore.directory(database(),
    (if user.isSome: some(user.get.id) else: none(string)),
    snapshot.boolValue(%*{}, keyCommunityDirectoryEnabled),
    $keyCommunityDirectoryEnabled)
  jsonResponse(request, 200, %*{"items": items})

proc createInvite(request: Request, ctx: CommunityContext, user: AuthUser,
                  snapshot: Snapshot) =
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  let email = optStr(body, "email")
  if not communityDomain.validEmail(email):
    problem(request, 400, "INVALID_EMAIL", "a valid email is required")
    return
  let role = optStr(body, "role", "member")
  var parsed: Role
  try:
    parsed = parseRole(role)
  except ValueError:
    problem(request, 400, "INVALID_ROLE", "role must be member, host or admin")
    return
  let ttl = snapshot.intValue(ctx.settings, keyCommunityInviteTtlDays)
  var token = ""
  auditedWrite(proc(tx: Db, conn: DbConn) =
    token = inviteStore.create(tx, ctx.communityId,
      sha256Hex(email.strip().toLowerAscii()), parsed, user.id, ttl)
    auditConn(conn, "community.invite", ctx, user, "community",
      ctx.communityId, %*{"role": $parsed}))
  jsonResponse(request, 201, %*{"token": token, "expiresInDays": ttl, "role": $parsed})

proc acceptInvite(request: Request, token: string,
                    snapshot: Snapshot) =
  let user = requireUser(request, snapshot)
  if user.isNone:
    return
  var result: inviteStore.AcceptResult
  auditedWrite(proc(tx: Db, conn: DbConn) =
    result = inviteStore.accept(tx, token, user.get.id,
      user.get.emailHash)
    if result.outcome == aoOk:
      auditConn(conn, "community.join", result.communityId, user.get,
        "community", result.communityId, %*{"role": result.role},
        result.role))
  case result.outcome
  of aoOk:
    jsonResponse(request, 201, %*{"communityId": result.communityId,
      "role": result.role})
  of aoNotFound:
    problem(request, 404, "INVITE_NOT_FOUND", "invitation not found")
  of aoUsed:
    problem(request, 410, "INVITE_USED", "invitation was already used")
  of aoExpired:
    problem(request, 410, "INVITE_EXPIRED", "invitation has expired")
  of aoEmailMismatch:
    problem(request, 403, "INVITE_EMAIL_MISMATCH",
      "invitation belongs to another address")

proc requestJoin(request: Request, slug: string, snapshot: Snapshot) =
  ## Anti-enumeration: an unknown slug, a community that is not accepting and an
  ## already-pending request all return the same 202 body.
  let user = currentUser(request, snapshot)
  if user.isSome:
    # Per account per window: a repeated submission is a script, not a person,
    # and the anonymous path never reaches the store anyway.
    if quota(request, snapshot, "join",
        requestIdentity(request, snapshot, clientIp(request, trustedProxies())),
        snapshot.intValue(%*{}, keySecurityJoinRequestRate)):
      return
  var resolvedCommunity = ""
  var enabled = false
  if user.isSome:
    # Resolve the community first: `platform.community` has no policy, so the
    # slug is answerable before a context exists. The settings read after it
    # declares the community it just found. A single slug-keyed left join would
    # fall to the default `false` under the policy set and silently drop every
    # join request, on a route that answers 202 either way.
    let root = database().queryOne(
      "select id from platform.community where slug = $1", @[textParam(slug)])
    if root.isSome:
      resolvedCommunity = root.get.get("id")
      let settings = database().scoped(resolvedCommunity).queryOne(
        """select coalesce((values ->> $1)::boolean, $2) as enabled
           from community.settings where community_id = $3::uuid""",
        @[textParam($keyCommunityJoinRequestsEnabled),
          boolParam(snapshot.boolValue(%*{}, keyCommunityJoinRequestsEnabled)),
          textParam(resolvedCommunity)])
      enabled = if settings.isSome: settings.get.get("enabled") == "t" else: false
  if enabled and user.isSome:
    let requester = user.get
    # The write declares the community it lands in: the requester has no
    # context of their own yet, and `community.join_request` is a tenant table.
    let target = database().scoped(resolvedCommunity)
    target.tx(proc(conn: DbConn) =
      let created = joinRequestStore.request(target.boundTo(conn),
        resolvedCommunity, requester.id)
      if created:
        # The request itself is a self-service write; record it without the
        # community context the requester does not have yet.
        auditConn(conn, "community.join.requested", resolvedCommunity,
          requester, "user", requester.id, %*{"status": "pending"},
          role = "member"))
  jsonResponse(request, 202, %*{"status": "accepted"})

proc listJoinRequests(request: Request, ctx: CommunityContext,
                      snapshot: Snapshot) =
  let (limit, offset) = pageParams(request, snapshot)
  var items = newJArray()
  for entry in joinRequestStore.listPending(database(), ctx.communityId,
                                            limit, offset):
    items.add(%*{"id": entry.id, "userId": entry.userId,
      "displayName": entry.displayName, "createdAt": entry.createdAt})
  pagedJson(request, items,
    joinRequestStore.countPending(database(), ctx.communityId), limit,
    offset)

proc decideJoinRequest(request: Request, ctx: CommunityContext, user: AuthUser,
                       requestId: string,
                    snapshot: Snapshot) =
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  let decision = optStr(body, "decision")
  if decision notin ["approve", "reject"]:
    problem(request, 400, "INVALID_DECISION", "decision must be approve or reject")
    return
  let role = optStr(body, "role", "member")
  var parsed: Role
  try:
    parsed = parseRole(role)
  except ValueError:
    problem(request, 400, "INVALID_ROLE", "role must be member, host or admin")
    return
  let approve = decision == "approve"
  var decided = false
  auditedWrite(proc(tx: Db, conn: DbConn) =
    decided = joinRequestStore.decide(tx, ctx.communityId, requestId,
      user.id, parsed, approve)
    if decided:
      auditConn(conn,
        (if approve: "community.join.approved" else: "community.join.rejected"),
        ctx.communityId, user, "join_request", requestId, %*{"role": $parsed}))
  if not decided:
    problem(request, 404, "NOT_FOUND", "pending request not found")
    return
  jsonResponse(request, 200, %*{"status": if approve: "approved" else: "rejected"})

proc listPendingClaims(request: Request, ctx: CommunityContext,
                       snapshot: Snapshot) =
  let (limit, offset) = pageParams(request, snapshot)
  var items = newJArray()
  for entry in playerClaim.listPending(database(), ctx.communityId,
                                       limit, offset):
    items.add(%*{"claimId": entry.claimId, "playerId": entry.playerId,
      "playerName": entry.playerName, "userId": entry.userId,
      "displayName": entry.displayName, "createdAt": entry.createdAt})
  pagedJson(request, items,
    playerClaim.countPending(database(), ctx.communityId), limit, offset)

proc listMembers(request: Request, ctx: CommunityContext,
                 snapshot: Snapshot) =
  let (limit, offset) = pageParams(request, snapshot)
  var items = newJArray()
  for member in membershipStore.list(database(), ctx.communityId, limit,
                                     offset):
    items.add(%*{"userId": member.userId, "displayName": member.displayName,
      "role": member.role, "joinedAt": member.joinedAt})
  pagedJson(request, items,
    membershipStore.count(database(), ctx.communityId), limit, offset)

proc patchMemberRole(request: Request, ctx: CommunityContext, user: AuthUser,
                     targetId: string,
                    snapshot: Snapshot) =
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  let role = optStr(body, "role")
  var parsed: Role
  try:
    parsed = parseRole(role)
  except ValueError:
    problem(request, 400, "INVALID_ROLE", "role must be member, host or admin")
    return
  var previous: Option[Row]
  var outcome = membershipStore.mwNotFound
  auditedWrite(proc(tx: Db, conn: DbConn) =
    # Read before the write: this is the role the change replaces.
    previous = tx.queryOne(membershipSql.memberRoleSql,
      @[textParam(ctx.communityId), textParam(targetId)])
    outcome = membershipStore.setRoleChecked(tx, ctx.communityId,
      targetId, parsed)
    if outcome == membershipStore.mwOk:
      # The old role is what makes a role change auditable; `role` alone cannot
      # tell a promotion from a demotion.
      auditConn(conn, "community.member.role", ctx, user, "user", targetId,
        %*{"fromRole": if previous.isSome: previous.get.get("role") else: "",
           "toRole": $parsed}))
  case outcome
  of membershipStore.mwLastAdmin:
    problem(request, 409, "LAST_ADMIN", "promote another admin first")
    return
  of membershipStore.mwNotFound:
    problem(request, 404, "NOT_FOUND", "member not found")
    return
  of membershipStore.mwOk:
    discard
  jsonResponse(request, 200, %*{"userId": targetId, "role": $parsed})

proc removeMember(request: Request, ctx: CommunityContext, user: AuthUser,
                  targetId: string) =
  var outcome = membershipStore.mwNotFound
  auditedWrite(proc(tx: Db, conn: DbConn) =
    outcome = membershipStore.removeChecked(tx, ctx.communityId, targetId)
    if outcome == membershipStore.mwOk:
      auditConn(conn, "community.member.remove", ctx, user, "user", targetId))
  case outcome
  of membershipStore.mwLastAdmin:
    problem(request, 409, "LAST_ADMIN", "promote another admin first")
    return
  of membershipStore.mwNotFound:
    problem(request, 404, "NOT_FOUND", "member not found")
    return
  of membershipStore.mwOk:
    discard
  # A removed member loses the sockets and tickets of that principal.
  application.hub.revokePrincipal(targetId)
  send(request, 204)

proc scoringPresetsJson(snapshot: Snapshot): JsonNode =
  ## Read-only reference data for the wizard. `mode` is internal, so it is not
  ## part of the public shape.
  result = newJArray()
  for preset in scoringPresets(snapshot):
    var item = sessionScoring.rulesJson(preset)
    item.delete("mode")
    result.add(item)

proc communityConfig(request: Request, ctx: CommunityContext,
                     snapshot: Snapshot) =
  ## Effective registry values for this community, with the source of each one.
  jsonResponse(request, 200,
    %*{"effective": effectiveConfig(snapshot, ctx.settings),
       "scoringPresets": scoringPresetsJson(snapshot)})

proc tierParam(request: Request): string =
  ## `+` means space in a form-encoded query, so a hand-written `?tier=C+`
  ## arrives as "C ". A tier the ladder does not know is ignored instead of
  ## silently emptying the board.
  let raw = request.queryParams["tier"]
  if raw.strip().len == 0:
    return ""
  # Try the plus-restored spelling first: a real tier never contains a space.
  for candidate in [raw.replace(' ', '+'), raw]:
    try:
      return $playerDomain.parseTier(candidate.strip())
    except ValueError:
      discard
  ""

proc listPlayersRoute(request: Request, ctx: CommunityContext,
                      userId: string, snapshot: Snapshot) =
  # `mine=1` backs the "my statistics" shortcut: the account asks for the one
  # player it owns instead of walking the roster and matching ids.
  if request.queryParams["mine"] == "1":
    let owned = playerStore.ownedBy(database(), ctx.communityId, userId)
    var body = newJArray()
    if owned.isSome:
      body.add(owned.get)
    jsonResponse(request, 200, %*{"items": body})
    return
  let items = playerStore.list(database(), ctx.communityId,
    pageParams(request, snapshot).limit, request.queryParams["cursor"],
    tierParam(request), request.queryParams["q"])
  var body = newJArray()
  for item in items:
    body.add(item)
  jsonResponse(request, 200, %*{"items": body})

proc withAliases(player: JsonNode, aliases: seq[string]): JsonNode =
  result = player
  var list = newJArray()
  for alias in aliases:
    list.add(%alias)
  result["aliases"] = list

proc createPlayerRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                    snapshot: Snapshot) =
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  let name = optStr(body, "name")
  let gender = optStr(body, "gender", "M")
  let tier = optStr(body, "tier")
  let problems = playerDomain.checkCreate(name, gender, tier)
  if problems.len > 0:
    problem(request, 400, "INVALID_PLAYER", $problems[0])
    return
  var aliases: seq[string] = @[]
  if body.hasKey("aliases"):
    try:
      aliases = playerDomain.parseAliases(body["aliases"])
    except ValueError as error:
      logWarn("player aliases rejected",
        [("error", error.msg), ("path", request.path)])
      problem(request, 400, "INVALID_PLAYER", error.msg)
      return
    if not playerDomain.aliasesValid(aliases):
      problem(request, 400, "INVALID_ALIAS", "aliases must be distinct non-empty names")
      return
  var result: playerStore.CreateResult
  var aliasTaken = false
  try:
    auditedWrite(proc(tx: Db, conn: DbConn) =
      result = playerStore.create(tx, ctx.communityId,
        playerDomain.normalizeName(name), gender.toUpperAscii(),
        if tier.len > 0: $playerDomain.parseTier(tier) else: "")
      if result.status == pcOk:
        let playerId = result.player["id"].getStr()
        if aliases.len > 0 and
           not playerStore.setAliases(tx, ctx.communityId, playerId, aliases):
          # The insert and its aliases share the transaction, so a taken alias
          # rolls both back instead of leaving a half-created player.
          aliasTaken = true
          raise newException(WriteRefusal, "alias taken")
        auditConn(conn, "player.create", ctx, user, "player", playerId,
          %*{"name": result.player["name"]}))
  except WriteRefusal:
    discard
  if aliasTaken:
    problem(request, 409, "ALIAS_TAKEN", "an alias is already used by another player")
    return
  case result.status
  of pcDuplicate:
    problem(request, 409, "PLAYER_EXISTS", "a player with this name already exists")
  of pcInvalid:
    problem(request, 400, "INVALID_PLAYER", "cannot create player")
  of pcOk:
    let playerId = result.player["id"].getStr()
    jsonResponse(request, 201, withAliases(result.player,
      playerStore.aliases(database(), ctx.communityId, playerId)))

proc getPlayerRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                    playerId: string) =
  let player = playerStore.get(database(), ctx.communityId, playerId)
  if player.isNone:
    problem(request, 404, "NOT_FOUND", "player not found")
    return
  var body = withAliases(player.get,
    playerStore.aliases(database(), ctx.communityId, playerId))
  # The claim action is refused server-side when the viewer already owns a
  # player here, so the page needs to know before offering the button.
  body["viewerOwnsPlayer"] =
    %playerClaim.ownsPlayer(database(), ctx.communityId, user.id)
  jsonResponse(request, 200, body)

proc patchPlayerRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                      playerId: string,
                    snapshot: Snapshot) =
  var patch: playerDomain.PlayerPatch
  try:
    patch = playerDomain.parsePatch(bodyJson(request, snapshot))
  except ValueError as error:
    logWarn("player patch rejected",
      [("error", error.msg), ("path", request.path)])
    problem(request, 400, "INVALID_PLAYER", error.msg)
    return
  var aliases: seq[string] = @[]
  if patch.aliases.isSome:
    aliases = patch.aliases.get
    if not playerDomain.aliasesValid(aliases):
      problem(request, 400, "INVALID_ALIAS", "aliases must be distinct non-empty names")
      return
  var result: playerStore.PatchResult
  auditedWrite(proc(tx: Db, conn: DbConn) =
    result = playerStore.patch(tx, ctx.communityId, playerId, patch)
    if result.status == psOk and not result.aliasTaken:
      auditConn(conn, "player.patch", ctx, user, "player", playerId,
        %*{"name": result.player["name"]}))
  case result.status
  of psOk:
    if result.aliasTaken:
      problem(request, 409, "ALIAS_TAKEN", "an alias is already used by another player")
      return
    jsonResponse(request, 200, withAliases(result.player,
      playerStore.aliases(database(), ctx.communityId, playerId)))
  of psDuplicate:
    problem(request, 409, "PLAYER_EXISTS", "a player with this name already exists")
  of psNotFound:
    problem(request, 404, "NOT_FOUND", "player not found")

proc mergePlayerRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                        targetId: string,
                    snapshot: Snapshot) =
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  if not body.hasKey("sourcePlayerId") or body["sourcePlayerId"].kind != JString:
    problem(request, 400, "INVALID_BODY", "sourcePlayerId is required")
    return
  let sourceId = body["sourcePlayerId"].getStr()
  var outcome: playerMerge.MergeOutcome
  auditedWrite(proc(tx: Db, conn: DbConn) =
    outcome = playerMerge.merge(tx, ctx.communityId, targetId,
      sourceId, user.id)
    if outcome.error == playerMerge.meOk:
      auditConn(conn, "player.merge", ctx, user, "player", targetId,
        %*{"sourcePlayerId": sourceId,
          "rowsMoved": outcome.result.aliasesMoved + outcome.result.claimsMoved +
            outcome.result.deltasMoved + outcome.result.snapshotsMoved +
            outcome.result.achievementsMoved + outcome.result.pairsMoved +
            outcome.result.ratingStateMoved + outcome.result.sessionsMoved +
            outcome.result.gamesMoved + outcome.result.skipsMoved +
            outcome.result.teamPlayersMoved}))
  case outcome.error
  of playerMerge.meOk:
    jsonResponse(request, 200, %*{
      "targetPlayerId": outcome.result.targetPlayerId,
      "sourcePlayerId": outcome.result.sourcePlayerId,
      "aliasesMoved": outcome.result.aliasesMoved,
      "claimsMoved": outcome.result.claimsMoved,
      "deltasMoved": outcome.result.deltasMoved,
      "snapshotsMoved": outcome.result.snapshotsMoved,
      "achievementsMoved": outcome.result.achievementsMoved,
      "pairsMoved": outcome.result.pairsMoved,
      "ratingStateMoved": outcome.result.ratingStateMoved,
      "sessionsMoved": outcome.result.sessionsMoved,
      "gamesMoved": outcome.result.gamesMoved,
      "skipsMoved": outcome.result.skipsMoved,
      "teamPlayersMoved": outcome.result.teamPlayersMoved})
  of playerMerge.mePlayerNotFound:
    problem(request, 404, "NOT_FOUND", "player not found")
  of playerMerge.meSamePlayer:
    problem(request, 400, "SAME_PLAYER", "source and target must differ")
  of playerMerge.mePairInUse:
    problem(request, 409, "MERGE_CONFLICT",
      "a tournament pair of both players is already used by a match")
  of playerMerge.meSessionCollision:
    problem(request, 409, "MERGE_SESSION_CONFLICT",
      "both players appear in the same game; edit that game first")
  of playerMerge.mePairCollision:
    problem(request, 409, "MERGE_PAIR_CONFLICT",
      "both players already have a pair with the same partner")
  of playerMerge.meConflict:
    problem(request, 409, "MERGE_CONFLICT", "players cannot be merged")

proc deletePlayerRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                       playerId: string) =
  var removed = false
  auditedWrite(proc(tx: Db, conn: DbConn) =
    removed = playerStore.remove(tx, ctx.communityId, playerId)
    if removed:
      auditConn(conn, "player.delete", ctx, user, "player", playerId))
  if not removed:
    problem(request, 404, "NOT_FOUND", "player not found")
    return
  send(request, 204)

proc claimProblem(request: Request, error: playerClaim.ClaimError) =
  case error
  of cePlayerNotFound:
    problem(request, 404, "NOT_FOUND", "player not found")
  of ceAlreadyPending:
    problem(request, 409, "CLAIM_PENDING", "a claim for this player is pending")
  of ceAlreadyClaimed:
    problem(request, 409, "CLAIMED", "this player already has an owner")
  of ceClaimantOwnsPlayer:
    problem(request, 409, "CLAIMANT_OWNS_PLAYER",
      "this member already has a player in this community")
  of ceClaimNotFound:
    problem(request, 404, "NOT_FOUND", "claim not found")
  of ceSelfDecision:
    problem(request, 403, "SELF_DECISION", "you cannot decide your own claim")
  of ceConflict:
    problem(request, 409, "CLAIM_CONFLICT", "claim changed after it was read")
  of ceOk:
    discard

proc listClaimsRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                     playerId: string, snapshot: Snapshot) =
  ## Members see the claim trail but not who else applied or who decided:
  ## only a member's own claim stays identifiable, so the page can still say
  ## they are waiting. Hosts and admins need the full record to act on it.
  if playerStore.get(database(), ctx.communityId, playerId).isNone:
    problem(request, 404, "NOT_FOUND", "player not found")
    return
  let privileged = ctx.role in [rHost, rAdmin]
  let (limit, offset) = pageParams(request, snapshot)
  var items = newJArray()
  for claim in playerClaim.list(database(), ctx.communityId, playerId,
                                limit, offset):
    let reveal = privileged or claim.userId == user.id
    items.add(%*{
      "id": claim.id,
      "userId": (if reveal: claim.userId else: ""),
      "status": claim.status,
      "decidedBy": (if reveal: claim.decidedBy else: ""),
      "decidedAt": (if reveal: claim.decidedAt else: ""),
      "reason": (if reveal: claim.reason else: ""),
      "createdAt": claim.createdAt,
    })
  pagedJson(request, items,
    playerClaim.count(database(), ctx.communityId, playerId), limit, offset)

proc submitClaim(request: Request, ctx: CommunityContext, user: AuthUser,
                 playerId: string) =
  var result = ceConflict
  auditedWrite(proc(tx: Db, conn: DbConn) =
    result = playerClaim.submit(tx, ctx.communityId, playerId, user.id)
    if result == ceOk:
      auditConn(conn, "player.claim.submitted", ctx, user, "player", playerId))
  if result != ceOk:
    claimProblem(request, result)
    return
  jsonResponse(request, 201, %*{"playerId": playerId, "status": "pending"})

proc decideClaim(request: Request, ctx: CommunityContext, user: AuthUser,
                 playerId, claimId: string,
                    snapshot: Snapshot) =
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  let action = optStr(body, "action")
  let reason = optStr(body, "reason")

  if action == "release":
    if reason.strip().len == 0:
      problem(request, 400, "REASON_REQUIRED", "releasing someone else needs a reason")
      return
    var released = ceConflict
    auditedWrite(proc(tx: Db, conn: DbConn) =
      let subject = playerClaim.claimOwner(tx, ctx.communityId, playerId,
        claimId)
      if subject.len == 0:
        released = ceClaimNotFound
        return
      released = playerClaim.release(tx, ctx.communityId, playerId,
        user.id, claimId, subject, reason)
      if released == ceOk:
        auditConn(conn, "player.claim.released", ctx, user, "claim", claimId,
          %*{"playerId": playerId, "status": "released"}))
    if released != ceOk:
      claimProblem(request, released)
      return
    jsonResponse(request, 200, %*{"claimId": claimId, "status": "released"})
    return

  let decision = optStr(body, "decision")
  if decision notin ["approve", "reject"]:
    problem(request, 400, "INVALID_DECISION", "decision must be approve or reject")
    return
  var result = ceConflict
  auditedWrite(proc(tx: Db, conn: DbConn) =
    result = playerClaim.decide(tx, ctx.communityId, playerId,
      claimId, user.id, decision == "approve", reason)
    if result == ceClaimantOwnsPlayer:
      # This branch persists a rejection (the second claim for one member), so
      # it must leave a trail even though the request answers 409.
      auditConn(conn, "player.claim.rejected", ctx.communityId, user, "claim",
        claimId, %*{"playerId": playerId, "status": "rejected"})
    elif result == ceOk:
      auditConn(conn,
        (if decision == "approve": "player.claim.approved"
         else: "player.claim.rejected"),
        ctx.communityId, user, "claim", claimId, %*{"playerId": playerId}))
  if result != ceOk:
    claimProblem(request, result)
    return
  jsonResponse(request, 200, %*{"claimId": claimId,
    "status": if decision == "approve": "approved" else: "rejected"})

proc releaseOwnClaim(request: Request, ctx: CommunityContext, user: AuthUser,
                     playerId: string) =
  var claimId = ""
  var released = ceConflict
  auditedWrite(proc(tx: Db, conn: DbConn) =
    claimId = playerClaim.approvedClaimFor(tx, ctx.communityId,
      playerId, user.id)
    if claimId.len == 0:
      return
    released = playerClaim.release(tx, ctx.communityId, playerId,
      user.id, claimId, user.id, "self_released")
    if released == ceOk:
      auditConn(conn, "player.claim.released", ctx, user, "claim", claimId,
        %*{"playerId": playerId, "status": "released"}))
  if claimId.len == 0:
    problem(request, 409, "CLAIM_CONFLICT", "you have no approved claim here")
    return
  if released != ceOk:
    claimProblem(request, released)
    return
  jsonResponse(request, 200, %*{"claimId": claimId, "status": "released"})

proc bearerToken(request: Request): string =
  let header = request.headers["Authorization"]
  if not header.startsWith("Bearer "):
    return ""
  header[7 .. ^1].strip()

proc opsPing(request: Request) =
  ## Ops routes accept only a bearer token. A valid browser cookie is not enough,
  ## and the same token never authenticates a web route because those read only
  ## the session cookie.
  let name = opsToken.verify(database(), bearerToken(request))
  if name.isNone:
    problem(request, 401, "UNAUTHENTICATED", "ops token required")
    return
  jsonResponse(request, 200, %*{"ok": true, "token": name.get})

const
  ## The per-code ceiling is the per-viewer one times this factor: everyone
  ## watching the same link shares one budget instead of competing for it.
  shareGlobalFactor = 10

const requiredRelations = [
  # One name per area the process cannot work without. The lookup reads
  # pg_class rather than to_regclass(): the latter needs USAGE on the schema it
  # is asked about, and dbtools is the owner's ledger, so a regular app role
  # would turn a healthy database into a false "unreachable" on /readyz.
  "platform.community", "platform.user", "platform.config",
  "platform.cutover_state", "community.membership", "player.players",
  "session.sessions", "session.games", "rating.events",
  "rating.player_state", "auth.oauth_flows", "account.audit",
  "dbtools.schema_migrations"]

proc readinessDetail*(error: ref DbError): string =
  ## REL-BE-03: a busy pool is capacity, not readiness. The deploy gate polls
  ## `/readyz` for 60s and used to roll a good release back because a club-night
  ## burst had every connection checked out: `DbPoolTimeout` means the process is
  ## up and the database is there, it just has no free connection this instant,
  ## so it contributes no refusal (`""`). Any other `DbError` is the database
  ## itself failing, which does keep the process out of the rotation.
  if error of DbPoolTimeout: ""
  else: "database is unreachable"

proc readyz(request: Request) =
  ## Readiness answers "can this process serve traffic against this database":
  ## reachable, migrated, and holding the snapshot the operator expects. A
  ## process pointed at the wrong dump must not take traffic, so a recorded
  ## snapshot that disagrees with CUTOVER_SNAPSHOT_SHA256 is a refusal.
  var detail = ""
  var poolBusy = false
  try:
    let missing = database().queryOne(
      """select count(*)::int as missing
         from unnest($1::text[]) as wanted(name)
         where not exists (
           select 1
             from pg_class c
             join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = split_part(wanted.name, '.', 1)
              and c.relname = split_part(wanted.name, '.', 2))""",
      @[textParam("{" & requiredRelations.join(",") & "}")])
    if parseInt(missing.get.get("missing")) > 0:
      detail = "schema is not migrated"
  except DbError as error:
    detail = readinessDetail(error)
    poolBusy = detail.len == 0

  if poolBusy:
    # Nothing else can be learned without a connection, and the second read would
    # spend another acquire deadline on top of the one just spent: the health
    # check gives this route 5s, so waiting twice would report `unhealthy` for a
    # process that is serving. Capacity is a metric, not readiness (REL-BE-03).
    logWarn("readiness probe found no free connection",
      [("request_id", currentRequestId())])
  elif detail.len == 0:
    let expected = getEnv("CUTOVER_SNAPSHOT_SHA256")
    try:
      let row = database().queryOne(
        "select snapshot_sha256 from platform.cutover_state where id")
      if row.isSome and expected.len > 0:
        let recorded = row.get["snapshot_sha256"]
        if recorded.isSome and recorded.get.len > 0 and recorded.get != expected:
          detail = "database holds a different snapshot"
    except DbError as error:
      detail = readinessDetail(error)

  if detail.len == 0:
    send(request, 200, """{"status":"ok"}""")
  else:
    # The reason is for the operator's log, never the anonymous caller. A probe
    # only needs "not ready"; naming the missing relation, the unreachable
    # database or a wrong snapshot tells a scanner which half of the system is
    # fragile, and distinguishing a wrong dump from a migration gap is exactly
    # the reconnaissance this route should not offer.
    logError("readiness refused",
      [("detail", detail), ("request_id", currentRequestId())])
    send(request, 503, """{"status":"not_ready"}""")

proc sessionVersionNow(communityId, sessionId: string): int =
  sessionDetail.versionOf(database(), communityId, sessionId)

proc sessionApproved(communityId, sessionId: string): bool =
  ## The same two-column test the rating ledger uses: an approval stamp with a
  ## status outside the approved set would otherwise let a draft be rated.
  sessionDetail.isApproved(database(), communityId, sessionId)

proc ingestSessionRating(request: Request, ctx: CommunityContext,
                         user: AuthUser, sessionId: string,
                         snapshot: Snapshot) =
  ## A session id that names nothing in this community is a 404, not a silent
  ## ingest of zero rows that the caller cannot tell apart from a no-op.
  if sessionVersionNow(ctx.communityId, sessionId) == 0:
    problem(request, 404, "NOT_FOUND", "session not found")
    return
  if not sessionApproved(ctx.communityId, sessionId):
    problem(request, 409, "CONFLICT", "session is not approved")
    return
  let params = ratingParamsFor(ctx, snapshot)
  var result: ratingIngest.IngestResult
  auditedWrite(proc(tx: Db, conn: DbConn) =
    result = ratingIngest.ingestSession(tx, ctx.communityId,
      sessionId, params)
    auditConn(conn, "rating.session.ingest", ctx, user, "session", sessionId,
      %*{"events": result.events, "deltas": result.deltas}))
  discard application.ratingJobs.enqueue(ratingJobs.jkReconcile,
    ctx.communityId)
  jsonResponse(request, 200, %*{"events": result.events,
    "deltas": result.deltas})

proc clearSessionRating(request: Request, ctx: CommunityContext,
                        user: AuthUser, sessionId: string) =
  if sessionVersionNow(ctx.communityId, sessionId) == 0:
    problem(request, 404, "NOT_FOUND", "session not found")
    return
  if ratingIngest.sourceFinalized(database(), ctx.communityId, sessionId):
    problem(request, 403, "FORBIDDEN", "rating source is finalized")
    return
  # The rebuild replays every approved session, so deleting the event of a
  # session that is still approved only changes its id: the points come straight
  # back and `removedDeltas` would be a lie. Withdraw the approval first.
  if sessionApproved(ctx.communityId, sessionId):
    problem(request, 409, "CONFLICT",
      "session is still approved; unlock it first")
    return
  var removed = 0
  auditedWrite(proc(tx: Db, conn: DbConn) =
    removed = ratingIngest.revertSource(tx, ctx.communityId, sessionId)
    auditConn(conn, "rating.session.revert", ctx, user, "session", sessionId,
      %*{"removedDeltas": removed}))
  if removed > 0:
    discard application.ratingJobs.enqueue(ratingJobs.jkRebuild,
      ctx.communityId)
  # The row is gone; the ledger replay that derives the board is queued. Only
  # the count this request actually removed is reported, because a zero for
  # `events`/`deltas` described work the response never did.
  jsonResponse(request, 200, %*{"removedDeltas": removed})

proc rebuildRatings(request: Request, ctx: CommunityContext,
                    user: AuthUser) =
  ## Accepted, not completed: the worker replays the ledger after the response.
  ## The old handler held a pool connection and the community lock for the whole
  ## replay, which is what turned one click into a process-wide stall.
  let job = application.ratingJobs.enqueue(ratingJobs.jkRebuild,
    ctx.communityId)
  if job.len == 0:
    problem(request, 503, "UNAVAILABLE", "rating worker is busy")
    return
  auditedWrite(proc(tx: Db, conn: DbConn) =
    auditConn(conn, "rating.rebuild", ctx, user, "community", ctx.communityId,
      %*{"job": job}))
  # Stable acknowledgement only: the job id is a per-process counter and is
  # not part of the contract, so a client cannot depend on it.
  jsonResponse(request, 202, %*{"status": "accepted"})

proc listRatingSources(request: Request, ctx: CommunityContext,
                       snapshot: Snapshot) =
  ## Events and the tournaments that were never ingested are one list: the
  ## admin has to sign both off. The union keeps the order, the page window and
  ## the total in the database, so neither half is unbounded on its own.
  let (limit, offset) = pageParams(request, snapshot)
  var items = newJArray()
  for row in ratingSources.list(database(), ctx.communityId, limit, offset):
    items.add(%*{"id": row.get("id"), "type": row.get("event_type"),
      "date": row.get("local_date"), "sourceId": row.get("source_id"),
      "deltas": parseInt(row.get("deltas")),
      "finalized": row.get("finalized") == "t",
      "finalizedAt": if row["finalized_at"].isSome:
        %row.get("finalized_at") else: newJNull()})
  let total = ratingSources.total(database(), ctx.communityId)
  pagedJson(request, items, total, limit, offset)

proc removeRatingSource(request: Request, ctx: CommunityContext, user: AuthUser,
                        eventId: string) =
  ## An id that names no event is a 404, not a silent success: the caller is
  ## asking to undo something, and "there was nothing there" is the answer.
  if not ratingSources.eventExists(database(), ctx.communityId, eventId):
    problem(request, 404, "NOT_FOUND", "rating event not found")
    return
  if ratingIngest.eventFinalized(database(), ctx.communityId, eventId):
    problem(request, 403, "FORBIDDEN", "rating source is finalized")
    return
  let event = ratingSources.eventSource(database(), ctx.communityId, eventId)
  if event.isSome and event.get.get("event_type") == "session" and
      sessionApproved(ctx.communityId, event.get.get("source_id")):
    problem(request, 409, "CONFLICT",
      "session is still approved; unlock it first")
    return
  # The delete and its evidence share one transaction. The replay runs on the
  # worker afterwards, so a failed replay cannot roll back a delete the caller
  # was told had happened.
  var removed = 0
  database().tx(proc(conn: DbConn) =
    removed = ratingIngest.removeEventConn(conn, ctx.communityId, eventId)
    auditConn(conn, "rating.source.delete", ctx, user, "rating_event", eventId,
      %*{"removedDeltas": removed}))
  if removed > 0:
    discard application.ratingJobs.enqueue(ratingJobs.jkRebuild,
      ctx.communityId)
  jsonResponse(request, 200, %*{"removedDeltas": removed})

proc deleteSession(request: Request, ctx: CommunityContext, user: AuthUser,
                   sessionId: string) =
  ## Drafts are deletable by the session's host, any status by an admin. The
  ## rating event that named this session goes with it, then the derived state
  ## is rebuilt so the board cannot keep points from a deleted session. A
  ## signed-off source must be reverted first: deleting it would erase a
  ## decision the ledger is supposed to keep.
  if ratingIngest.sourceFinalized(database(), ctx.communityId, sessionId):
    problem(request, 403, "FORBIDDEN", "rating source is finalized")
    return
  # The links go with the session, so their ids are collected inside the delete's
  # own transaction (REL-BE-09): nothing is checked out before it, and the ticket
  # cleanup joins the same commit.
  # Delete and revert in one transaction. The ledger replay that follows is a
  # worker job, because holding this transaction open for it is what made a
  # delete as expensive as the community's whole history.
  var outcome = sessionWrite.dsDeleted
  var removed = 0
  var links: seq[string] = @[]
  database().tx(proc(conn: DbConn) =
    # REL-BE-09: the link ids are read on this transaction's connection, inside
    # the same statement set that removes them, so the set is exactly what the
    # delete took and the ticket cleanup is one statement on one round trip.
    # Revoking them here (not after the commit) is what stops a crash from
    # leaving valid tickets for links that no longer exist; only closing the
    # sockets has to wait for the commit.
    links = shareStore.liveLinks(database().boundTo(conn), ctx.communityId,
      sessionId)
    outcome = sessionWrite.removeConn(conn, ctx.communityId, sessionId,
      ctx.role == rAdmin)
    if outcome == sessionWrite.dsDeleted:
      removed = ratingIngest.revertSourceConn(conn, ctx.communityId, sessionId)
      discard ratingIngest.dropSourceConn(conn, ctx.communityId, sessionId)
      discard wsTicket.revokeShares(database().boundTo(conn), links)
      auditConn(conn, "session.delete", ctx, user, "session", sessionId,
        %*{"removedDeltas": removed}))
  case outcome
  of sessionWrite.dsNotFound:
    problem(request, 404, "NOT_FOUND", "session not found")
    return
  of sessionWrite.dsNotDraft:
    problem(request, 403, "FORBIDDEN", "only an admin can delete this session")
    return
  of sessionWrite.dsDeleted:
    if removed > 0:
      discard application.ratingJobs.enqueue(ratingJobs.jkRebuild,
        ctx.communityId)
    # Only a delete that landed closed the watchers: a refusal leaves the links
    # live, and their tickets were never revoked.
    application.hub.revokeSharesAfterCommit(links)
  send(request, 204)

proc patchRatingSource(request: Request, ctx: CommunityContext, user: AuthUser,
                       eventId: string,
                    snapshot: Snapshot) =
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  if body.kind != JObject or not body.hasKey("finalized") or
     body["finalized"].kind != JBool:
    problem(request, 400, "INVALID_BODY", "finalized must be a boolean")
    return
  let finalized = body["finalized"].getBool()
  if finalized:
    # A session is only signable once it has a rating. Accepting a draft with
    # no event recorded a flag the ledger never shows, which then blocked the
    # delete and let a later lock create the result under that sign-off.
    let isSession =
      ratingSources.sessionExists(database(), ctx.communityId, eventId)
    if isSession and not ratingSources.eventForSourceExists(database(),
        ctx.communityId, eventId):
      problem(request, 409, "NOT_RATED", "session has no rating to sign off")
      return
  # Resolve the current flag first: only a source that is being signed off
  # again (not an idempotent repeat) needs its event replayed.
  let alreadyFinalized =
    ratingSources.alreadyFinalized(database(), ctx.communityId, eventId)
  var updated: Option[JsonNode]
  auditedWrite(proc(tx: Db, conn: DbConn) =
    updated = ratingIngest.setFinalized(tx, ctx.communityId,
      eventId, finalized)
    if updated.isSome:
      auditConn(conn, "rating.source.finalize", ctx, user, "rating_event",
        eventId, %*{"finalized": finalized}))
  if updated.isNone:
    problem(request, 404, "NOT_FOUND", "rating source not found")
    return
  if finalized and not alreadyFinalized and
      updated.get["kind"].getStr() == "tournament":
    let sourceId = updated.get["sourceId"].getStr()
    if ratingSources.eventForSourceExists(database(), ctx.communityId,
        sourceId):
      # The bracket may have been edited between withdrawing and restoring the
      # sign-off. The stored event still carries the old scores, so replay every
      # source instead of leaving the ledger on a stale result. The replay is
      # queued; this route only records the decision.
      discard application.ratingJobs.enqueue(ratingJobs.jkRebuild,
        ctx.communityId)
  jsonResponse(request, 200, updated.get)

proc scheduleProblem(request: Request, status: sessionSchedule.ScheduleStatus) =
  case status
  of sessionSchedule.ssOk:
    discard
  of sessionSchedule.ssNotFound:
    problem(request, 404, "NOT_FOUND", "session or game not found")
  of sessionSchedule.ssStale:
    problem(request, 412, "STALE_VERSION", "session changed since If-Match")
  of sessionSchedule.ssInvalid:
    problem(request, 400, "INVALID_SCHEDULE", "schedule body is invalid")
  of sessionSchedule.ssInvalidSequence:
    problem(request, 400, "INVALID_SET_SEQUENCE",
      "sets must stop once the match is won")
  of sessionSchedule.ssHasSets:
    problem(request, 409, "MATCH_HAS_SETS",
      "clear the recorded sets before marking the match played")
  of sessionSchedule.ssLocked:
    problem(request, 403, "FORBIDDEN", "session is locked")
  of sessionSchedule.ssUnknownPlayer:
    problem(request, 400, "UNKNOWN_PLAYER", "player is not in this community")
  of sessionSchedule.ssNotParticipant:
    problem(request, 400, "NOT_PARTICIPANT", "player is not in this session")

proc scheduleDone(request: Request, ctx: CommunityContext,
                  sessionId: string,
                  status: sessionSchedule.ScheduleStatus) =
  ## Every scoring route commits its write and its evidence together, then
  ## answers here. The status is all that is left to turn into a response.
  if status != sessionSchedule.ssOk:
    scheduleProblem(request, status)
    return
  let version = sessionVersionNow(ctx.communityId, sessionId)
  application.hub.sessionChanged(sessionId, version)
  jsonResponse(request, 200, %*{"version": version},
    [("ETag", "\"" & $version & "\"")])

proc scheduleWrite(sessionId: string, action: string, ctx: CommunityContext,
                   user: AuthUser, evidence: JsonNode,
                   body: proc(tx: Db): sessionSchedule.ScheduleStatus):
                   sessionSchedule.ScheduleStatus =
  ## One transaction for a scoring write and its audit row. The schedule stores
  ## open their own savepoint on the facade, so a refusal rolls back exactly what
  ## they wrote, and a failure in either the write or the audit leaves neither.
  var outcome: sessionSchedule.ScheduleStatus
  auditedWrite(proc(tx: Db, conn: DbConn) =
    outcome = body(tx)
    if outcome == sessionSchedule.ssOk:
      auditConn(conn, action, ctx, user, "session", sessionId, evidence))
  outcome

proc putScheduleRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                    sessionId: string, snapshot: Snapshot) =
  let version = requireIfMatch(request)
  if version.isNone: return
  var games: seq[sessionSchedule.GameSpec]
  try:
    games = sessionSchedule.parseSchedule(bodyJson(request, snapshot))
  except ValueError as error:
    logWarn("schedule rejected",
      [("error", error.msg), ("path", request.path)])
    problem(request, 400, "INVALID_SCHEDULE", error.msg)
    return
  scheduleDone(request, ctx, sessionId,
    scheduleWrite(sessionId, "session.schedule.put", ctx, user,
      %*{"count": games.len}, proc(tx: Db): sessionSchedule.ScheduleStatus =
        sessionSchedule.putSchedule(tx, ctx.communityId, sessionId,
          version.get, games)))

proc setAbsentRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                    sessionId: string, snapshot: Snapshot) =
  let version = requireIfMatch(request)
  if version.isNone: return
  var playerIds: seq[string]
  try:
    playerIds = sessionSchedule.parsePlayerIds(bodyJson(request, snapshot))
  except ValueError as error:
    logWarn("absent list rejected",
      [("error", error.msg), ("path", request.path)])
    problem(request, 400, "INVALID_SCHEDULE", error.msg)
    return
  scheduleDone(request, ctx, sessionId,
    scheduleWrite(sessionId, "session.absent.set", ctx, user,
      %*{"count": playerIds.len}, proc(tx: Db): sessionSchedule.ScheduleStatus =
        sessionSchedule.setAbsent(tx, ctx.communityId, sessionId,
          version.get, playerIds)))

proc setVerdictProblem(request: Request, verdict: sessionScoring.SetVerdict) =
  ## The one table from a verdict to its HTTP code and message. `setSets` already
  ## validated the list inside its transaction and handed the verdict back, so
  ## the route never runs the rules a second time.
  let prefix =
    if verdict.setIndex > 0: "set " & $verdict.setIndex & ": " else: ""
  case verdict.error
  of sessionScoring.seOk:
    discard
  of sessionScoring.seTie:
    problem(request, 400, "INVALID_SCORE", prefix & "scores cannot be equal")
  of sessionScoring.seRange:
    problem(request, 400, "INVALID_SCORE",
      prefix & "scores must be between 0 and 99")
  of sessionScoring.seTooFewPoints:
    problem(request, 400, "INVALID_SCORE",
      prefix & "the winner must reach the format's points")
  of sessionScoring.seAboveCap:
    problem(request, 400, "INVALID_SCORE",
      prefix & "the score is above the format's cap")
  of sessionScoring.seWinBy:
    problem(request, 400, "INVALID_SCORE",
      prefix & "the winning margin is too small")
  of sessionScoring.seTooManySets:
    problem(request, 400, "INVALID_SET_SEQUENCE",
      "too many sets for this format")
  of sessionScoring.seSetAfterEnd:
    problem(request, 400, "INVALID_SET_SEQUENCE",
      prefix & "the match is already won")
  of sessionScoring.seSetsRequired:
    problem(request, 400, "SETS_REQUIRED",
      "this format needs set scores, not a single score")

proc setGameScoreRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                       sessionId, gameKey: string,
                    snapshot: Snapshot) =
  let version = requireIfMatch(request)
  if version.isNone: return
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  if body.kind != JObject:
    problem(request, 400, "INVALID_BODY", "body must be an object")
    return
  if body.hasKey("played"):
    if body["played"].kind != JBool:
      problem(request, 400, "INVALID_BODY", "played must be a boolean")
      return
    let played = body["played"].getBool()
    scheduleDone(request, ctx, sessionId,
      scheduleWrite(sessionId, "session.game.played", ctx, user,
        %*{"gameKey": gameKey, "status": (if played: "played" else: "scheduled")},
        proc(tx: Db): sessionSchedule.ScheduleStatus =
          sessionSchedule.setPlayed(tx, ctx.communityId, sessionId,
            gameKey, version.get, played)))
    return
  var sets: seq[sessionScoring.SetScore]
  let hasSets = body.hasKey("sets")
  if hasSets:
    try:
      sets = sessionScoring.parseSets(body["sets"])
    except ValueError as error:
      logWarn("score rejected",
        [("error", error.msg), ("path", request.path)])
      problem(request, 400, "INVALID_SCORE", error.msg)
      return
  else:
    if not body.hasKey("scoreA") or not body.hasKey("scoreB") or
       body["scoreA"].kind != JInt or body["scoreB"].kind != JInt:
      problem(request, 400, "INVALID_SCORE",
        "sets or scoreA and scoreB are required")
      return
    sets = @[sessionScoring.SetScore(a: body["scoreA"].getInt(),
                                     b: body["scoreB"].getInt())]

  var outcome: tuple[status: sessionSchedule.ScheduleStatus,
                     verdict: sessionScoring.SetVerdict]
  auditedWrite(proc(tx: Db, conn: DbConn) =
    outcome = sessionSchedule.setSets(tx, ctx.communityId,
      sessionId, gameKey, version.get, sets, flat = not hasSets)
    if outcome.status == sessionSchedule.ssOk and
        outcome.verdict.error == sessionScoring.seOk:
      auditConn(conn, "session.game.score", ctx, user, "session", sessionId,
        %*{"gameKey": gameKey, "count": sets.len}))
  if outcome.verdict.error != sessionScoring.seOk:
    setVerdictProblem(request, outcome.verdict)
    return
  scheduleDone(request, ctx, sessionId, outcome.status)

proc skipGameRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                   sessionId, gameKey: string,
                    snapshot: Snapshot) =
  let version = requireIfMatch(request)
  if version.isNone: return
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  if body.kind == JObject and body.hasKey("playerIds"):
    if body["playerIds"].kind != JArray:
      problem(request, 400, "INVALID_SCHEDULE", "playerIds must be an array")
      return
    var playerIds: seq[string] = @[]
    for item in body["playerIds"]:
      if item.kind != JString:
        problem(request, 400, "INVALID_SCHEDULE",
          "playerIds must hold strings")
        return
      playerIds.add(item.getStr())
    scheduleDone(request, ctx, sessionId,
      scheduleWrite(sessionId, "session.game.skip", ctx, user,
        %*{"gameKey": gameKey, "count": playerIds.len},
        proc(tx: Db): sessionSchedule.ScheduleStatus =
          sessionSchedule.setSkips(tx, ctx.communityId, sessionId,
            gameKey, version.get, playerIds)))
    return
  scheduleDone(request, ctx, sessionId,
    scheduleWrite(sessionId, "session.game.skip", ctx, user,
      %*{"gameKey": gameKey}, proc(tx: Db): sessionSchedule.ScheduleStatus =
        sessionSchedule.skipGame(tx, ctx.communityId, sessionId, gameKey,
          version.get)))

proc getSessionStandingsRoute(request: Request, ctx: CommunityContext,
                              sessionId: string) =
  ## Members read the same board the export draws; an unknown or foreign
  ## session is a 404, never an empty board.
  let board = sessionStandings.compute(database(), ctx.communityId, sessionId)
  if board.isNone:
    problem(request, 404, "NOT_FOUND", "session not found")
    return
  jsonResponse(request, 200, board.get)

proc scoringJson(rules: sessionScoring.ScoringRules): JsonNode =
  ## The public view of a session's frozen format. `mode` and the internal
  ## target stay out; the client only needs what it renders and validates.
  result = %*{
    "preset": rules.id,
    "label": rules.label,
    "gamesToWin": rules.gamesToWin,
    "pointsToWin": rules.pointsToWin,
    "winBy": rules.winBy,
    "maxPoints": rules.maxPoints,
  }
  result["deuceAt"] =
    if rules.deuceAt.isSome: %rules.deuceAt.get else: newJNull()
  result["changeEndsAt"] =
    if rules.changeEndsAt.isSome: %rules.changeEndsAt.get else: newJNull()

proc gameSets(entries: seq[sessionDetail.GameSet]): JsonNode =
  result = newJArray()
  for entry in entries:
    result.add(%*{"set": entry.setNo, "a": entry.a, "b": entry.b})

proc gameJson(game: sessionDetail.Game): JsonNode =
  ## One match from the results view. `scoreA/scoreB` are total points, kept
  ## under the old names so existing readers do not break; the winner comes from
  ## sets, never from comparing totals.
  var sideA = newJArray()
  var sideB = newJArray()
  let split = sessionSides.sides(game.sideA1, game.sideA2, game.sideB1,
    game.sideB2, initHashSet[string](), initHashSet[string]())
  for playerId in split.presentA:
    sideA.add(%playerId)
  for playerId in split.presentB:
    sideB.add(%playerId)
  # A match with no set has no score. Keeping NULL here matters: the legacy
  # adapter treats a non-null 0-0 as a recorded result.
  let scored = game.setsPlayed > 0
  %*{
    "round": game.roundNo,
    "court": game.courtNo,
    "sideA": sideA,
    "sideB": sideB,
    "scoreA": if scored: %game.pointsA else: newJNull(),
    "scoreB": if scored: %game.pointsB else: newJNull(),
    "setsWonA": game.setsA,
    "setsWonB": game.setsB,
    "winner": if game.winner == "a": %"A" elif game.winner == "b": %"B" else: newJNull(),
    "sets": gameSets(game.sets),
    "status": game.status,
  }

proc getSessionDetail(request: Request, ctx: CommunityContext,
                      sessionId: string) =
  ## The whole session in one read: header, who is playing and the games. The
  ## schedule has a write endpoint but no read of its own, and a page cannot
  ## render games it has no keys for.
  let db = database()
  # The version is one statement. A poll that already holds it costs a 304
  # instead of the full read; zero means the id names no session here.
  let version = sessionDetail.versionOf(db, ctx.communityId, sessionId)
  if version == 0:
    problem(request, 404, "NOT_FOUND", "session not found")
    return
  let held = "\"" & $version & "\""
  if ifNoneMatchHits(request, held):
    send(request, 304, @[("ETag", held), ("Cache-Control", "no-store")], "")
    return
  let loaded = sessionDetail.load(db, ctx.communityId, sessionId)
  if loaded.isNone:
    problem(request, 404, "NOT_FOUND", "session not found")
    return
  let session = loaded.get
  let etag = "\"" & $session.version & "\""
  var participants = newJArray()
  for entry in session.participants:
    participants.add(%*{"playerId": entry.playerId, "name": entry.name,
      "absent": entry.absent})
  var games = newJArray()
  for game in session.games:
    games.add(gameJson(game))
  var skipped = newJObject()
  for entry in session.skips:
    let key = $entry.roundNo & "-" & $entry.courtNo
    if not skipped.hasKey(key):
      skipped[key] = newJArray()
    skipped[key].add(%entry.playerId)
  jsonResponse(request, 200, %*{
    "id": session.id,
    "title": session.title,
    "date": session.date,
    "startTime": session.startTime,
    "slotMinutes": session.slotMinutes,
    "status": session.status,
    "version": session.version,
    "scoring": scoringJson(session.rules),
    "participants": participants,
    "games": games,
    "skippedPlayers": skipped},
    [("ETag", etag)])

proc getGameRoute(request: Request, ctx: CommunityContext, sessionId,
                  gameKey: string) =
  let key = sessionSchedule.parseGameKey(gameKey)
  if key.isNone:
    problem(request, 400, "INVALID_GAME_KEY", "gameKey must be round-court")
    return
  let found = sessionDetail.loadGame(database(), ctx.communityId, sessionId,
    key.get[0], key.get[1])
  if found.isNone:
    problem(request, 404, "NOT_FOUND", "game not found")
    return
  jsonResponse(request, 200, gameJson(found.get))

proc getShareLink(request: Request, ctx: CommunityContext, user: AuthUser,
                  sessionId: string) =
  ## Re-display of the live code: host/admin only, and every read is audited.
  let code = shareStore.currentCode(database(), application.keyring,
    ctx.communityId, sessionId)
  if code.isNone:
    problem(request, 404, "NOT_FOUND", "no live share link")
    return
  auditedWrite(proc(tx: Db, conn: DbConn) =
    auditConn(conn, "share.redisplay", ctx, user, "session", sessionId,
      %*{"sessionId": sessionId}))
  jsonResponse(request, 200, %*{"code": code.get, "sessionId": sessionId})

proc publicStandings(board: Option[JsonNode]): JsonNode =
  ## The public screen and the member page read the same board, so the share
  ## payload mirrors the member route item for item. It carries names, never
  ## ids: a spectator has no session to resolve a uuid against.
  if board.isNone:
    return newJNull()
  var items = newJArray()
  for entry in board.get["items"]:
    items.add(%*{
      "name": entry["name"],
      "wins": entry["wins"],
      "losses": entry["losses"],
      "pointsFor": entry["pointsFor"],
      "pointsAgainst": entry["pointsAgainst"],
      "diff": entry["diff"],
    })
  %*{"items": items}

proc sharePayload(value: shareStore.ShareLookup): JsonNode =
  # The code named its community, so every read below declares it. A spectator
  # holds no session, so this is the one path where a missing scope is not a
  # permission error but an empty page.
  let community = database().scoped(value.communityId)
  let rules = sessionSchedule.sessionRules(community, value.communityId,
    value.sessionId)
  # Every set of the session in one statement: the public payload is polled by
  # a whole group chat and must not cost one query per game.
  let allSets = sessionDetail.setsByGame(community, value.communityId,
    value.sessionId)
  var games = newJArray()
  for row in sessionDetail.gameResults(community, value.communityId,
      value.sessionId):
    # Names, not ids: a spectator cannot resolve a uuid, and the share payload
    # is the only read that has no session behind it. The round and the court
    # are the keys the public screen renders by, so nothing needs the id.
    var sideA = newJArray()
    var sideB = newJArray()
    for slot in ["a1", "a2"]:
      if row.get(slot).len > 0: sideA.add(%row.get(slot))
    for slot in ["b1", "b2"]:
      if row.get(slot).len > 0: sideB.add(%row.get(slot))
    let winner = row.get("winner")
    let scored = parseInt(row.get("sets_played")) > 0
    games.add(%*{
      "round": parseInt(row.get("round_no")),
      "court": parseInt(row.get("court_no")),
      "sideA": sideA, "sideB": sideB,
      "scoreA": if scored: %parseInt(row.get("points_a")) else: newJNull(),
      "scoreB": if scored: %parseInt(row.get("points_b")) else: newJNull(),
      "setsWonA": parseInt(row.get("sets_a")),
      "setsWonB": parseInt(row.get("sets_b")),
      "winner": if winner == "a": %"A" elif winner == "b": %"B" else: newJNull(),
      "sets": gameSets(allSets.sets(parseInt(row.get("round_no")),
        parseInt(row.get("court_no")))),
      "status": row.get("status"),
    })
  var shared = %*{
    # No session id: the code is the only public key of this read, and the
    # legacy `/s/<id>` alias would make the published uuid a second one.
    "session": {"title": value.title,
                "date": value.sessionDate, "status": value.status,
                "startTime": value.startTime,
                "slotMinutes": value.slotMinutes},
    "community": {"slug": value.slug, "name": value.communityName},
    "games": games,
    "standings": publicStandings(sessionStandings.compute(community,
      value.communityId, value.sessionId)),
  }
  if rules.isSome:
    shared["scoring"] = scoringJson(rules.get)
  shared

proc getShared(request: Request, code: string) =
  ## The public poll. Resolving the code runs on every request, so a revoked
  ## link still answers 404. The session version is the ETag: an unchanged poll
  ## costs the version read and a 304, not the whole payload.
  let found = shareStore.resolve(database(), application.keyring, code)
  if found.isNone:
    problem(request, 404, "NOT_FOUND", "link not found")
    return
  let value = found.get
  let version = sessionDetail.versionOf(database().scoped(value.communityId),
    value.communityId, value.sessionId)
  let etag = "\"" & $version & "\""
  if ifNoneMatchHits(request, etag):
    send(request, 304, @[("ETag", etag), ("Cache-Control", "no-store"),
      ("X-Robots-Tag", "noindex")], "")
    return
  jsonResponse(request, 200, sharePayload(value),
    [("X-Robots-Tag", "noindex"), ("ETag", etag)])

proc optInt(value: Option[int]): JsonNode =
  if value.isSome: %value.get else: newJNull()

proc breakdownJson(entries: seq[ratingRead.BreakdownEntry]): JsonNode =
  var items = newJArray()
  for entry in entries:
    items.add(%*{
      "sourceId": if entry.sourceId.isSome: %entry.sourceId.get else: newJNull(),
      "date": entry.date,
      "kind": entry.kind,
      "points": entry.points,
      "games": entry.games})
  items

proc boardRowJson(rank: int, row: ratingRead.BoardRow): JsonNode =
  ## The rank is positional, so the caller passes it; every other field comes
  ## from the same board read.
  %*{"rank": rank, "playerId": row.playerId, "name": row.name,
    "tier": if row.tier.len == 0: newJNull() else: %row.tier,
    "points": row.points, "games": row.games, "wins": row.wins,
    "losses": row.losses,
    "prevRank": optInt(row.prevRank),
    "rankDelta": optInt(row.rankDelta),
    "countedEntries": row.countedEntries,
    "entriesAvailable": row.entriesAvailable,
    "thinEvidence": row.thinEvidence,
    "breakdown": breakdownJson(row.breakdown)}

proc boardItems(rows: seq[ratingRead.BoardRow]): JsonNode =
  var items = newJArray()
  for row in rows:
    items.add(boardRowJson(row.rank, row))
  items

proc minSessionsParam(request: Request, fallback: int): int =
  ## `rank.min_sessions` is the default (seeded 0, the v1 filter); an explicit
  ## query parameter overrides it. A malformed value falls back to the default
  ## instead of failing the read.
  let raw = request.queryParams["min_sessions"]
  if raw.len == 0:
    return max(fallback, 0)
  try:
    max(parseInt(raw), 0)
  except ValueError:
    max(fallback, 0)

proc communityBoard(request: Request, communityId, timezone: string,
                    snapshot: Snapshot, settings: JsonNode,
                    playerIds: seq[string] = @[]) =
  ## The member page reads the whole community board; a share link passes the
  ## session's participants so the public copy is one session, not the ladder.
  let params = ratingParams.loadRatingParams(snapshot, settings)
  let limit = snapshot.intValue(settings, keyRankBoardLimit)
  let minSessions = minSessionsParam(request,
    snapshot.intValue(settings, keyRankMinSessions))
  let latest = ratingRead.latestEventDate(database(), communityId)
  let asOf =
    if latest.len > 0: latest else: communityToday(database(), timezone)
  let query = ratingRead.BoardQuery(communityId: communityId,
    asOf: asOf, params: params, limit: limit,
    tier: tierParam(request), minSessions: minSessions,
    playerIds: playerIds)
  let rows = ratingRead.board(database(), query)
  jsonResponse(request, 200, %*{"items": boardItems(rows),
    "asOf": asOf,
    "windowWeeks": params.windowWeeks, "bestN": params.bestN,
    "minSessions": minSessions})

proc rankingPlayer(request: Request, communityId, timezone, playerId: string,
                   snapshot: Snapshot, settings: JsonNode,
                   playerIds: seq[string] = @[]) =
  let params = ratingParams.loadRatingParams(snapshot, settings)
  let limit = snapshot.intValue(settings, keyRankBoardLimit)
  let latest = ratingRead.latestEventDate(database(), communityId)
  let asOf =
    if latest.len > 0: latest else: communityToday(database(), timezone)
  # `min_sessions` means the same filter as on the board: a player below it is
  # not on the ranking either, instead of the detail route ignoring it.
  let minSessions = minSessionsParam(request,
    snapshot.intValue(settings, keyRankMinSessions))
  let query = ratingRead.BoardQuery(communityId: communityId,
    asOf: asOf, params: params, limit: limit, tier: "",
    minSessions: minSessions, playerIds: playerIds)
  # One row of the board: the same projection and cut as the list, without
  # building the whole board for a single player.
  let entry = ratingRead.boardEntry(database(), query, playerId)
  if entry.isNone:
    problem(request, 404, "NOT_FOUND", "player is not on the board")
    return
  var item = boardRowJson(entry.get.rank, entry.get)
  # The v1 detail view explained why a player could be missing, so it got the
  # same window numbers as the board.
  item["windowWeeks"] = %params.windowWeeks
  item["bestN"] = %params.bestN
  item["minSessions"] = %minSessions
  item["thinEvidenceN"] = %params.thinEvidenceN
  jsonResponse(request, 200, item)

proc playerAchievements(request: Request, ctx: CommunityContext,
                        playerId: string, snapshot: Snapshot) =
  if playerStore.get(database(), ctx.communityId, playerId).isNone:
    problem(request, 404, "NOT_FOUND", "player not found")
    return
  let (limit, offset) = pageParams(request, snapshot)
  let items = achievementBackfill.listForPlayer(database(),
    ctx.communityId, playerId, limit, offset)
  var body = newJArray()
  for item in items:
    body.add(item)
  pagedJson(request, body,
    achievementBackfill.countForPlayer(database(), ctx.communityId,
      playerId), limit, offset)

proc boardPoints(communityId, timezone, playerId: string,
                 snapshot: Snapshot, settings: JsonNode): int =
  ## The one points number the API exposes: the player's row on today's board,
  ## resolved the same way the leaderboard resolves it. A player with no entry
  ## in the window has no row, so the page shows zero instead of a career total
  ## no board ever displayed.
  let params = ratingParams.loadRatingParams(snapshot, settings)
  let limit = snapshot.intValue(settings, keyRankBoardLimit)
  let latest = ratingRead.latestEventDate(database(), communityId)
  let asOf =
    if latest.len > 0: latest else: communityToday(database(), timezone)
  let row = ratingRead.boardEntry(database(), ratingRead.BoardQuery(
    communityId: communityId, asOf: asOf, params: params, limit: limit,
    tier: ""), playerId)
  if row.isSome: row.get.points else: 0

proc playerStats(request: Request, ctx: CommunityContext, user: AuthUser,
                 playerId: string, snapshot: Snapshot) =
  let found = ratingRead.stats(database(), ctx.communityId, playerId)
  if found.isNone:
    problem(request, 404, "NOT_FOUND", "player not found")
    return
  var body = found.get
  body["points"] = %boardPoints(ctx.communityId, ctx.timezone, playerId,
    snapshot, ctx.settings)
  # The year recap is for the account that owns this player and only while the
  # community's window is open. Both checks happen here, not in the client.
  let owned = playerStore.ownedBy(database(), ctx.communityId, user.id)
  if owned.isSome and owned.get["id"].getStr == playerId:
    let openUntil = snapshot.stringValue(ctx.settings, keyRecapOpenUntil)
    if recapDomain.recapOpen(communityToday(database(), ctx.timezone), openUntil):
      let year = snapshot.intValue(ctx.settings, keyRecapYear)
      body["recap"] = ratingRecap.recapFor(database(), ctx.communityId,
        ctx.timezone, playerId, year)
  jsonResponse(request, 200, body)

proc sessionPlayerIds(communityId, sessionId: string): seq[string] =
  ## The players who took part in one session. A share code opens that session,
  ## so the public board it serves is this set and never the whole community.
  sessionDetail.participantIds(database().scoped(communityId), communityId,
    sessionId)

proc getSharedRanking(request: Request, code, playerId: string,
                      snapshot: Snapshot) =
  ## The share code names one session, so the public detail is that player's row
  ## on the shared board. Anyone who did not play in the session is a 404, even
  ## if they sit high on the community ladder.
  let found = shareStore.resolve(database(), application.keyring, code)
  if found.isNone:
    problem(request, 404, "NOT_FOUND", "link not found")
    return
  let playerIds = sessionPlayerIds(found.get.communityId, found.get.sessionId)
  if playerId notin playerIds:
    problem(request, 404, "NOT_FOUND", "player is not on the board")
    return
  # Anonymous read: the code named the community, so it is declared here rather
  # than resolved from a membership this spectator never had.
  let community = database().scoped(found.get.communityId)
  let settings = currentSettings(community, found.get.communityId)
  rankingPlayer(request, found.get.communityId, found.get.timezone, playerId,
    snapshot, settings, playerIds)

proc getSharedRankings(request: Request, code: string, snapshot: Snapshot) =
  let found = shareStore.resolve(database(), application.keyring, code)
  if found.isNone:
    problem(request, 404, "NOT_FOUND", "link not found")
    return
  let community = database().scoped(found.get.communityId)
  let settings = currentSettings(community, found.get.communityId)
  communityBoard(request, found.get.communityId, found.get.timezone, snapshot,
    settings, sessionPlayerIds(found.get.communityId, found.get.sessionId))

proc upgradeSocket(request: Request, snapshot: Snapshot, kind, channelId,
                   clientAddress: string) =
  ## Reached only after the origin check in `handleWebSocket`. The ticket is a
  ## query parameter, so it is read here and never echoed: this process keeps no
  ## access log and no log line below repeats the request path.
  let ticket = request.queryParams["ticket"]
  let consumed = wsTicket.consume(database(), ticket, kind, channelId)
  if consumed.isNone:
    problem(request, 401, "UNAUTHENTICATED",
      "ticket is invalid, expired or already used")
    return
  var socket: WebSocket
  try:
    socket = request.upgradeToWebSocket()
  except QummyError:
    problem(request, 400, "UPGRADE_REQUIRED", "websocket upgrade required")
    return
  let caps = WatcherCaps(
    perSession: snapshot.intValue(%*{}, keyWsMaxWatchersPerSession),
    perIp: snapshot.intValue(%*{}, keyWsMaxWatchersPerIp),
    process: snapshot.intValue(%*{}, keyWsMaxWatchersProcess))
  let userId =
    if consumed.get.userId.isSome: consumed.get.userId.get else: ""
  # The per-address watcher cap would become a platform-wide cap behind the CDN
  # edge, so a signed-in watcher is bucketed by user id. Shared links have no
  # user, and their per-channel cap already applies.
  let watcherBucket =
    if userId.len > 0: "user:" & userId
    else: clientAddress
  if not application.hub.admit(socket, kind & ":" & channelId, userId,
      watcherBucket, caps):
    socket.send(fullFrame)
    socket.close()
    return
  socket.send(readyFrame)

proc handleWebSocket(request: Request, snapshot: Snapshot, parts: seq[string]) =
  if request.httpMethod != "GET":
    problem(request, 405, "METHOD", "")
    return
  # Origin is checked before anything else on both channels, so a browser
  # handshake either comes from `security.allowed_origins` or never upgrades.
  # Handshakes without Origin are not browser-driven and authenticate by ticket
  # alone, matching the rule `csrfCheck` already applies to cookie requests.
  let origin = request.headers["Origin"]
  if origin.len > 0 and not originAllowed(snapshot, origin):
    originNotAllowed(request)
    return
  let address = clientIp(request, trustedProxies())
  if parts.len == 6 and parts[2] == "c" and parts[4] == "sessions":
    # The ticket names the session, but the URL also names a community: refuse
    # a handshake that combines a valid ticket with someone else's slug.
    if not sessionDetail.inCommunitySlug(database(), parts[5], parts[3]):
      problem(request, 404, "NOT_FOUND", "session not found")
      return
    upgradeSocket(request, snapshot, wsTicket.kindSession, parts[5], address)
    return
  if parts.len == 4 and parts[2] == "share":
    let found = shareStore.resolve(database(), application.keyring, parts[3])
    if found.isNone:
      problem(request, 401, "UNAUTHENTICATED",
        "ticket is invalid, expired or already used")
      return
    upgradeSocket(request, snapshot, wsTicket.kindShare, found.get.linkId, address)
    return
  routeNotFound(request)

proc sendSnapshot(request: Request, status: int, snapshot: JsonNode,
                  extra: openArray[(string, string)] = []) =
  let etag =
    if snapshot.hasKey("version"):
      "\"" & $snapshot["version"].getInt() & "\""
    else:
      ""
  # The same conditional read the session detail already offers, so a poll that
  # holds the current version costs a 304 instead of the whole bracket. Only a
  # GET may answer 304: a write that carries If-None-Match has already
  # committed and must return its body.
  if request.httpMethod == "GET" and status == 200 and etag.len > 0 and
      ifNoneMatchHits(request, etag):
    send(request, 304, @[("ETag", etag), ("Cache-Control", "no-store")], "")
    return
  var headers: seq[(string, string)] = @[]
  if etag.len > 0:
    headers.add(("ETag", etag))
  for pair in extra:
    headers.add(pair)
  jsonResponse(request, status, snapshot, headers)

proc saveFailure(request: Request, status: tournamentStore.SaveStatus) =
  case status
  of tournamentStore.svOk:
    discard
  of tournamentStore.svNotFound:
    problem(request, 404, "NOT_FOUND", "tournament not found")
  of tournamentStore.svStale:
    problem(request, 412, "STALE_VERSION", "tournament changed since If-Match")
  of tournamentStore.svInvalid:
    problem(request, 400, "INVALID_TOURNAMENT", "tournament body is invalid")
  of tournamentStore.svLocked:
    problem(request, 403, "FORBIDDEN", "rating source is finalized")

proc listTournamentsRoute(request: Request, ctx: CommunityContext,
                          snapshot: Snapshot) =
  let (limit, offset) = pageParams(request, snapshot)
  var items = newJArray()
  for item in tournamentStore.list(database(), ctx.communityId,
      request.queryParams.getOrDefault("format", ""), limit, offset):
    items.add(item)
  jsonResponse(request, 200, %*{"items": items})

proc createTournamentRoute(request: Request, ctx: CommunityContext,
                           user: AuthUser,
                    snapshot: Snapshot) =
  # Parse before claiming: a malformed body must not own the key, or the
  # corrected retry answers 409 for the rest of the TTL.
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  let claimed = claimWrite(request, ctx, user)
  if claimed.isNone:
    return
  let w = claimed.get
  var status: tournamentStore.SaveStatus
  var snapshot: JsonNode
  auditedWrite(proc(tx: Db, conn: DbConn) =
    (status, snapshot) = tournamentStore.create(tx,
      ctx.communityId, user.id, body)
    if status == tournamentStore.svOk:
      let id = snapshot["id"].getStr()
      auditConn(conn, "tournament.create", ctx, user, "tournament", id,
        %*{"id": id, "version": snapshot["version"]})
      w.complete(201, snapshot, tx))
  if status == tournamentStore.svInvalid:
    w.release()
    invalidBodyResponse(request, "INVALID_TOURNAMENT",
      "tournament body is invalid", snapshot)
    return
  if status != tournamentStore.svOk:
    w.release()
    saveFailure(request, status)
    return
  let id = snapshot["id"].getStr()
  sendSnapshot(request, 201, snapshot,
    [("Location", "/c/" & ctx.slug & "/tournaments/" & id)])

proc getTournamentRoute(request: Request, ctx: CommunityContext, id: string) =
  let snapshot = tournamentStore.load(database(), ctx.communityId, id)
  if snapshot.isNone:
    problem(request, 404, "NOT_FOUND", "tournament not found")
    return
  sendSnapshot(request, 200, snapshot.get)

proc putTournamentRoute(request: Request, ctx: CommunityContext, user: AuthUser,
                        id: string,
                    snapshot: Snapshot) =
  let version = requireIfMatch(request)
  if version.isNone:
    return
  # The body is parsed before the key is claimed, so a 400 leaves no owner.
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  let claimed = claimWrite(request, ctx, user, "tournament/" & id)
  if claimed.isNone:
    return
  let w = claimed.get
  var status: tournamentStore.SaveStatus
  var snapshot: JsonNode
  auditedWrite(proc(tx: Db, conn: DbConn) =
    (status, snapshot) = tournamentStore.replace(tx,
      ctx.communityId, id, user.id, body, version.get)
    if status == tournamentStore.svOk:
      auditConn(conn, "tournament.update", ctx, user, "tournament", id,
        %*{"id": id, "version": snapshot["version"]})
      w.complete(200, snapshot, tx))
  case status
  of tournamentStore.svOk:
    sendSnapshot(request, 200, snapshot)
  of tournamentStore.svInvalid:
    w.release()
    invalidBodyResponse(request, "INVALID_TOURNAMENT",
      "tournament body is invalid", snapshot)
  else:
    w.release()
    saveFailure(request, status)

proc ingestTournamentRating(request: Request, ctx: CommunityContext,
                           user: AuthUser, id: string, snapshot: Snapshot) =
  ## Admin-only. The source must be signed off first, which is the v1 gate and
  ## the reason a running bracket cannot leak half a tournament into the board.
  let params = ratingParamsFor(ctx, snapshot)
  var result: ratingTournament.TournamentIngestResult
  auditedWrite(proc(tx: Db, conn: DbConn) =
    result = ratingTournament.ingestTournament(tx,
      ctx.communityId, id, params)
    if result.status == ratingTournament.tisOk:
      auditConn(conn, "rating.tournament.ingest", ctx, user, "tournament", id,
        %*{"events": result.events, "deltas": result.deltas}))
  case result.status
  of ratingTournament.tisOk:
    discard application.ratingJobs.enqueue(ratingJobs.jkReconcile,
      ctx.communityId)
    jsonResponse(request, 200, %*{"events": result.events,
      "deltas": result.deltas})
  of ratingTournament.tisNotFinal:
    problem(request, 400, "INVALID_STATE",
      "tournament must be finalized before rating")
  of ratingTournament.tisNotFound:
    problem(request, 404, "NOT_FOUND", "tournament not found")

proc clearTournamentRating(request: Request, ctx: CommunityContext,
                           user: AuthUser, id: string) =
  ## An id that names no tournament is a 404, like the session variant: the
  ## caller is asking to undo something, and "there was nothing there" is the
  ## answer. Only a known tournament reaches the rebuild.
  if not tournamentStore.exists(database(), ctx.communityId, id):
    problem(request, 404, "NOT_FOUND", "tournament not found")
    return
  if ratingIngest.sourceFinalized(database(), ctx.communityId, id):
    problem(request, 403, "FORBIDDEN", "rating source is finalized")
    return
  var removed = 0
  auditedWrite(proc(tx: Db, conn: DbConn) =
    removed = ratingIngest.revertSource(tx, ctx.communityId, id)
    auditConn(conn, "rating.tournament.revert", ctx, user, "tournament", id,
      %*{"removedDeltas": removed}))
  if removed > 0:
    discard application.ratingJobs.enqueue(ratingJobs.jkRebuild,
      ctx.communityId)
  send(request, 204)

proc deleteTournamentRoute(request: Request, ctx: CommunityContext,
                           user: AuthUser, id: string) =
  ## The Idempotency-Key is accepted but not persisted: a repeated delete is
  ## already a 404, and a 204 must not carry a replay body. A signed-off source
  ## has to be reverted first: deleting it would erase a ledger decision.
  if ratingIngest.sourceFinalized(database(), ctx.communityId, id):
    problem(request, 403, "FORBIDDEN", "rating source is finalized")
    return
  var deleted = false
  var removed = 0
  auditedWrite(proc(tx: Db, conn: DbConn) =
    deleted = tournamentStore.remove(tx, ctx.communityId, id)
    if deleted:
      # The rating event named this tournament; deleting the tournament without
      # it would leave points on the board for a bracket that no longer exists.
      removed = ratingIngest.revertSource(tx, ctx.communityId, id)
      discard ratingIngest.dropSource(tx, ctx.communityId, id)
      auditConn(conn, "tournament.delete", ctx, user, "tournament", id,
        %*{"id": id, "removedDeltas": removed}))
  if not deleted:
    problem(request, 404, "NOT_FOUND", "tournament not found")
    return
  if removed > 0:
    discard application.ratingJobs.enqueue(ratingJobs.jkRebuild,
      ctx.communityId)
  send(request, 204)

proc patchTournamentMatchRoute(request: Request, ctx: CommunityContext,
                               user: AuthUser, id, matchId: string,
                    snapshot: Snapshot) =
  let version = requireIfMatch(request)
  if version.isNone:
    return
  # Same order as the other two: parse, then claim.
  var body: JsonNode
  if not jsonBody(request, snapshot, body):
    return
  let claimed = claimWrite(request, ctx, user,
    "tournament/" & id & "/match/" & matchId)
  if claimed.isNone:
    return
  let w = claimed.get
  var status: tournamentStore.PatchStatus
  var snapshot: JsonNode
  auditedWrite(proc(tx: Db, conn: DbConn) =
    (status, snapshot) = tournamentStore.patchMatch(tx,
      ctx.communityId, id, matchId, body, version.get)
    if status == tournamentStore.ptOk:
      auditConn(conn, "tournament.match.patch", ctx, user, "tournament", id,
        %*{"id": id, "matchId": matchId, "version": snapshot["version"]})
      w.complete(200, snapshot, tx))
  case status
  of tournamentStore.ptOk:
    sendSnapshot(request, 200, snapshot)
  of tournamentStore.ptInvalid:
    w.release()
    invalidBodyResponse(request, "INVALID_TOURNAMENT",
      "tournament match body is invalid", snapshot)
  of tournamentStore.ptNotFound:
    w.release()
    problem(request, 404, "NOT_FOUND", "tournament or match not found")
  of tournamentStore.ptStale:
    w.release()
    problem(request, 412, "STALE_VERSION", "tournament changed since If-Match")
  of tournamentStore.ptLocked:
    w.release()
    problem(request, 403, "FORBIDDEN", "rating source is finalized")

proc outdatedClient(request: Request): bool =
  ## A bundle built for a different major speaks a contract this server does not
  ## serve, so it is told to reload instead of failing one request at a time.
  ## No header (CLI, probes) and unparsable values pass: only a different major
  ## is evidence of a bundle that must be reloaded.
  ##
  ## The newer-than-server case is what a rollback looks like: the image went
  ## back, the tab is still running the newer bundle, and without this it would
  ## keep talking to a server that cannot answer it.
  let header = request.headers["X-API-Version"].strip()
  if header.len == 0:
    return false
  let client =
    try: parseInt(header.split('.')[0])
    except ValueError: return false
  let server =
    try: parseInt(appVersion.split('.')[0])
    except ValueError: return false
  client != server

proc rejectLargeBody(request: Request, snapshot: Snapshot): bool =
  ## `true` means the 413 is already sent, so `route()` is one chain of guards
  ## that answer for themselves.
  if request.body.len == 0 or not bodyTooLarge(request, snapshot):
    return false
  # A body the guard refused is not read any further, so the connection ends
  # with this answer. Without the header a caller keeps the socket open waiting
  # for a request that will never be read (QAE-02).
  problem(request, 413, "BODY_TOO_LARGE", "request body exceeds the limit",
    headers = [("Connection", "close")])
  true

proc rejectCrossSite(request: Request, snapshot: Snapshot): bool =
  if csrfCheck(request, snapshot) != csrfRejected:
    return false
  originNotAllowed(request)
  true

proc rejectShareScrape(request: Request, snapshot: Snapshot,
                       identity: RateIdentity): bool =
  ## Share links are limited per viewer, so one scraper cannot exhaust the
  ## budget of the group that holds the link, and per code at a looser ceiling
  ## so a pool of addresses still cannot replay a scraped code without bound.
  ## The identity was resolved once for the route quota, so this check never
  ## validates the cookie a second time.
  let path = request.path
  if not path.startsWith("/s/"):
    return false
  let parts = path.split('/')
  if parts.len < 3:
    return false
  let codeKey = sha256Hex(parts[2])[0 .. 15]
  let limit = snapshot.intValue(%*{}, keySecurityShareScrapeLimit)
  if quota(request, snapshot, "share", codeKey, "",
      limit * shareGlobalFactor, evictable = true):
    return true
  quota(request, snapshot, "share", codeKey & "|" & identity.key,
    identity.address, limit, evictable = true)

const
  conflictSqlStates = ["23001", "23503", "23505"]
  schemaSqlStates = ["23502", "23514", "54000"]
  formatSqlStates = ["22P02", "22007", "22008"]
  ## `55P03` is lock_not_available: a rating rebuild holds the community
  ## advisory lock, so a lock/unlock caller must get a retryable 503 rather
  ## than a 500 that reads like a defect in the request.
  ##
  ## REL-BE-04: three more conditions are retryable, not defects.
  ## `57014` is query_canceled, which is what `statement_timeout` raises under
  ## a club-night burst; `57P01` is admin_shutdown, a PostgreSQL restart or
  ## failover; `08006` is connection_failure, the socket went away underneath
  ## the query. Answering 500 for these alerted them as code defects and made
  ## clients that retry on 503 give up instead.
  busySqlStates = ["55P03", "57014", "57P01", "08006"]

proc statusForSqlState*(state: string): int =
  ## One integrity violation, one status, decided once at the HTTP boundary.
  ## A duplicate or a missing/restricted reference is a conflict; a value the
  ## schema rejects or cannot cast is the caller's mistake, not an internal
  ## fault. A lock that is held by another transaction is temporary, so it is
  ## a 503. Everything else is a 500.
  if state in busySqlStates:
    503
  elif state in conflictSqlStates:
    409
  elif state in schemaSqlStates or state in formatSqlStates:
    400
  else:
    500

proc codeForSqlState*(state: string): string =
  case statusForSqlState(state)
  of 503: "UNAVAILABLE"
  of 409: "CONFLICT"
  of 400: "INVALID_INPUT"
  else: "INTERNAL"

proc detailForSqlState(state: string): string =
  ## The envelope keeps one sentence per cause, not one per status, because the
  ## legacy UI renders `detail` verbatim.
  if state in busySqlStates:
    "database is busy"
  elif state in formatSqlStates:
    "a value has the wrong format"
  elif state in schemaSqlStates:
    "a value does not satisfy the schema"
  elif state == "23505":
    "a value already exists"
  else:
    "the row is still referenced by other data"

# --- routing ----------------------------------------------------------------
#
# Each family is one proc and the caller picks it by segment. The "method not
# allowed" answer is not a second list of sub-paths: `routeNotFound` asks the
# generated contract whether the path names a shape, so every sub-path exists
# once, in `routes_gen` (SQ-05). A known shape with a wrong verb is a 405 and an
# invented one is still a 404.

proc dispatchFixedRoute(request: Request, path, verb: string,
                        snapshot: Snapshot): bool =
  ## The routes with no `/c/{slug}` prefix. `true` means the request was
  ## answered here; `false` sends it on to the prefix families.
  case path
  of "/auth/start":
    if verb == "POST": startAuth(request, snapshot)
    else: methodNotAllowed(request)
  of "/auth/callback":
    if verb == "GET": finishAuth(request, snapshot)
    else: methodNotAllowed(request)
  of "/auth/logout":
    if verb == "POST": logout(request, snapshot)
    else: methodNotAllowed(request)
  of "/auth/me":
    if verb == "GET": me(request, snapshot)
    else: methodNotAllowed(request)
  of "/auth/sessions":
    if verb == "GET": listAuthSessions(request, snapshot)
    elif verb == "DELETE": revokeOtherSessions(request, snapshot)
    else: methodNotAllowed(request)
  of "/communities":
    if verb == "POST": createCommunity(request, snapshot)
    elif verb == "GET": listCommunities(request, snapshot)
    else: methodNotAllowed(request)
  of "/directory":
    if verb == "GET": directory(request, snapshot)
    else: methodNotAllowed(request)
  else:
    return false
  true

proc dispatchPlayers(request: Request, parts: seq[string], verb: string,
                     access: Access, snapshot: Snapshot) =
  let authorized = scoped(request, snapshot, parts[2], access)
  if authorized.isNone:
    return
  let (user, ctx) = authorized.get
  if parts.len == 4 and verb == "GET":
    listPlayersRoute(request, ctx, user.id, snapshot)
  elif parts.len == 4 and verb == "POST":
    createPlayerRoute(request, ctx, user, snapshot)
  elif parts.len == 5 and verb == "GET":
    getPlayerRoute(request, ctx, user, parts[4])
  elif parts.len == 5 and verb == "PATCH":
    patchPlayerRoute(request, ctx, user, parts[4], snapshot)
  elif parts.len == 5 and verb == "DELETE":
    deletePlayerRoute(request, ctx, user, parts[4])
  elif parts.len == 6 and parts[5] == "achievements" and verb == "GET":
    playerAchievements(request, ctx, parts[4], snapshot)
  elif parts.len == 6 and parts[5] == "stats" and verb == "GET":
    playerStats(request, ctx, user, parts[4], snapshot)
  elif parts.len == 6 and parts[5] == "merge" and verb == "POST":
    mergePlayerRoute(request, ctx, user, parts[4], snapshot)
  elif parts.len == 6 and parts[5] == "claims" and verb == "GET":
    listClaimsRoute(request, ctx, user, parts[4], snapshot)
  elif parts.len == 6 and parts[5] == "claims" and verb == "POST":
    submitClaim(request, ctx, user, parts[4])
  elif parts.len == 7 and parts[5] == "claims" and verb == "PATCH":
    decideClaim(request, ctx, user, parts[4], parts[6], snapshot)
  elif parts.len == 6 and parts[5] == "claim" and verb == "DELETE":
    releaseOwnClaim(request, ctx, user, parts[4])
  else:
    routeNotFound(request)

proc dispatchSessions(request: Request, parts: seq[string], verb: string,
                      access: Access, snapshot: Snapshot) =
  let authorized = scoped(request, snapshot, parts[2], access)
  if authorized.isNone:
    return
  let (user, ctx) = authorized.get
  if parts.len == 4 and verb == "GET":
    listSessions(request, ctx, snapshot)
  elif parts.len == 4 and verb == "POST":
    createSession(request, ctx, user, snapshot)
  elif parts.len == 5 and verb == "GET":
    getSessionDetail(request, ctx, parts[4])
  elif parts.len == 5 and verb == "PATCH":
    patchSession(request, ctx, user, parts[4], snapshot)
  elif parts.len == 5 and verb == "DELETE":
    deleteSession(request, ctx, user, parts[4])
  elif parts.len == 6 and parts[5] in ["lock", "unlock"]:
    if verb == "POST":
      setSessionLock(request, ctx, user, parts[4], parts[5] == "lock", snapshot)
    else:
      methodNotAllowed(request)
  elif parts.len == 6 and parts[5] == "standings" and verb == "GET":
    getSessionStandingsRoute(request, ctx, parts[4])
  elif parts.len == 6 and parts[5] == "share":
    case verb
    of "POST": createShare(request, ctx, user, parts[4], snapshot)
    of "GET": getShareLink(request, ctx, user, parts[4])
    of "DELETE": deleteShareLink(request, ctx, user, parts[4])
    else: methodNotAllowed(request)
  elif parts.len == 6 and parts[5] == "swap" and verb == "POST":
    swapSession(request, ctx, user, parts[4], snapshot)
  elif parts.len == 6 and parts[5] == "ws-ticket" and verb == "POST":
    issueSessionTicket(request, ctx, user, parts[4], snapshot)
  elif parts.len == 6 and parts[5] == "rating":
    case verb
    of "POST": ingestSessionRating(request, ctx, user, parts[4], snapshot)
    of "DELETE": clearSessionRating(request, ctx, user, parts[4])
    else: methodNotAllowed(request)
  elif parts.len == 6 and parts[5] == "schedule" and verb == "PUT":
    putScheduleRoute(request, ctx, user, parts[4], snapshot)
  elif parts.len == 6 and parts[5] == "absent" and verb == "PATCH":
    setAbsentRoute(request, ctx, user, parts[4], snapshot)
  elif parts.len == 7 and parts[5] == "games":
    case verb
    of "GET": getGameRoute(request, ctx, parts[4], parts[6])
    of "PATCH":
      setGameScoreRoute(request, ctx, user, parts[4], parts[6], snapshot)
    else: methodNotAllowed(request)
  elif parts.len == 8 and parts[5] == "games" and parts[7] == "skip" and
       verb == "PATCH":
    skipGameRoute(request, ctx, user, parts[4], parts[6], snapshot)
  else:
    routeNotFound(request)

proc dispatchTournaments(request: Request, parts: seq[string], verb: string,
                         access: Access, snapshot: Snapshot) =
  let authorized = scoped(request, snapshot, parts[2], access)
  if authorized.isNone:
    return
  let (user, ctx) = authorized.get
  if parts.len == 4 and verb == "GET":
    listTournamentsRoute(request, ctx, snapshot)
  elif parts.len == 4 and verb == "POST":
    createTournamentRoute(request, ctx, user, snapshot)
  elif parts.len == 5 and verb == "GET":
    getTournamentRoute(request, ctx, parts[4])
  elif parts.len == 5 and verb == "PUT":
    putTournamentRoute(request, ctx, user, parts[4], snapshot)
  elif parts.len == 5 and verb == "DELETE":
    deleteTournamentRoute(request, ctx, user, parts[4])
  elif parts.len == 7 and parts[5] == "matches" and verb == "PATCH":
    patchTournamentMatchRoute(request, ctx, user, parts[4], parts[6], snapshot)
  elif parts.len == 6 and parts[5] == "rating":
    case verb
    of "POST": ingestTournamentRating(request, ctx, user, parts[4], snapshot)
    of "DELETE": clearTournamentRating(request, ctx, user, parts[4])
    else: methodNotAllowed(request)
  else:
    routeNotFound(request)

proc dispatchRatings(request: Request, parts: seq[string], verb: string,
                     access: Access, snapshot: Snapshot) =
  ## `/c/{slug}/ratings/rebuild` and `/c/{slug}/rating-sources[/{id}]`. Both are
  ## admin routes, and the gate runs before the shape is inspected.
  let admin = scoped(request, snapshot, parts[2], access)
  if admin.isNone:
    return
  if parts[3] == "ratings" and parts.len == 5 and parts[4] == "rebuild" and
     verb == "POST":
    rebuildRatings(request, admin.get[1], admin.get[0])
  elif parts[3] == "rating-sources" and parts.len == 4 and verb == "GET":
    listRatingSources(request, admin.get[1], snapshot)
  elif parts[3] == "rating-sources" and parts.len == 5 and verb == "PATCH":
    patchRatingSource(request, admin.get[1], admin.get[0], parts[4], snapshot)
  elif parts[3] == "rating-sources" and parts.len == 5 and verb == "DELETE":
    removeRatingSource(request, admin.get[1], admin.get[0], parts[4])
  else:
    routeNotFound(request)

proc dispatchCommunity(request: Request, parts: seq[string], verb: string,
                       access: Access, snapshot: Snapshot) =
  ## `members`, `join-requests`, `claims`, `invites` and `config`. The anonymous
  ## join request is the public door of a community the caller is not a member
  ## of, so it is answered before the gate.
  if parts.len == 4 and parts[3] == "join-requests" and verb == "POST":
    requestJoin(request, parts[2], snapshot)
    return
  let authorized = scoped(request, snapshot, parts[2], access)
  if authorized.isNone:
    return
  let (user, ctx) = authorized.get
  if parts[3] == "members" and parts.len == 4 and verb == "GET":
    listMembers(request, ctx, snapshot)
  elif parts[3] == "config" and parts.len == 4 and verb == "GET":
    communityConfig(request, ctx, snapshot)
  elif parts[3] == "members" and parts.len == 5:
    if verb == "PATCH": patchMemberRole(request, ctx, user, parts[4], snapshot)
    elif verb == "DELETE": removeMember(request, ctx, user, parts[4])
    else: methodNotAllowed(request)
  elif parts[3] == "join-requests" and parts.len == 4 and verb == "GET":
    listJoinRequests(request, ctx, snapshot)
  elif parts[3] == "join-requests" and parts.len == 5 and verb == "PATCH":
    decideJoinRequest(request, ctx, user, parts[4], snapshot)
  elif parts[3] == "claims" and parts.len == 4 and verb == "GET":
    listPendingClaims(request, ctx, snapshot)
  elif parts[3] == "invites" and parts.len == 4 and verb == "POST":
    createInvite(request, ctx, user, snapshot)
  else:
    routeNotFound(request)

proc dispatchSettings(request: Request, parts: seq[string], verb: string,
                      access: Access, snapshot: Snapshot) =
  ## Settings are a member read and an admin write: a host raises scores, not
  ## the ceiling.
  if verb == "GET":
    let authorized = scoped(request, snapshot, parts[2], access)
    if authorized.isNone:
      return
    getCommunitySettings(request, authorized.get[1], snapshot)
  elif verb == "PATCH":
    let admin = scoped(request, snapshot, parts[2], access)
    if admin.isNone:
      return
    patchCommunitySettings(request, admin.get[1], admin.get[0], snapshot)
  else:
    methodNotAllowed(request)

proc dispatchRankings(request: Request, parts: seq[string], verb: string,
                      access: Access, snapshot: Snapshot) =
  let authorized = scoped(request, snapshot, parts[2], access)
  if authorized.isNone:
    return
  let ctx = authorized.get[1]
  if verb != "GET":
    methodNotAllowed(request)
  elif parts.len == 4:
    communityBoard(request, ctx.communityId, ctx.timezone, snapshot,
      ctx.settings)
  else:
    rankingPlayer(request, ctx.communityId, ctx.timezone,
      parts[4], snapshot, ctx.settings)

proc dispatchShare(request: Request, parts: seq[string], verb: string,
                   snapshot: Snapshot) =
  ## `/s/{code}` and its readings. The code is the only secret, so these are
  ## public and the scrape guard in `dispatch` is what bounds them.
  let code = parts[2]
  if parts.len == 3 and verb == "GET":
    getShared(request, code)
  elif parts.len == 4 and parts[3] == "rankings" and verb == "GET":
    getSharedRankings(request, code, snapshot)
  elif parts.len == 5 and parts[3] == "rankings" and verb == "GET":
    getSharedRanking(request, code, parts[4], snapshot)
  elif parts.len == 4 and parts[3] == "ws-ticket" and verb == "POST":
    issueShareTicket(request, code, snapshot)
  else:
    routeNotFound(request)

proc dispatchProbe(request: Request, path: string): bool =
  ## The probes answer before any database or config read and outside the
  ## quota. A liveness check that needs a database is a database probe, and a
  ## burst must never answer 429 to the probe that decides a deploy is healthy.
  if path != "/healthz" and path != "/readyz":
    return false
  if request.httpMethod != "GET":
    methodNotAllowed(request)
  elif path == "/healthz":
    send(request, 200, """{"status":"ok"}""")
  else:
    readyz(request)
  true

proc dispatchPlatform(request: Request, path, verb: string): bool =
  ## `/ops/*` and `/version` are process-level: no community context, and an
  ## unknown `/ops` sub-path is still a 404 rather than a shape.
  if path.startsWith("/ops/"):
    if path == "/ops/ping" and verb == "GET":
      opsPing(request)
    else:
      routeNotFound(request)
    return true
  if path != "/version":
    return false
  if verb == "GET":
    jsonResponse(request, 200, %*{"version": appVersion, "commit": appCommit})
  else:
    methodNotAllowed(request)
  true

proc dispatchInviteAccept(request: Request, parts: seq[string], verb: string,
                          snapshot: Snapshot): bool =
  ## `/invites/{token}/accept` is a fixed shape with no community prefix: the
  ## token names the invite, so the caller does not need the slug first.
  if parts.len != 4 or parts[1] != "invites" or parts[3] != "accept":
    return false
  if verb == "POST": acceptInvite(request, parts[2], snapshot)
  else: methodNotAllowed(request)
  true

proc dispatchSocket(request: Request, parts: seq[string],
                    snapshot: Snapshot): bool =
  ## `/ws/c/{slug}/sessions/{id}` and `/ws/share/{code}`: the handshake has its
  ## own origin check and authenticates by ticket, so it leaves the HTTP chain.
  if parts.len < 3 or parts[1] != "ws":
    return false
  handleWebSocket(request, snapshot, parts)
  true

proc dispatch(request: Request) =
  let path = request.path
  if dispatchProbe(request, path):
    return
  let parts = path.split('/')
  let verb = request.httpMethod
  # The one access table: the test in modules/account compares this with
  # testdata/authz/matrix.yaml, so a class cannot change here alone.
  let access = operationAccess(verb, path)
  let snapshot = configSnapshot()
  if rejectLargeBody(request, snapshot):
    return
  if rejectCrossSite(request, snapshot):
    return
  # Resolve the address once: the identity pre-limit, the route budget and
  # the share budget all use it.
  let address = clientIp(request, trustedProxies())
  let now = utcNow().toTime.toUnixFloat
  let token = cookieValue(request, "majadu_session")
  # A cookie that was not validated in this window is a database lookup
  # candidate. Charge the address's pre-limit before it, so random cookies
  # are refused here and never reach `account.sessions`.
  if token.len > 0 and not application.identityCache.knows(token, now):
    if preLimit(request, snapshot, address, now):
      return
  let identity = requestIdentity(request, snapshot, address)
  if quota(request, snapshot, currentRouteLabel, identity,
      snapshot.intValue(%*{}, keySecurityRateLimitPerMinute)):
    return
  if rejectShareScrape(request, snapshot, identity):
    return
  if dispatchPlatform(request, path, verb):
    return
  if outdatedClient(request):
    problem(request, 410, "CLIENT_OUTDATED",
      "this client speaks an older contract; reload the page")
    return
  if dispatchFixedRoute(request, path, verb, snapshot):
    return
  if dispatchSocket(request, parts, snapshot):
    return
  # /c/{slug}/{family}/...
  if parts.len >= 4 and parts[1] == "c":
    case parts[3]
    of "players":
      dispatchPlayers(request, parts, verb, access, snapshot)
    of "sessions":
      dispatchSessions(request, parts, verb, access, snapshot)
    of "tournaments":
      dispatchTournaments(request, parts, verb, access, snapshot)
    of "ratings", "rating-sources":
      dispatchRatings(request, parts, verb, access, snapshot)
    of "members", "join-requests", "claims", "invites", "config":
      dispatchCommunity(request, parts, verb, access, snapshot)
    of "settings":
      dispatchSettings(request, parts, verb, access, snapshot)
    of "rankings":
      dispatchRankings(request, parts, verb, access, snapshot)
    else:
      routeNotFound(request)
    return
  if dispatchInviteAccept(request, parts, verb, snapshot):
    return
  # /s/{code} and /s/{code}/rankings
  if parts.len >= 3 and parts[1] == "s":
    dispatchShare(request, parts, verb, snapshot)
    return
  routeNotFound(request)

proc internalFailure(request: Request, error: ref Exception) =
  ## One envelope for a crash. Driver messages echo input values; the logger
  ## redacts and emits one JSON line, so a crafted path cannot forge log rows or
  ## leak a share code. The body names the request id, because the access line
  ## of a 500 and the audit rows of the write before it are found by that id.
  let requestId = currentRequestId()
  logError("request failed",
    [("error", error.msg), ("path", request.path),
     ("request_id", requestId)])
  problem(request, 500, "INTERNAL", "internal error",
    %*{"request_id": requestId})

proc guarded*(request: Request, body: proc()) =
  ## The last line of the request chain. Every branch answers with the one
  ## envelope, including a `Defect`: without this, an `IndexDefect` or a
  ## `KeyError` from a bad slice reaches qummy, which answers a plain 500 with
  ## no body, no code, no request id and no metric.
  try:
    body()
  except DbPoolTimeout:
    # The request never reached a query: answer with a retryable status instead
    # of holding the worker thread until the pool cycle unwedges.
    problem(request, 503, "UNAVAILABLE", "database is busy")
  except DbError as error:
    let status = statusForSqlState(error.sqlState)
    if status != 500:
      # PostgreSQL reports ON DELETE RESTRICT as 23001, not 23503; the player
      # delete used to fall through to the 500 branch because of that. Path and
      # body values that cannot become a uuid/date/time are cast before a row is
      # read, so 22xxx is the caller's mistake. Duplicates (23505) are conflicts.
      problem(request, status, codeForSqlState(error.sqlState),
        detailForSqlState(error.sqlState))
      return
    internalFailure(request, error)
  except shareStore.ShareKeyProblem as error:
    # BE-22: a live row references a key the process does not hold. The row
    # exists, so the answer is 503, never the 404 that reads "the link was never
    # created"; the metric and the log line name the link, not the code.
    shareKeyUnavailable(request, error)
  except Defect as error:
    internalFailure(request, error)
  except CatchableError as error:
    internalFailure(request, error)

proc route(request: Request) =
  # The quota label is derived from the contract shape before any database
  # read, so even a 500 from the config snapshot carries this request's label
  # instead of the previous one's.
  currentRouteLabel = quotaRoute(request.path)
  # A community installed by a previous request on this worker thread must not
  # survive into this one: the thread is reused, the tenant is not. Cleared
  # before the first read so `loadCommunity` resolves the slug on the plain pool,
  # and cleared again in the `finally` so a handler that raises cannot leave one
  # installed for the next request either.
  currentScopedDb = nil
  # One id per request: every audit row written while serving it and the
  # access-log line share it, so a 500 can be paired with the write before it.
  beginRequest()
  try:
    guarded(request, proc() = dispatch(request))
  finally:
    currentScopedDb = nil

proc secureCookies(oidc: OidcConfig): bool =
  ## An explicit flag wins, but it cannot contradict the deployment: a public
  ## https redirect URI served with a plain cookie leaks the session, so that
  ## combination refuses to start. Without the flag the redirect URI decides,
  ## which makes a new production deployment secure by default.
  case getEnv("MAJADU_COOKIE_SECURE").strip()
  of "1":
    true
  of "0":
    if oidc.redirectUri.startsWith("https://"):
      raise newException(ValueError,
        "MAJADU_COOKIE_SECURE=0 cannot serve an https redirect URI")
    false
  else:
    oidc.redirectUri.startsWith("https://")

proc newApp*(db: Db, oidc: OidcConfig, keyring: Keyring,
             config: ConfigCache): App =
  # REL-BE-05: the worker hands a failed rebuild to the process registry, so the
  # failure reaches `rating_jobs_failed` instead of only the journal. The
  # callback keeps that dependency pointing the right way: the rating module
  # never imports the API edge's metrics.
  let jobs = newRatingJobs(db, proc(_: ratingJobs.JobKind, _: string) =
    recordRatingJobFailed())
  result = App(db: db, oidc: oidc, keyring: keyring, config: config,
      limiter: newLimiter(),
      identityCache: newIdentityCache(),
      flowBudget: newFlowBudget(),
      ratingJobs: jobs,
      hub: newHub(db),
      cookieSecure: secureCookies(oidc),
      bootstrapOwner: getEnv("MAJADU_BOOTSTRAP_OWNER_EMAIL").strip().toLowerAscii())
  jobs.start()

proc identityLookups*(app: App): int =
  ## Database lookups performed to turn a token into a user id. The rate-limit
  ## suite reads this to prove a rejected cookie did not query the database.
  app.identityCache.identityLookups()

proc install*(app: App) =
  application = app
  installHub(app.hub)

proc rotateActiveKey*(keyId: string) =
  ## Test seam for the documented rotation path: production loads the keyring
  ## once at boot, and an in-flight flow must still decrypt with the key that
  ## wrote it. Rejects an id the keyring does not hold, like `decryptWith`.
  if application.isNil:
    raise newException(ValueError, "application is not installed")
  for (candidate, _) in application.keyring.keys:
    if candidate == keyId:
      application.keyring.active = keyId
      return
  raise newException(ValueError, "unknown key id: " & keyId)

proc handler*(): RequestHandler =
  ## The App lives in a process-wide ref shared by every worker thread. qummy
  ## requires a gcsafe handler; the cast is the single audited boundary, because
  ## `application` is assigned once at boot and never mutated afterwards.
  result = proc(request: Request) {.gcsafe.} =
    {.cast(gcsafe).}:
      route(request)
