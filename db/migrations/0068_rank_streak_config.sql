-- 0068: the rank-streak rank cut becomes configuration.
--
-- The backfill counted a date toward a rank streak only at rank 3 or better,
-- a literal in modules/achievement/infrastructure/backfill.nim. This row moves
-- that cut into platform.config, so a change is a data change and the next
-- award pass reads it on the same transaction. The value keeps the number the
-- code has always used, so behaviour is unchanged until it is edited.

insert into platform.config (key, value_type, value, min_value, max_value, scope, description) values
  ('rank.streak_top_n', 'int', '3', 1, 10000, 'platform',
   'Best rank a date may hold and still extend a rank streak')
on conflict (key) do nothing;

-- The trigger from 0024 bumps this on every write; the explicit bump makes the
-- reload intent obvious and survives a database without the trigger.
update platform.config_version set version = version + 1;
