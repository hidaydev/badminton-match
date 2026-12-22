-- 0062: the schedule generator's scoring weights become configuration.
--
-- The generator scored every candidate game with constants in
-- apps/web/src/legacy/config/generator.ts, so a community could not tune them
-- and a change needed a deploy. These rows move them into platform.config as
-- community-scoped keys: the platform value is the default, and a community
-- may override it through its settings.
--
-- The first three keep the values the generator has always used, so behaviour
-- is unchanged until a value is changed. The last three are the carry and
-- same-tier weights chosen for the "1 carry up, 1 carry down, rest same tier"
-- target: carry bonus 4, same-tier bonus 2, over-carry penalty off (0).
-- The seed file carries the same rows for a fresh database.
insert into platform.config
  (key, value_type, value, min_value, max_value, scope, description)
values
  ('session.generator_partner_penalty', 'int', '3', 0, 100, 'community',
   'Penalty per repeated partner pairing in a generated game'),
  ('session.generator_opponent_penalty', 'int', '1', 0, 100, 'community',
   'Penalty per repeated opponent pairing in a generated game'),
  ('session.generator_tier_diff_weight', 'int', '2', 0, 100, 'community',
   'Penalty per tier point of difference between the two teams'),
  ('session.generator_carry_bonus', 'int', '4', 0, 100, 'community',
   'Bonus for a player''s first carry up or first carry down in a generated game'),
  ('session.generator_same_tier_bonus', 'int', '2', 0, 100, 'community',
   'Bonus for a same-tier pair once both players already have their carry roles'),
  ('session.generator_over_carry_penalty', 'int', '0', 0, 100, 'community',
   'Penalty for a second carry up or carry down for the same player; 0 turns it off')
on conflict (key) do update set
  value_type = excluded.value_type,
  value = excluded.value,
  min_value = excluded.min_value,
  max_value = excluded.max_value,
  scope = excluded.scope,
  description = excluded.description;

-- The trigger from 0024 bumps this on every write; the explicit bump makes the
-- reload intent obvious and survives a database without the trigger.
update platform.config_version set version = version + 1;
