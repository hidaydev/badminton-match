## The size guard on a real socket: `rejectLargeBody` and `bodyTooLarge` run
## before every other guard, so an oversized request must be answered with a
## problem document and must not reach a handler that writes.
##
## The limit is read from the configured snapshot, never repeated here: the
## shared `security.max_body_bytes` row is 1 MiB in the seed, and a test that
## hardcoded it would pass a rule the deployment no longer has.
##
## BE-16: the seed hid the defect, because the socket default and the configured
## value agreed at 1 MiB. This suite raises the row to 2 MiB, so a 1.5 MiB body
## can only arrive if the socket follows the config's declared ceiling rather
## than its own default, and a 3 MiB body is answered by the guard with a 413
## envelope instead of a dropped connection.

import std/[json, nativesockets, net, options, strutils, unittest]
import qummy
import db/db
import waiters
import community/infrastructure/community_store
import platform/config/store
import tests/fixtures
import ../../src/app
import ../../src/main
import ../../src/security_headers
import ../http_support

let
  port = testPort()
  baseUrl = "http://127.0.0.1:" & $uint16(port)
  slug = "body-limit-club"
  hostEmail = "limit-host@example.com"
  ## The DoD value from BE-16: high enough that the transport default would
  ## have dropped the body, low enough that the guard still decides.
  raisedLimit = 2_097_152
  underLimitBody = 1_572_864
  overLimitBody = 3 * 1024 * 1024

proc startServer(app: App, port: Port, baseUrl: string, socketBytes: int) =
  ## `socketBytes` is the boot value: `bodyLimits` over the same snapshot, the
  ## registry ceiling for the body key, so the guard, not the transport, answers
  ## an oversized request. A cap left at qummy's 1 MiB default would answer the
  ## 3 MiB body with a bare 413 first and the envelope path would stay untested.
  install(app)
  let booted = BootedApi(handler: handler(), socketBytes: socketBytes)
  let server = newApiServer(booted, 4)
  serveInBackground(server, port)
  # SQ-26: a bounded poll, not a fixed number of sleeps.
  waitForHttp(baseUrl & "/healthz")

proc paddedSessionBody(size: int, title: string): string =
  ## Exactly `size` bytes of valid JSON. The create handler ignores unknown
  ## keys, so `pad` only carries length.
  let head = "{\"title\":\"" & title & "\",\"date\":\"2026-11-09\",\"pad\":\""
  let tail = "\"}"
  if size < head.len + tail.len:
    raise newException(ValueError, "size is too small for a session body")
  head & repeat('x', size - head.len - tail.len) & tail

proc readUntilClose(socket: Socket): string =
  ## Everything the server writes until it closes, or until five idle seconds.
  while true:
    var readable = @[socket.getFd]
    if selectRead(readable, 5000) <= 0:
      break
    let chunk = socket.recv(8192)
    if chunk.len == 0:
      break
    result.add(chunk)

proc rawResponse(port: Port, path, body, cookie: string): string =
  ## A request with no `Connection` header: HTTP/1.1 defaults to keep-alive, so
  ## a server that refuses the body but keeps the socket open leaves the client
  ## waiting, and one that answers and closes is observed as a decision. The
  ## std/httpclient used by `call` sends `Connection: close` itself, which would
  ## make qummy echo the header whether the handler asked for it or not.
  let socket = newSocket()
  defer: socket.close()
  socket.connect("127.0.0.1", Port(port.int))
  var head = "POST " & path & " HTTP/1.1\r\nHost: 127.0.0.1\r\n" &
    "Content-Type: application/json\r\n" &
    "Content-Length: " & $body.len & "\r\n"
  if cookie.len > 0:
    head.add("Cookie: majadu_session=" & cookie & "\r\n")
  head.add("\r\n")
  socket.send(head & body)
  result = readUntilClose(socket)

