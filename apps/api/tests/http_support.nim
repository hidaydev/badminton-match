import std/[atomics, httpclient, json, net, os, strutils, times, unittest, uri]
import qummy
import db/db
import waiters
import ../src/app
import ../src/live
import ../src/server
import account/infrastructure/oidc
import account/infrastructure/session_store
import platform/config/store
import rating/infrastructure/jobs
import share/crypto

# Callers write `testPort()` in their `let` block and pass `HttpGet`/`HttpPost`
# to `call`, so both symbols travel with the harness instead of every suite
# importing the client itself.
export net.Port
export httpclient

const
  allowedOrigin* = "http://127.0.0.1:5173"
  keysJson* = """{"1":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="}"""

# The seed allows no browser origin. Every suite that imports this harness sends
# `allowedOrigin` on its calls, so the servers it starts name that origin the way
# a deployment does, in CORS_ALLOWED_ORIGINS.
putEnv("CORS_ALLOWED_ORIGINS", allowedOrigin)

# QA-26: the OS assigns the port. A hand-maintained table already had two suites
# on 18103, and the failure mode is a ten second startup poll that blames the
# server. Bind to port 0, read the number back, close, and let the suite use it;
# the window between close and serve is a race in theory and was a weekly
# collision in practice.
proc testPort*(): Port =
  var socket = newSocket()
  defer: socket.close()
  socket.setSockOpt(OptReuseAddr, true)
  socket.bindAddr(Port(0), "127.0.0.1")
  socket.getLocalAddr()[1]

type
  ServeHandle = object
    ## The record a serve thread starts from. Nim reads the thread's argument
    ## out of this record when the thread starts, not when `createThread`
    ## returns, so it lives on the heap and is never freed.
    server: Server
    port: Port
    started: Atomic[bool]
    thread: Thread[ptr ServeHandle]

  HttpResult* = object
    status*: int
    body*: string
    headers*: seq[(string, string)]

proc serveThread(handle: ptr ServeHandle) {.thread.} =
  let server = handle.server
  let port = handle.port
  handle.started.store(true)
  try:
    server.serve(port, "127.0.0.1")
  except QummyError:
    discard

proc serveInBackground*(server: Server, port: Port) =
  ## Serves `server` from a thread of its own and returns once that thread has
  ## copied its arguments. `startServer` used to return as soon as `waitForHttp`
  ## passed, and a port that already answers through an earlier suite server
  ## passes it at once. A thread that had not started yet then read its
  ## arguments from a stack frame the caller had released, and the suite died
  ## with a SIGSEGV in `db.tx`: 7 of 10 runs before this change, 0 of 12 after.
  let handle = create(ServeHandle)
  handle.server = server
  handle.port = port
  createThread(handle.thread, serveThread, handle)
  let deadline = epochTime() + 10.0
  while not handle.started.load:
    doAssert epochTime() < deadline,
      "serve thread did not start on port " & $port.int
    sleep(1)

proc dsn*(): string = getEnv("MAJADU_PG_DSN")

proc hasDatabase*(): bool = dsn().len > 0

proc requireDatabase*() =
  ## A suite that cannot run must never look like a suite that passed. Since D-6
  ## `./task check` requires a database, so a missing DSN is always an error with
  ## the command that fixes it, never a silent exit 0.
  if hasDatabase():
    return
  raise newException(ValueError,
    "MAJADU_PG_DSN is not set: run ./task dev-db and export " &
    "MAJADU_PG_DSN=postgresql://$USER@127.0.0.1:5432/bm2_test")

proc call*(baseUrl: string, verb: HttpMethod, path: string, cookie = "",
           body = "", origin = allowedOrigin, ifMatch = "",
           extra: openArray[(string, string)] = [],
           maxRedirects = 5): HttpResult =
  ## One request shape for the whole suite. `origin = ""` deliberately omits
  ## the header so the CSRF cases can prove what a missing Origin does.
  let client = newHttpClient(timeout = 10000, maxRedirects = maxRedirects)
  defer: client.close()
  var headers = newHttpHeaders()
  if origin.len > 0:
    headers["Origin"] = origin
  if cookie.len > 0:
    headers["Cookie"] = "majadu_session=" & cookie
  if body.len > 0:
    headers["Content-Type"] = "application/json"
  if ifMatch.len > 0:
    headers["If-Match"] = ifMatch
  for (key, value) in extra:
    headers[key] = value
  let response = client.request(baseUrl & path, httpMethod = verb,
    headers = headers, body = body)
  result.status = response.code.int
  result.body = response.body
  for (key, value) in response.headers.pairs:
    result.headers.add((key, value))

