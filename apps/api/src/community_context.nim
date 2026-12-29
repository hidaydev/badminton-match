import std/[json, options]
import db/db
import account/domain/roles
import community/infrastructure/community_store

type
  CommunityContext* = object
    ## The only way a route reaches community-scoped data. Built from a slug and
    ## a session; no slug, no membership and no role means no context at all.
    communityId*: string
    slug*: string
    name*: string
    role*: Role
    timezone*: string
    ## The community's overrides, read once while the context is built, so every
    ## helper in one request sees the same values and pays no second query.
    settings*: JsonNode

proc loadCommunity*(db: Db, userId, slug: string): Option[CommunityContext] =
  ## Unknown slug and foreign membership are indistinguishable on purpose: both
  ## return none so the caller answers 404 and the route does not leak existence.
  ##
  ## This is the one read that *produces* the community context, so it runs
  ## before any tenant is installed. It goes through the definer function
  ## `community.membership_context`: `community.membership` is the privilege
  ## table, and under the policy set a plain join on it sees nothing.
  let row = db.queryOne(
    """select id, slug, name, timezone, role
       from community.membership_context($1, $2::uuid)""",
    @[textParam(slug), textParam(userId)])
  if row.isNone:
    return none(CommunityContext)
  let value = row.get
  let communityId = value.get("id")
  some(CommunityContext(
    communityId: communityId,
    slug: value.get("slug"),
    name: value.get("name"),
    timezone: value.get("timezone"),
    role: parseRole(value.get("role")),
    # `community.settings` carries the tenant policy, so the read has to declare
    # the community it was just resolved for. On the plain pool it returns no
    # row under the policy set, `settingsFrom(none)` yields `{}`, and every
    # override a community configured silently reverts to the platform default
    # on every `/c/{slug}` request.
    settings: currentSettings(db.scoped(communityId), communityId),
  ))
