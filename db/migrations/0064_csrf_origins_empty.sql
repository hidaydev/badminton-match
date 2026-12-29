-- 0064: no browser origin is allowed by config.
--
-- `security.allowed_origins` shipped seeded with the two localhost dev origins,
-- so a production database accepted state-changing requests from localhost. The
-- seed only inserts (`on conflict do nothing`), so an existing database keeps
-- the old list until a migration changes it. Local runs now name their origin
-- in CORS_ALLOWED_ORIGINS (task.d/dev.sh, e2e.sh, parity.sh, the test helper),
-- and production names its origin there too.
--
-- Down path: set the value back to
--   ["http://127.0.0.1:5173","http://localhost:5173"]
-- and bump the version, as the seed carried it.

update platform.config set value = '[]'::jsonb
 where key = 'security.allowed_origins';

-- The trigger from 0024 bumps this on every write; the explicit bump makes the
-- reload intent obvious and survives a database without the trigger.
update platform.config_version set version = version + 1;