proc rawHeadOnly(port: Port, path: string, claimedLength: int,
                 cookie: string): string =
  ## The request head alone, claiming a body qummy will refuse. qummy checks
  ## Content-Length against its body cap before it reads any body, so no body
  ## is sent: the client never races a reset from a server that closes while
  ## bytes are still unread. Like rawResponse, it sends no `Connection` header.
  let socket = newSocket()
  defer: socket.close()
  socket.connect("127.0.0.1", Port(port.int))
  var head = "POST " & path & " HTTP/1.1\r\nHost: 127.0.0.1\r\n" &
    "Content-Type: application/json\r\n" &
    "Content-Length: " & $claimedLength & "\r\n"
  if cookie.len > 0:
    head.add("Cookie: majadu_session=" & cookie & "\r\n")
  head.add("\r\n")
  socket.send(head)
  result = readUntilClose(socket)

var
  database: Db
  communityId: string
  hostCookie: string
  limit: int
  seededLimit: int

proc sessionCount(title: string): int =
  database.queryOne(
    """select count(*) as total from session.sessions
        where community_id = $1::uuid and title = $2""",
    @[textParam(communityId), textParam(title)]).get.getInt("total")

proc setMaxBodyBytes(value: int) =
  ## The cache reloads on the version counter, so the write must bump it too;
  ## updating the row alone would leave every worker on the old snapshot.
  discard database.execUpdate(
    "update platform.config set value = $1 where key = $2",
    @[textParam($value), textParam($keySecurityMaxBodyBytes)])
  discard database.execUpdate(
    "update platform.config_version set version = version + 1")

proc bootstrap() =
  database = openDb(dsn(), 1)
  purgeCommunity(database, slug)
  discard database.execUpdate(
    """delete from platform.idempotency_keys where user_id in
         (select id from platform.user where google_sub like 'limit-%')""")
  discard database.execUpdate(
    "delete from platform.user where google_sub like 'limit-%'")
  let ownerId = newUser(database, "limit-owner", "limit-owner@example.com",
    "Owner", owner = true)
  communityId = community_store.create(database, slug, "Body Limit Club",
    hostEmail, "Asia/Jakarta", ownerId).communityId
  let hostId = newUser(database, "limit-host", hostEmail, "Host")
  newMember(database, communityId, hostId, "host")
  hostCookie = cookieFor(database, hostId)
  seededLimit = loadSnapshot(database).intValue(%*{}, keySecurityMaxBodyBytes)
  doAssert seededLimit > 0, "security.max_body_bytes must be a positive limit"
  setMaxBodyBytes(raisedLimit)
  let limits = bodyLimits(loadSnapshot(database))
  limit = limits.guardBytes
  doAssert limit == raisedLimit, "the guard must follow the configured value"
  doAssert limits.socketBytes >= overLimitBody,
    "the socket must accept every body the guard has to answer for"
  startServer(newTestApp(database), port, baseUrl, limits.socketBytes)

bootstrap()

