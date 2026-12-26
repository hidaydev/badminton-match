-- 0063: the personal year recap reads its year and its closing day from config.
--
-- The recap is a time-limited feature. Its year and the last community-local
-- day it is served are community keys, so the window closes by data change, not
-- by a deploy, and no date is written into the code. The API serves the recap
-- only while the community's today is on or before recap.open_until.

insert into platform.config (key, value_type, value, min_value, max_value, scope, description) values
  ('recap.year', 'int', '2026', 2000, 2100, 'community',
   'Calendar year the personal recap reads'),
  ('recap.open_until', 'string', '"2026-12-31"', null, null, 'community',
   'Last community-local day the personal recap is served; the day itself is included')
on conflict (key) do nothing;

-- The trigger from 0024 bumps this on every write; the explicit bump makes the
-- reload intent obvious and survives a database without the trigger.
update platform.config_version set version = version + 1;