proc callHeadersOnly*(baseUrl: string, path: string, cookie = "",
                      extra: openArray[(string, string)] = []): HttpResult =
  ## The status line and headers of one GET, and nothing after them. A 304 has
  ## no body (RFC 9110 15.4.5), and Nim's httpclient reads a response that has
  ## no Content-Length to the end of the connection, so on a keep-alive socket
  ## it waits for bytes that never come. The probe reads only what the response
  ## carries and closes the socket.
  let url = parseUri(baseUrl)
  let socket = newSocket()
  defer: socket.close()
  socket.connect(url.hostname, Port(url.port.parseInt))
  var request = "GET " & path & " HTTP/1.1\r\nHost: " & url.hostname & ":" &
    url.port & "\r\nConnection: close\r\n"
  if cookie.len > 0:
    request.add("Cookie: majadu_session=" & cookie & "\r\n")
  for (key, value) in extra:
    request.add(key & ": " & value & "\r\n")
  request.add("\r\n")
  socket.send(request)
  result.status = socket.recvLine(timeout = 10000).strip().
    splitWhitespace()[1].parseInt
  while true:
    let line = socket.recvLine(timeout = 10000).strip()
    if line.len == 0:
      break
    let colon = line.find(':')
    result.headers.add((line[0 ..< colon], line[colon + 1 .. ^1].strip()))

proc header*(response: HttpResult, name: string): string =
  for (key, value) in response.headers:
    if key.toLowerAscii() == name.toLowerAscii():
      return value
  ""

proc json*(response: HttpResult): JsonNode =
  parseJson(response.body)

proc queryParam*(url, name: string): string =
  for (key, value) in decodeQuery(parseUri(url).query):
    if key == name:
      return value
  ""

proc expectStatus*(response: HttpResult, status: int) =
  checkpoint("status " & $response.status & " body " & response.body)
  check response.status == status

proc expectProblem*(response: HttpResult, status: int, code = "") =
  ## Every rejection uses the shared problem shape: status, code, detail.
  checkpoint("status " & $response.status & " body " & response.body)
  check response.status == status
  if response.status != status:
    return
  let body = parseJson(response.body)
  check body.kind == JObject
  check body.hasKey("status") and body["status"].getInt() == status
  check body.hasKey("code") and body["code"].kind == JString
  check body.hasKey("detail") and body["detail"].kind == JString
  if code.len > 0:
    check body["code"].getStr() == code

var runningApp: App

proc startServer*(app: App, port: Port, baseUrl: string,
                  websocket = false) =
  ## `websocket` keeps the live-channel suite on the same harness: it needs the
  ## WebSocket handler registered next to the HTTP one.
  runningApp = app
  install(app)
  let settings = apiServerConfig(4)
  let server =
    if websocket: newServer(handler(), websocketHandler(), config = settings)
    else: newServer(handler(), config = settings)
  serveInBackground(server, port)
  # SQ-26: a bounded poll on the condition, not a fixed number of sleeps. A
  # server that never comes up fails here naming the URL it waited on.
  waitForHttp(baseUrl & "/healthz", timeoutMs = 10000)

proc newTestApp*(db: Db): App =
  newApp(db, OidcConfig(), loadKeyring(keysJson, "1"), newConfigCache(db))

proc waitForRatingJobs*(timeoutMs = 5000) =
  ## Waits for the in-process rating worker to drain. A route that moves the
  ## ledger or the badge shelf now queues that work, so a suite that reads the
  ## result calls this instead of sleeping for a guessed interval.
  doAssert not runningApp.isNil, "startServer was not called"
  if not runningApp.ratingJobs.waitIdle(timeoutMs):
    raise newException(ValueError,
      "rating worker did not drain within " & $timeoutMs & "ms")

proc identityLookups*(): int =
  ## Database lookups spent turning a session cookie into a user id. Random
  ## cookies must stop reaching that query once the pre-limit is spent.
  doAssert not runningApp.isNil, "startServer was not called"
  runningApp.identityLookups()

proc cleanupUsers*(db: Db, prefix: string) =
  discard db.execUpdate(
    """delete from account.sessions where user_id in
         (select id from platform.user where google_sub like $1)""",
    @[textParam(prefix)])
  discard db.execUpdate("delete from platform.user where google_sub like $1",
    @[textParam(prefix)])

proc cookieFor*(db: Db, userId: string): string =
  createSession(db, userId, 30)
