-- 0067: a player's team-roster rows can be found without a scan.
--
-- The only index on `tournament.team_players` is `(team_id, cls)` from 0012.
-- The player pages look up a player's roster rows by community and player
-- (`modules/rating/read.nim`, the team membership reads), and no index leads
-- with either column, so each page scanned every roster row in the database.
-- Team rosters are small and grow with team-format tournaments; roster inserts
-- are rare, so the extra index costs little. A plain create, not concurrent, the
-- same convention as 0031 and 0057.

create index if not exists team_players_community_player_idx
  on tournament.team_players (community_id, player_id);
