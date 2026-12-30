import std/[options, unittest]
import account/domain/roles
import ../src/auth_middleware
import ../src/community_context

proc actor(owner = false): Option[Actor] =
  some(Actor(userId: "u1", isPlatformOwner: owner, sessionToken: "t1"))

proc ctx(role: Role): Option[CommunityContext] =
  some(CommunityContext(communityId: "c1", slug: "demo", name: "Demo",
    role: role, timezone: "Asia/Jakarta"))

suite "authorization gate":
  test "public routes never need a session":
    check gate(Access(isPublic: true), none(Actor), none(CommunityContext)) == gAllowed

  test "public routes do not depend on membership for a signed-in caller":
    check gate(Access(isPublic: true), actor(), none(CommunityContext)) == gAllowed
    check gate(Access(isPublic: true), actor(), ctx(rMember)) == gAllowed

  test "missing session is 401 before any membership lookup":
    check gate(Access(isSession: true, roles: @[rMember]), none(Actor),
      none(CommunityContext)) == gUnauthenticated

  test "foreign community is 404, not 403":
    check gate(Access(isSession: true, roles: @[rMember]), actor(),
      none(CommunityContext)) == gNotFound

  test "member can read, host can write":
    let read = Access(isSession: true, roles: @[rMember])
    let write = Access(isSession: true, roles: @[rHost, rAdmin])
    check gate(read, actor(), ctx(rMember)) == gAllowed
    check gate(write, actor(), ctx(rMember)) == gForbidden
    check gate(write, actor(), ctx(rHost)) == gAllowed
    check gate(write, actor(), ctx(rAdmin)) == gAllowed

  test "platform owner bypasses management actions only":
    let management = Access(isSession: true, ownerOnly: true)
    check gate(management, actor(owner = true), none(CommunityContext)) == gAllowed
    check gate(management, actor(owner = false), none(CommunityContext)) == gForbidden
    let write = Access(isSession: true, roles: @[rHost, rAdmin])
    check gate(write, actor(owner = true), ctx(rMember)) == gForbidden

  test "status codes match the gate":
    check statusFor(gAllowed) == 200
    check statusFor(gUnauthenticated) == 401
    check statusFor(gForbidden) == 403
    check statusFor(gNotFound) == 404

  test "every decision carries its own error code and name":
    check codeFor(gAllowed) == "OK"
    check codeFor(gUnauthenticated) == "UNAUTHENTICATED"
    check codeFor(gForbidden) == "FORBIDDEN"
    check codeFor(gNotFound) == "NOT_FOUND"
    check $gUnauthenticated == "unauthenticated"
    check $gNotFound == "not found"

  test "a missing session is refused before the owner check":
    let management = Access(isSession: true, ownerOnly: true)
    check gate(management, none(Actor), none(CommunityContext)) == gUnauthenticated
    check gate(management, none(Actor), ctx(rAdmin)) == gUnauthenticated

  test "a management route refuses a community admin who is not the platform owner":
    let management = Access(isSession: true, ownerOnly: true)
    check gate(management, actor(owner = false), ctx(rAdmin)) == gForbidden

  test "a session route with no role list admits any member and refuses a stranger":
    let anyMember = Access(isSession: true)
    check gate(anyMember, actor(), ctx(rMember)) == gAllowed
    check gate(anyMember, actor(), none(CommunityContext)) == gNotFound

  test "the deny default refuses every caller, the platform owner included":
    let deny = Access(deny: true)
    check gate(deny, none(Actor), none(CommunityContext)) == gUnauthenticated
    check gate(deny, actor(), none(CommunityContext)) == gNotFound
    check gate(deny, actor(), ctx(rAdmin)) == gForbidden
    check gate(deny, actor(owner = true), ctx(rAdmin)) == gForbidden

  test "a deny row stays closed even when a public or owner-only flag is set":
    let publicDeny = Access(isPublic: true, deny: true)
    check gate(publicDeny, none(Actor), none(CommunityContext)) == gUnauthenticated
    check gate(publicDeny, actor(), none(CommunityContext)) == gNotFound
    check gate(publicDeny, actor(), ctx(rAdmin)) == gForbidden
    let ownerDeny = Access(ownerOnly: true, deny: true)
    check gate(ownerDeny, actor(owner = true), none(CommunityContext)) == gNotFound
    check gate(ownerDeny, actor(owner = true), ctx(rAdmin)) == gForbidden