suite "body size guard over HTTP":
  test "a 1.5 MB body reaches the handler under a 2 MiB limit":
    # The old socket default was 1 MiB, so this body was dropped mid-request
    # and the client never saw an answer. It is a legal body now.
    let body = paddedSessionBody(underLimitBody, "OneAndAHalf")
    check body.len == underLimitBody
    let response = call(baseUrl, HttpPost, "/c/" & slug & "/sessions",
      hostCookie, body)
    check response.status == 201
    check parseJson(response.body)["title"].getStr() == "OneAndAHalf"
    check sessionCount("OneAndAHalf") == 1

  test "a 3 MB body is answered with the 413 envelope, not a closed socket":
    let body = paddedSessionBody(overLimitBody, "WayTooBig")
    check body.len == overLimitBody
    let response = call(baseUrl, HttpPost, "/c/" & slug & "/sessions",
      hostCookie, body)
    check response.status == 413
    check header(response, "Content-Type").startsWith("application/problem+json")
    # The envelope is the app's own answer, so it carries the same set as every
    # other response. The test server is not a secure-cookie deployment, so the
    # set has no HSTS.
    for (name, value) in securityHeaders(secure = false):
      check header(response, name) == value
    let parsed = parseJson(response.body)
    check parsed["code"].getStr() == "BODY_TOO_LARGE"
    check parsed["detail"].getStr().len > 0
    # QAE-06 stays open: the access-log line for this request carries an id, but
    # the envelope itself never has one (`errors.toJson` has no such member), so
    # a client cannot quote it. Adding it is a contract change, not a test fix.
    check not parsed.hasKey("request_id")
    check sessionCount("WayTooBig") == 0

  test "the 413 closes a keep-alive connection and says so":
    # QAE-02 residual: the envelope was already right, but the header was not.
    # Without it a client that asked for keep-alive waits for a request the
    # server will never read, which is the reset the audit recorded in another
    # shape. The raw request sends no `Connection` header on purpose.
    let body = paddedSessionBody(overLimitBody, "CloseHeader")
    let raw = rawResponse(port, "/c/" & slug & "/sessions", body, hostCookie)
    let separator = raw.find("\r\n\r\n")
    check separator > 0
    let head = raw[0 ..< separator]
    check head.startsWith("HTTP/1.1 413")
    check head.toLowerAscii().contains("connection: close")
    let parsed = parseJson(raw[separator + 4 .. ^1])
    check parsed["code"].getStr() == "BODY_TOO_LARGE"
    check parsed["status"].getInt() == 413

  test "a body past the transport ceiling is qummy's 413 and keeps the security headers":
    # qummy refuses a Content-Length past its own cap before any handler runs,
    # so there is no problem document. The answer still carries the security
    # headers (rejectHeaders, set in newApiServer), and qummy closes the socket
    # after it. The server keeps serving afterwards.
    let raw = rawHeadOnly(port, "/c/" & slug & "/sessions",
      socketBodyCeiling() + 1, hostCookie)
    let separator = raw.find("\r\n\r\n")
    check separator > 0
    let head = raw[0 ..< separator].toLowerAscii()
    check raw.startsWith("HTTP/1.1 413")
    check head.contains("connection: close")
    check head.contains("content-length: 0")
    check raw.len == separator + 4
    for (name, value) in securityHeaders(secure = false):
      check raw[0 ..< separator].contains(name & ": " & value)
    expectStatus(call(baseUrl, HttpGet, "/healthz"), 200)

  test "a body one byte over the limit is a 413 and writes no session":
    let body = paddedSessionBody(limit + 1, "TooBig")
    check body.len == limit + 1
    let response = call(baseUrl, HttpPost, "/c/" & slug & "/sessions",
      hostCookie, body)
    let responseBody = response.body
    check response.status == 413
    check header(response, "Content-Type").startsWith("application/problem+json")
    let parsed = parseJson(responseBody)
    check parsed["code"].getStr() == "BODY_TOO_LARGE"
    check parsed["detail"].getStr().len > 0
    check sessionCount("TooBig") == 0

  test "a body one byte under the limit is accepted":
    let body = paddedSessionBody(limit - 1, "JustUnder")
    check body.len == limit - 1
    let response = call(baseUrl, HttpPost, "/c/" & slug & "/sessions",
      hostCookie, body)
    let responseBody = response.body
    check response.status == 201
    check parseJson(responseBody)["title"].getStr() == "JustUnder"
    check sessionCount("JustUnder") == 1

  test "a request without a body never reaches the size guard":
    # `rejectLargeBody` returns early on an empty body, which is what keeps a
    # probe from being measured against a limit it has no body for.
    let response = call(baseUrl, HttpGet, "/healthz")
    check response.status == 200

  test "the guard reads the body, not the method":
    let body = paddedSessionBody(limit + 1, "GetTooBig")
    let response = call(baseUrl, HttpGet, "/version", hostCookie, body)
    check response.status == 413
    check parseJson(response.body)["code"].getStr() == "BODY_TOO_LARGE"

# The row belongs to the deployment, not to this suite: a standalone run with
# isolation off must leave the seeded limit behind for the next file.
setMaxBodyBytes(seededLimit)
