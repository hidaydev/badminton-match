import std/[json, strutils, tables, unittest]
import qummy
import platform/config/store
import ../src/security_headers

proc snapshotWithLimit(limit: int): Snapshot =
  result = Snapshot(version: 1, values: initTable[string, JsonNode]())
  result.values[$keySecurityMaxBodyBytes] = %limit

suite "security headers":
  test "a cookie is matched by its whole name, not a suffix of it":
    check hasCookie("majadu_session=abc", "majadu_session")
    check hasCookie("theme=dark; majadu_session=abc", "majadu_session")
    check not hasCookie("x_majadu_session=abc", "majadu_session")
    check not hasCookie("majadu_session_old=abc", "majadu_session")
    check not hasCookie("", "majadu_session")

  test "HSTS is only sent for secure deployments":
    var names: seq[string] = @[]
    for (key, _) in securityHeaders(secure = false):
      names.add(key)
    check "Strict-Transport-Security" notin names
    check "Content-Security-Policy" in names

  test "every response carries nosniff and a frame policy":
    let rendered = renderHeaders(securityHeaders(secure = true))
    check rendered.contains("X-Content-Type-Options: nosniff")
    check rendered.contains("X-Frame-Options: DENY")
    check rendered.contains("Strict-Transport-Security")

  test "nesting beyond the limit is detected before parsing":
    check not jsonTooDeep("""{"a":1}""", 1)
    check not jsonTooDeep("{}", 1)
    check jsonTooDeep("{}", 0)
    check jsonTooDeep("""{"a":{"b":{}}}""", 2)
    check not jsonTooDeep("""{"a":{"b":{}}}""", 3)
    check jsonTooDeep("[[[[]]]]", 3)
    check not jsonTooDeep("[[[[]]]]", 4)

  test "braces inside a string are text, not nesting":
    check not jsonTooDeep("""{"a":"[[[["}""", 1)
    check not jsonTooDeep(r"""{"a":"\"[[["}""", 1)
    # An unclosed quote swallows the rest: the body fails parsing anyway.
    check not jsonTooDeep("""{"a":"[[[[}""", 1)

  test "an empty body is never too large":
    var request = RequestObj(body: "")
    check not bodyTooLarge(request.addr, snapshotWithLimit(16))

  test "a body is too large only above the configured limit":
    var request = RequestObj(body: repeat('x', 16))
    check not bodyTooLarge(request.addr, snapshotWithLimit(16))
    request = RequestObj(body: repeat('x', 17))
    check bodyTooLarge(request.addr, snapshotWithLimit(16))

  test "the limit is read from the snapshot, not from a constant":
    var request = RequestObj(body: repeat('x', 17))
    check not bodyTooLarge(request.addr, snapshotWithLimit(32))
    check bodyTooLarge(request.addr, snapshotWithLimit(0))

  test "the socket cap is the registry ceiling, not the configured value":
    # BE-16: qummy answers a body past `maxBodyLen` with a bare 413, so a cap
    # equal to the limit would replace the documented 413 envelope. The cap must
    # stay above every limit an operator may store.
    let limits = bodyLimits(snapshotWithLimit(2_097_152))
    check limits.guardBytes == 2_097_152
    check limits.socketBytes == specFor(keySecurityMaxBodyBytes).maxValue.int
    check limits.socketBytes > limits.guardBytes
    check bodyLimits(snapshotWithLimit(1)).socketBytes == limits.socketBytes
