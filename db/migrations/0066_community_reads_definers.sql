-- 0066: the two community-wide reads on request paths take one statement each.
--
-- `directory` ran one settings query and one membership query per community, and
-- `listCommunities` one membership query per community, so an anonymous
-- directory hit cost hundreds of statements as the community count grew. Each
-- read is now one SECURITY DEFINER function, shaped like
-- `community.membership_context` (0061): fixed arguments, no caller-chosen
-- community id, owner-run, and only the columns the API returns.
--
-- `directory_rows` returns every community with its directory flag and whether
-- the given user is a member. The API keeps the visibility rule and returns only
-- the entries a caller may see. `memberships_for_user` returns only the given
-- user's own memberships, so it cannot answer "who is in this community".

create function community.directory_rows(p_key text, p_user uuid)
returns table (
  slug     text,
  name     text,
  enabled  boolean,
  member   boolean
)
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select c.slug,
         c.name,
         (s.values ->> p_key)::boolean,
         exists (select 1
                   from community.membership m
                  where m.community_id = c.id
                    and m.user_id = p_user)
    from platform.community c
    left join community.settings s on s.community_id = c.id
   order by c.slug
$$;

create function community.memberships_for_user(p_user uuid)
returns table (
  community_id uuid,
  slug         text,
  name         text,
  role         text
)
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select c.id, c.slug, c.name, m.role
    from community.membership m
    join platform.community c on c.id = m.community_id
   where m.user_id = p_user
   order by c.slug
$$;

revoke all on function community.directory_rows(text, uuid) from public;
revoke all on function community.memberships_for_user(uuid) from public;

grant execute on function community.directory_rows(text, uuid) to bm2_app;
grant execute on function community.memberships_for_user(uuid) to bm2_app;
