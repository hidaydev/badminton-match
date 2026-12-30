# Changelog

All notable changes to Majadu are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning 2.0](https://semver.org/spec/v2.0.0.html). Entries are
generated from Conventional Commits by `./task release`.

## [2.9.1] - 2026-12-30

### Fixed
- fix(web): draw team group matches on the saved team ids (ee69132; apps/web/src/legacy/pages/TeamTournamentPage.tsx, apps/web/src/legacy/utils/__tests__/teamTournament.test.ts, apps/web/src/legacy/utils/teamTournament.ts)

## [2.9.0] - 2026-12-30

### Added
- feat(db): read the rank-streak cut and floor from config (a6d868f; db/migrations/0068_rank_streak_config.sql, db/seeds/achievement_definitions.sql, db/seeds/platform_config.sql (+3 more))
- feat(db): index team roster rows by community and player (3745354; db/migrations/0067_team_players_player_index.sql)
- feat(db): read the directory and memberships in one definer call (a1bb698; apps/api/src/app.nim, apps/api/tests/integration/policy_coverage_test.nim, db/migrations/0066_community_reads_definers.sql (+1 more))
- feat(db): read badge ladders from achievement.definitions (ebbbb1b; db/migrations/0065_achievement_ladders.sql, db/seeds/achievement_definitions.sql, modules/achievement/domain/achievement.nim (+3 more))
- feat(api): enable HTTP header and idle deadlines from the environment (94c6665; apps/api/src/main.nim, apps/api/src/server.nim)

### Changed
- Upgrade: OIDC_AUTHORIZE_URL, OIDC_TOKEN_URL, OIDC_JWKS_URL and OIDC_ISSUER must be set in the environment. The Google defaults are gone, and the API refuses to start without them (see docs/ops/google-oauth.md).
- chore(coverage): refresh the Linux baseline and retire three debt entries (975d0be; coverage-baseline-linux.json, docs/handbook/coverage-debt.json)
- test(api): pin that public routes ignore membership for a signed-in caller (c6d7187; apps/api/tests/middleware_test.nim)
- test(api,share): cover the env deadline fallbacks and the retirement window refusal (37d658f; apps/api/tests/server_test.nim, modules/share/tests/store_gate_test.nim)
- refactor(db): report statement events to a test observer (0d13af5; apps/api/tests/integration/request_cost_http_test.nim, modules/rating/tests/integration/read_test.nim, modules/rating/tests/integration/stats_read_test.nim (+4 more))
- test(rating): cover the job scheduling arms (8a19908; modules/rating/tests/jobs_queue_test.nim)
- test(api): cover the refusal arms of the auth middleware (c6d970e; apps/api/tests/middleware_test.nim)
- test(parity): re-record the two v2 goldens for the confirmed generator keys (a5158ed; testdata/parity/v2/MANIFEST.sha256, testdata/parity/v2/community_config_admin.json, testdata/parity/v2/settings_member.json)
- test(e2e): wait for each screen's content before leaving it (e1bf101; e2e/redesign.spec.ts)
- docs: correct the parity command in CLAUDE.md (1ba06a2; CLAUDE.md)
- docs(ops): describe the release job set after the duplicate gates were removed (2598e30; docs/ops/release.md)
- docs(handbook): describe the CI job counts and shard plan (46fb0b5; docs/handbook/current-status.md, docs/handbook/deps-format.md)
- chore(hooks): check each pushed commit in pre-push, not HEAD (0f5e0dc; .githooks/pre-push)
- ci(nightly): read the Nim version from env.NIM_VERSION in e2e-repeat (b439524; .github/workflows/nightly.yml)
- ci(nightly): remove the parity job's flakereport step (fcb3792; .github/workflows/nightly.yml)
- ci(ci): say the preflight secret scan is skipped in that job (c15df8a; .github/workflows/ci.yml)
- ci(shards): refresh the shard cost table from the last two green main runs (9d543c1; .github/workflows/ci.yml, task.d/test-costs.tsv)
- ci(nightly): split the e2e repeat into the two ci.yml matrix entries (b9ca40b; .github/workflows/nightly.yml)
- ci(release): drop duplicate gate jobs, require a green ci.yml run (16c2251; .github/workflows/release.yml, tools/shelltests/tests/workflow_contract_test.nim)
- chore(deps): bump pnpm to 12.31.0 (fde83cc; CONTRIBUTING.md, README.md, package.json (+1 more))
- chore(deps): bump minimatch to 11.0.27 under eslint (4a7ab14; pnpm-lock.yaml)
- chore(deps): bump serialize-javascript to 7.1.6 (8f00064; pnpm-lock.yaml)
- chore(deps): bump semver to 6.3.2 and 7.8.6 (214c97d; pnpm-lock.yaml)
- chore(deps): bump terser to 5.51.4 (42c5203; pnpm-lock.yaml)
- chore(deps): bump playwright to 1.66.1 (2b5bd10; apps/web/package.json, deps.lock, e2e/README.md (+2 more))
- chore(deps): bump typescript-eslint to 8.77.0 (fbb3d0b; apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump @axe-core/playwright to 4.14.1 (164168c; package.json, pnpm-lock.yaml)
- chore(deps): bump jsdom to 31.3.0 (cb942d7; apps/scoreboard/package.json, apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump globals to 17.15.1 (821dfeb; apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump eslint to 10.17.0 (d43c3e8; apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump vite to 8.4.6 and @vitejs/plugin-react to 6.4.0 (bfd6dc6; apps/scoreboard/package.json, apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump zustand to 5.1.1 (017f094; apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump react-router-dom to 7.18.8 (0758e5e; apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump vitest and @vitest/coverage-v8 to 5.1.2 (7f2b0f6; apps/scoreboard/package.json, apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump @types/react to 19.3.4 (48d8528; apps/scoreboard/package.json, apps/web/package.json, packages/scoreboard-ui/package.json (+1 more))
- chore(deps): bump @types/node to 26.6.12 (39d3ade; apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump @testing-library/user-event to 14.6.15 (e83434c; apps/scoreboard/package.json, pnpm-lock.yaml)
- chore(deps): bump @tanstack/react-query to 5.108.10 (4611fea; apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump osv-scanner to 2.8.1 (5e14010; .github/workflows/ci.yml, .github/workflows/nightly.yml, deps.lock)
- chore(deps): pin Nim 2.4.4 in deps.lock and CI workflows (7e3ac22; .github/workflows/ci.yml, .github/workflows/nightly.yml, .github/workflows/release.yml (+1 more))
- docs: state once that TECH-SPEC lives outside the repository (2b21ca1; docs/decisions.md)
- chore(ci): count exported Nim names in the dead-code gate (1a5c78b; modules/player/domain/player.nim, task.d/deadcode.sh, tools/archcheck/allowlist_deadcode.txt)
- chore(tools): name the CI run, not a Coverage run, in release output (fdbd3cb; tools/release/main.nim, tools/release/tests/repo_test.nim)
- docs(claude): make the command comments match the task targets (fb7c01d; CLAUDE.md)
- docs(ops): add the blank line before section 7 of operations (F-162) (0710865; docs/ops/operations.md)
- docs(handbook): add the blank line before section 3 of features-and-routes (F-162) (650ef4f; docs/handbook/features-and-routes.md)
- docs(rehearsal): state the removed-tag step without the tracker ID (F-160) (fd81e3d; tools/rehearsal/README.md)
- docs(ops): state the release checks instead of citing tracker IDs (F-160) (71808bc; docs/ops/release.md)
- docs: explain the tracker ID prefixes in docs/README.md (F-160) (563c16f; docs/README.md)
- docs: label pointers to files outside the repository (F-159) (fb05cde; docs/decisions.md, docs/handbook/current-status.md, docs/ops/operations.md (+1 more))
- docs(test): name the repository owner as the test-plan owner and re-check the gaps (F-158) (f6f3c4c; docs/test-plan.md)
- docs: delete docs/qa/README.md, a policy for a tree that is not here (F-157) (c31640c; docs/README.md, docs/qa/README.md)
- docs: delete the handbook index, docs/README.md is the only index (F-156) (f166280; docs/handbook/README.md)
- docs: make docs/README.md the one index and repoint links (F-156) (964fe28; CONTRIBUTING.md, README.md, docs/README.md)
- docs(ops): drop the RC credential purge note from operations (F-155) (71aaee1; docs/ops/operations.md)
- docs(ops): drop the purged RC instance from the supplier table (F-155) (1f83ea5; docs/ops/suppliers.md)
- docs(tools): state the dev-v1 seeding path in the fixtures README (F-155) (9cd5594; tools/fixtures/README.md)
- docs(tools): drop the ETL status table from the import README (F-155) (03a90bf; tools/import/README.md)
- docs(task): drop the 2026-11-03 timing snapshot from the task README (F-155) (de1c2ff; task.d/README.md)
- docs(api): reduce the v1 section of the API README to a pointer (F-155) (f8e5fd9; apps/api/README.md)
- docs(web): keep the Vercel ignore rule and drop the RC note (F-155) (131e9e2; apps/scoreboard/README.md, apps/web/README.md)
- docs(ops): keep the OAuth status to current facts (F-155) (54d99c4; docs/ops/google-oauth.md)
- docs(ops): drop the closed accessibility defects from the status page (F-155) (63e08c1; docs/ops/accessibility.md)
- docs(handbook): cut the audit-closure migration list from data-model (F-155) (6711cf0; docs/handbook/data-model.md)
- docs(handbook): reduce architecture section 12 to v1 facts (F-155) (71d5674; docs/handbook/architecture.md)
- docs(ops): cut finished release narrative from release.md (F-155) (816ae0b; docs/ops/release.md)
- docs(ops): drop the history-rewrite narrative from pre-push (F-155) (ea2b8b9; docs/ops/pre-push.md)
- docs(handbook): state the React version the lock resolves (F-154) (098b7ac; docs/handbook/current-status.md)
- docs(handbook): name the scoreboard code shared with apps/web (F-153) (a7d7fda; docs/handbook/current-status.md)
- docs(ops): fix runbook steps that no longer match the code or the host (f2aa50d; docs/ops/google-oauth.md, docs/ops/operations.md, e2e/README.md (+1 more))
- docs: state the code value where the documents disagree (07cfd83; README.md, apps/web/README.md, docs/handbook/current-status.md (+4 more))
- refactor(platform): drop janitor imports that only purgeWithConfig used (6e2a066; modules/platform/janitor.nim)
- docs: point moved and dead file paths at their current location (a3dbbe5; docs/handbook/architecture.md, docs/handbook/features-and-routes.md, docs/ops/accessibility.md (+1 more))
- docs(handbook): cut the work plan from scoring-presets.md (7e45080; docs/handbook/scoring-presets.md)
- docs(ops): keep rehearsal numbers in one place, drop finished cutover narrative (a08c44e; docs/decisions.md, docs/handbook/current-status.md, docs/ops/cutover.md (+1 more))
- docs: delete the RLS options paper; point readers at migration 0061 (86a5a55; docs/README.md, docs/db/rls-tenancy-options.md, docs/decisions.md (+1 more))
- docs: fold roadmap.md into current-status section 8 and delete it (aebf34d; docs/README.md, docs/handbook/README.md, docs/handbook/current-status.md (+1 more))
- docs: keep one gate table and one CI job list in current-status (7a1a652; CONTRIBUTING.md, README.md, docs/handbook/architecture.md (+2 more))
- docs(ops): drop the release log table and the pinned production version (f404ea7; docs/handbook/roadmap.md, docs/ops/cutover.md, docs/ops/release.md)
- docs(ops): state that the rehearsal gate expired on 2026-12-10 (aa8979c; docs/handbook/current-status.md, docs/ops/cutover.md)
- docs(handbook): name the gate beside each per-file coverage floor (b50d5dd; docs/handbook/current-status.md, docs/test-plan.md)
- docs(web): fix comment paths and counts that no longer exist (82b650c; .github/workflows/retention.yml, .gitleaks.toml, apps/web/src/components/Button.tsx (+7 more))
- docs: point stale migration and config key counts at current-status (dcd1774; CLAUDE.md, README.md, apps/api/README.md (+3 more))
- refactor(web): name the App.tsx screen aliases after their routes (2b793a0; apps/web/src/App.tsx)
- docs(ops): state that account.audit has an append-only trigger (32eef77; docs/ops/audit.md)
- refactor(web): import legacy hooks from the shared hooks directory (3730fbb; apps/web/src/legacy/components/SummaryModal.tsx, apps/web/src/legacy/components/UpdateBanner.tsx, apps/web/src/legacy/components/summary/ActionsMenu.tsx (+6 more))
- chore(deps): drop the removed axe entry from deps.lock (3181b39; deps.lock)
- refactor(platform): move acceptsConnections into the test that uses it (c74867a; shared/platform-lib/tests/shared_edges_test.nim, shared/platform-lib/waiters.nim)
- docs(ops): keep the release procedure in release.md only (87cb79d; AGENTS.md, CLAUDE.md, README.md (+1 more))
- chore(web): delete 205 translation keys no screen references (3fc4197; apps/web/src/i18n/en.ts, apps/web/src/i18n/i18n.test.tsx)
- refactor(web): drop the unused MEDAL_TONES export (9815845; apps/web/src/legacy/config/achievements.ts)
- chore(api): drop the rc unit from the pool size comment (1115411; apps/api/src/main.nim)
- docs(ops): drop the Coverage gate from the release runbook and CLAUDE.md (aa17665; CLAUDE.md, docs/ops/release.md)
- refactor(web): drop dead exports and prefix-orphan dictionary keys (6158cd1; apps/web/src/community/api.ts, apps/web/src/i18n/en.ts, apps/web/src/legacy/components/summary/useSummaryEditModes.ts (+4 more))
- chore: rename the web package to majadu-web (6913305; apps/web/package.json, package.json, task.d/browser-check.sh (+2 more))
- refactor(api): move app.nim imports and WriteRefusal to their blocks (2666975; apps/api/src/app.nim)
- chore(deps): remove unused axe copy from apps/web (32ae878; apps/web/package.json, pnpm-lock.yaml)
- chore(api): drop stale archcheck lines and comments (b4c0fe4; apps/api/src/app.nim, apps/api/src/live.nim, tools/archcheck/allowlist_constants.txt)
- refactor(modules): delete six exported procs with no caller (88b3ac5; modules/platform/config/registry.nim, modules/platform/janitor.nim, modules/rating/infrastructure/ingest.nim (+3 more))
- chore(ci): correct the release preflight tag warning (83527ea; ops/scripts/release-preflight.sh)
- docs(design): name tokens.css where the disabled utilities live (5e5b80f; docs/design-system.md)
- chore(web): name tokens.css as the home of the disabled ladder (88ba794; apps/web/scripts/check-tailwind-arbitrary.mjs)
- docs: count 68 migrations and 45 config keys (06e6608; README.md, docs/handbook/current-status.md)
- docs(api): list the path shapes route access does not walk (db8ea5d; apps/api/src/route_access.nim)
- test(e2e): re-record darwin scoreboard baseline for font weight roles (2f49df4; e2e/__screenshots__/darwin/scoreboard-desktop.png, e2e/__screenshots__/darwin/scoreboard-iphone-17.png, e2e/__screenshots__/darwin/scoreboard-poco-f5.png)
- test(e2e): re-record darwin baseline for the contrast and text-size fixes (13fec1c; e2e/__screenshots__/darwin/export-desktop.png, e2e/__screenshots__/darwin/export-iphone-17.png, e2e/__screenshots__/darwin/export-poco-f5.png (+18 more))
- docs(design): add the weight roles and the off-scale rule (093fbd4; docs/design-system.md)
- style(scoreboard-ui): draw score numerals at the bold weight (4d5b4ea; packages/scoreboard-ui/src/scoreboard/ScoreboardSide.tsx)
- style(web): map rating figures to the weight scale (4af4639; apps/web/src/legacy/components/ratings/CareerStats.tsx, apps/web/src/legacy/pages/RatingPlayerPage.tsx)
- refactor(api): use the shared opaque token and hex codec (7c4c434; apps/api/src/app.nim, apps/api/tests/integration/security/oidc_replay_test.nim)
- refactor(web): group the SummaryModal edit handlers into one editor prop (b8af0dd; apps/web/src/legacy/components/SummaryModal.tsx, apps/web/src/legacy/components/__tests__/SummaryModal.a11y.test.tsx, apps/web/src/legacy/components/summary/useSummaryEditModes.ts (+2 more))
- refactor(web): run the realtime socket effect through useAsyncEffect (d10d3ce; apps/web/src/legacy/queries/sessions.ts)
- docs(design): keep last-reviewed date until a full read (a0b01f3; docs/design-system.md)
- refactor(web): type the session mutation variables instead of casting (ee8e053; apps/web/src/legacy/queries/endpoints.ts, apps/web/src/legacy/queries/sessions.ts, apps/web/src/legacy/queries/useOptimisticMutation.ts)
- refactor(web): move the team match export out of teamTournament (0c62efb; apps/web/src/legacy/components/tournament/TeamGroupSchedule.tsx, apps/web/src/legacy/pages/TeamTournamentPage.tsx, apps/web/src/legacy/utils/__tests__/teamTournament.test.ts (+2 more))
- refactor(web): drop the medal glow data and its unused custom property (8d9a0db; apps/web/src/legacy/components/UpdateBanner.tsx, apps/web/src/legacy/components/ratings/AchievementBadge.tsx, apps/web/src/legacy/config/achievements.ts)
- docs(design): describe the spacing scale the code uses (d8fe8c0; docs/design-system.md)
- refactor(scoreboard-ui): share fullscreen helpers and storage keys (45b3384; apps/scoreboard/src/pages/ScoreboardPage.tsx, apps/web/src/legacy/pages/ScoreboardPage.tsx, packages/scoreboard-ui/src/index.ts (+2 more))
- refactor(web): drop the unused bulk placeholder key (22062f2; apps/web/src/i18n/en.ts)
- docs(design): align recipes with the card, button and elevation code (33f1ee6; docs/design-system.md)
- docs(design): record the optional-list rule for the community directory (1f8c944; apps/web/src/community/DirectoryList.tsx, docs/design-system.md)
- docs(design): document the font stacks the code draws, add Anton (5717787; docs/design-system.md)
- refactor(scoreboard): take the score ceiling from scoreboard-ui (b627b38; apps/scoreboard/src/pages/ScoreboardPage.tsx)
- docs(web): say what fills the empty career and match lists (8fd80ec; apps/web/src/i18n/en.ts, apps/web/src/legacy/pages/RatingPlayerPage.tsx)
- docs(web): name the query policy overrides in the App comment (70e4c3b; apps/web/src/App.tsx)
- docs(web): state the real precache cap and vendor chunk size in vite config (b384747; apps/web/vite.config.ts)
- chore(ops): translate the remaining Indonesian comments (d718ecf; ops/scripts/contract-check.sh)
- refactor(web): drop the unused indigo token block (a15eaf5; apps/web/src/index.css)
- refactor(web): use the field recipe on the bulk paste textarea (53980ba; apps/web/src/components/Field.tsx, apps/web/src/legacy/pages/PlayersPage.tsx)
- refactor(web): share the page title class through PAGE_TITLE (4f8a644; apps/web/src/components/PageHeader.tsx, apps/web/src/legacy/pages/PlayersPage.tsx, apps/web/src/legacy/pages/RankingsPage.tsx (+5 more))
- chore(ops): translate the Indonesian .gitignore comment and three contract-check messages (92674d0; .gitignore, ops/scripts/contract-check.sh)
- refactor(web): use the shared async effect and skip the hop in legacy hooks (26bd961; apps/web/src/legacy/components/AccountSessions.tsx, apps/web/src/legacy/hooks/useEscapeKey.ts, apps/web/src/legacy/hooks/useFocusTrap.ts (+1 more))
- chore(tools): parse auditretention DSN with the shared cli helpers (4d512ca; tools/auditretention/main.nim)
- refactor(web): narrow the lint suppressions to the lines they cover (0dc61a9; apps/web/src/legacy/context/AmbiguousNamesContext.tsx, apps/web/src/legacy/pages/ScoreboardPage.tsx, apps/web/src/legacy/router.tsx)
- test(web): drop the real-time sleep and the duplicate not-found test (c52033e; apps/web/src/auth/AuthProvider.test.tsx, apps/web/src/pages/__tests__/notFoundScreen.test.tsx)
- refactor(web): wrap route screens in one Screen helper (0981052; apps/web/src/App.tsx)
- refactor(web): keep the tournament overlay paths in one module (5a6696d; apps/web/src/legacy/components/tournament/BracketTab.tsx, apps/web/src/legacy/components/tournament/GroupMatches.tsx, apps/web/src/legacy/pages/TeamTournamentPage.tsx (+1 more))
- refactor(web): use PLAYERS_PER_GAME where the literal 4 meant a game (1f67a2a; apps/web/src/legacy/components/generate/ScheduleComponents.tsx, apps/web/src/legacy/components/summary/PlayerStatsPanel.tsx, apps/web/src/legacy/generator/index.ts (+2 more))
- refactor(web): type the swap vars and check realtime frame shape (031768c; apps/web/src/legacy/queries/sessions.ts)
- refactor(web): take the score ceiling from scoreboard-ui (39c226c; apps/web/src/legacy/components/summary/ScheduleGrid.tsx, apps/web/src/legacy/pages/ScoreboardPage.tsx, apps/web/src/legacy/utils/scoreValidation.ts (+3 more))
- docs(web): translate Indonesian code comments to English (3236b84; apps/web/src/index.css, apps/web/src/legacy/components/ErrorBoundary.tsx, apps/web/src/legacy/components/summary/useScoreDraft.ts (+25 more))
- chore(scoreboard): route page and update prompt copy through labels (3db047e; apps/scoreboard/src/components/UpdatePrompt.tsx, apps/scoreboard/src/pages/ScoreboardPage.tsx, apps/scoreboard/src/scoreboardLabels.ts)
- chore(scoreboard): move install sheet and fullscreen copy into labels (f5da407; apps/scoreboard/src/components/InstallModal.tsx, apps/scoreboard/src/pages/ScoreboardPage.tsx, apps/scoreboard/src/scoreboardLabels.ts)
- docs(handbook): describe the store error contracts (5f02219; docs/handbook/architecture.md)
- docs(design): match colour table to tokens.css (349bb3c; docs/design-system.md)
- refactor(db): call the tenant definer functions without a probe (4cae614; apps/api/src/community_context.nim, modules/community/infrastructure/invite.nim, modules/share/store.nim (+1 more))
- docs(oidc-stub): forbid the test stub as a production OIDC endpoint (a1b5f01; tools/oidc-stub/README.md)
- test(web): advance the copy and rebuild timer tests asynchronously (c051e9c; apps/web/src/legacy/components/ShareButton.test.tsx, apps/web/src/legacy/pages/__tests__/AdminPages.test.tsx)
- docs(db): say what close leaves open (fff24b0; shared/platform-lib/db/db.nim)
- docs(rating): correct the unsourced-event comments in ingest (7538c25; modules/rating/infrastructure/ingest.nim)
- docs(ops): document MAJADU_COOKIE_SECURE in the prod env example (4eafdda; ops/env/prod.env.example)
- test(api): name the test origin for every harness server (5801c64; apps/api/tests/http_support.nim)
- refactor(achievement): bind the catalog keys as one array parameter (926b9a6; modules/achievement/infrastructure/backfill.nim)
- chore(api): name the local browser origin in CORS_ALLOWED_ORIGINS (67e726c; apps/api/tests/http_support.nim, task.d/dev.sh, task.d/e2e.sh (+2 more))
- test: exit 77 when an integration suite skips without a database (67194d0; apps/api/tests/integration/internal_envelope_http_test.nim, apps/api/tests/integration/session_lock_atomic_http_test.nim, modules/rating/tests/integration/recap_read_test.nim (+2 more))
- refactor(scoreboard): remove the unused parseMatchSnapshot (ce3b762; apps/scoreboard/src/utils/matchExport.test.ts, apps/scoreboard/src/utils/matchExport.ts)
- docs: describe the transport 413 as carrying the security headers (fd57e43; docs/handbook/architecture.md)
- test(e2e): expect the security headers on the transport 413 (64342bf; e2e/api.spec.ts)
- test(api): expect the security headers on the transport 413 (2933484; apps/api/tests/integration/body_limit_http_test.nim)
- build(api): pin qummy 0.15.1 by commit (50e2d03; deps.lock, majadu.nimble)
- test: drop the imports the qummy migration left unused (d34b806; apps/api/tests/integration/security/csrf_redirect_test.nim, shared/platform-lib/tests/fake_request.nim)
- docs(api): correct the bare 413 comment, qummy closes after answering (5554bee; apps/api/src/security_headers.nim)
- test(api): read the schedule suite's 304 probe without waiting for a body (468a830; apps/api/tests/integration/session_schedule_http_test.nim)
- docs(claude): record the approved exception for env-read deadline defaults (73c4b98; CLAUDE.md)
- docs(ops): document the MAJADU_HTTP_* deadlines in the env example (b63e889; ops/env/prod.env.example)
- docs(api): record the bare 413 past the transport ceiling as accepted (724e383; apps/api/src/security_headers.nim, e2e/api.spec.ts)
- test(api): read a 304 probe's headers without waiting for a body (11af78f; apps/api/tests/http_support.nim, apps/api/tests/integration/read_smoke_http_test.nim)
- test(api): wait for the serve thread before startServer returns (b255257; apps/api/tests/http_support.nim, apps/api/tests/integration/body_limit_http_test.nim, apps/api/tests/integration/internal_envelope_http_test.nim (+1 more))
- chore(git): ignore local .claude worktrees (90c022d; .gitignore)
- build(api): drop mummy and zippy (4bf7b5a; deps.lock, majadu.nimble)
- test(e2e): describe qummy's bare 413 past the transport ceiling (d0cc1db; e2e/api.spec.ts)
- docs: point READMEs and handbook at qummy (9de9411; README.md, apps/api/README.md, docs/handbook/architecture.md (+2 more))
- refactor(tools): point oidc-stub, mock-api and archcheck at qummy (1e79f0f; tools/archcheck/rules.nim, tools/archcheck/tests/archcheck_test.nim, tools/mock-api/main.nim (+2 more))
- refactor(api): serve with qummy instead of mummy (d7539e3; apps/api/src/app.nim, apps/api/src/config.nim, apps/api/src/live.nim (+16 more))
- build(api): move Nim base image to 2.4.2 for qummy (6cec6fd; apps/api/Dockerfile, deps.lock)
- build(api): pin qummy 0.15.0 and qippy alongside mummy (224d27a; deps.lock, majadu.nimble)
- chore(git): ignore docs/internal routine-audit notes (b47d6d2; .gitignore)

### Fixed
- fix(api): harden the authorization gate (26161a5; apps/api/src/auth_middleware.nim, apps/api/tests/middleware_test.nim)
- fix(account): require the OIDC provider urls from the environment (e0afb20; apps/api/tests/boot_contract_test.nim, apps/api/tests/integration/boot_coverage_test.nim, docs/ops/google-oauth.md (+3 more))
- fix(scoreboard): emit the disabled-dim ladder in the scoreboard build (6e0bc19; apps/web/src/index.css, packages/design-tokens/tokens.css)
- fix(achievement): read the badge catalogue in an allowlisted routine (d4eb439; modules/achievement/infrastructure/backfill.nim, tools/archcheck/allowlist_community.txt)
- perf(session): write a schedule's games in one statement (10dc33c; modules/session/schedule.nim)
- perf(achievement): read only the ranks the rank streak can count (9ce3165; modules/achievement/infrastructure/backfill.nim, modules/achievement/tests/integration/backfill_test.nim)
- perf(rating): build the career partner and opponent tallies in one read (2d7ed6c; modules/rating/read.nim)
- fix(web): keep the session step bar readable at 360px (fc18fe2; apps/web/scripts/check-touch-targets.mjs, e2e/reflow.spec.ts, e2e/touch.spec.ts)
- perf(rating): bound the board's exclusion reads to the window (d07002b; modules/rating/projection.nim, modules/rating/tests/integration/read_test.nim)
- fix(rating): the member ranking row honours the board's name cut (3007ac0; apps/api/src/app.nim, modules/rating/read.nim, modules/rating/tests/integration/read_test.nim)
- perf(api): ETag the public share payload by session version (f3dff74; apps/api/src/app.nim, apps/api/tests/integration/read_smoke_http_test.nim, apps/web/src/pages/SharedSessionPage.tsx (+5 more))
- perf(api): check the session version before the full detail read (a6c99ad; apps/api/src/app.nim, apps/api/tests/integration/read_smoke_http_test.nim)
- fix(web): confirm the admin rating actions inline, not with window.confirm (7c175bc; apps/web/src/i18n/en.ts, apps/web/src/legacy/pages/__tests__/AdminPages.test.tsx, apps/web/src/legacy/pages/admin/AdminRatingsPage.tsx)
- fix(web): route the set rules and pinned-match conflicts through t() (7726cb7; apps/web/src/i18n/en.ts, apps/web/src/legacy/components/constraints/useValidation.ts, apps/web/src/legacy/utils/scoring.ts)
- perf(scoreboard): leave manifest-only icons out of the precache (924eb46; apps/scoreboard/vite.config.ts)
- fix(web): keep the chip weight constant so neighbours do not shift (a2c5c16; apps/web/src/components/Chip.tsx)
- fix(web): show the translated generate error and log its cause (60663b0; apps/web/src/legacy/pages/GeneratePage.tsx)
- perf(web): keep the dev preview screens out of production builds (4d084d6; apps/web/src/App.tsx)
- perf(web): leave the 512 manifest icon out of the precache (8f58242; apps/web/vite.config.ts)
- fix(web): paint the generate spinner before the first schedule run (b6fbf6a; apps/web/src/legacy/pages/GeneratePage.tsx)
- fix(web): announce skipped players and back-to-back runs to screen readers (1a6881f; apps/web/src/legacy/components/summary/PlayerChipRenderer.tsx)
- fix(web): keep busy buttons at full strength while they save (7be305f; apps/web/src/components/Button.test.tsx, apps/web/src/components/Button.tsx)
- perf(scoreboard-ui): mark the package side-effect free except the install hook (dfa7492; packages/scoreboard-ui/package.json)
- fix(web): keep error labels above 4.5:1 on their hover and selected tints (642c39d; apps/web/src/components/Button.tsx, apps/web/src/legacy/components/SessionLayout.tsx, apps/web/src/legacy/components/SummaryModal.tsx (+2 more))
- fix(web): let session step labels wrap instead of truncating (df47dc8; apps/web/src/legacy/components/SessionLayout.tsx)
- fix(web): set the count and absent tags at the 11px text floor (1aacf45; apps/web/src/legacy/components/generate/ScheduleComponents.tsx, apps/web/src/legacy/components/summary/PlayerChipRenderer.tsx, apps/web/src/legacy/components/summary/PlayerStatsPanel.tsx)
- fix(web): route the legacy score, swap and save copy through t() (23c1a5b; apps/web/src/i18n/en.ts, apps/web/src/i18n/hardcoded.test.ts, apps/web/src/legacy/components/ShareButton.tsx (+8 more))
- fix(web): runtime-cache the root export backgrounds (9022bd6; apps/web/vite.config.ts)
- perf(web): lazy-load the route-only screens in App (19f2320; apps/web/src/App.tsx)
- fix(web): announce loading skeletons and the score sheet loading state (07f890a; apps/web/src/legacy/components/tournament/ScoreModal.tsx, apps/web/src/legacy/pages/RankingsPage.tsx, apps/web/src/legacy/pages/RatingPlayerPage.tsx (+3 more))
- fix(web): give text fields a 3:1 border (8a258bb; apps/web/src/components/Field.tsx)
- perf(web): load tournament export artwork on first export (0598f0a; apps/web/src/legacy/components/tournament/GroupMatches.tsx, apps/web/src/legacy/components/tournament/TeamGroupSchedule.tsx, apps/web/src/legacy/pages/TeamTournamentPage.tsx)
- fix(account): allow plain http only to a literal loopback provider (41ebd8e; apps/api/tests/boot_contract_test.nim, modules/account/infrastructure/oidc.nim)
- fix(web): correct the precache cap and the visibility note in comments (d1ef63f; apps/web/src/pages/SharedSessionPage.tsx, apps/web/vite.config.ts)
- fix(web): cancel the share copy window on unmount (781df4a; apps/web/src/legacy/components/ShareButton.test.tsx, apps/web/src/legacy/components/ShareButton.tsx)
- fix(web): keep the scoreboard and lazy routes working when storage is blocked (da767e4; apps/web/src/legacy/pages/ScoreboardPage.tsx, apps/web/src/legacy/pages/__tests__/ScoreboardPage.test.tsx, apps/web/src/legacy/utils/__tests__/safeLazy.test.tsx (+1 more))
- fix(session): name a duplicate player only for games_distinct_sides (9220e95; modules/session/swap.nim, modules/session/tests/integration/swap_test.nim)
- fix(rating): skip the event for a finalized tournament with no games (7ec1fac; modules/rating/infrastructure/tournament.nim, modules/rating/tests/integration/tournament_ingest_test.nim)
- fix(web): guard async actions against a second run while one is pending (29643e9; apps/web/src/hooks/useAsyncAction.test.ts, apps/web/src/hooks/useAsyncAction.ts)
- fix(web): start the community config read with the legacy shell (c8aedbd; apps/web/src/App.tsx)
- fix(web): stop the request retry loop once the caller aborts (d970764; apps/web/src/api/request.test.ts, apps/web/src/api/request.ts)
- fix(api): match the session cookie by its whole name (9660f42; apps/api/src/security_headers.nim, apps/api/tests/security_headers_test.nim)
- fix(api): clear the auth cookies with the Secure flag they were set with (585b0c9; apps/api/src/app.nim, apps/api/tests/boot_contract_test.nim)
- fix(web): drop the unused last-session key and clear it at sign-out (c87a9cc; apps/web/src/App.test.tsx, apps/web/src/auth/AuthProvider.tsx, apps/web/src/i18n/en.ts (+3 more))
- fix(ops): drop AutoUpdate=local from the API unit (14d78e3; ops/systemd/majadu-api.container, tools/shelltests/tests/deploy_guards_test.nim)
- fix(api): answer a missing id token claim with 401, not 500 (4037a0a; apps/api/src/app.nim, apps/api/tests/integration/problem_codes_http_test.nim)
- fix(web): flush the unmount publish on the version the in-flight write produced (a6f6d0e; apps/web/src/legacy/hooks/useDebouncedPublish.test.tsx, apps/web/src/legacy/hooks/useDebouncedPublish.ts)
- fix(achievement): take the community lock before the backfill reads (b363858; modules/achievement/infrastructure/backfill.nim, modules/achievement/tests/integration/backfill_test.nim)
- fix(web): contain a render error to the v2 screen that threw (b7daa22; apps/web/src/App.tsx, apps/web/src/pages/__tests__/shellErrors.test.tsx)
- fix(share): revoke the live link inside the rotating write (e59a1d0; apps/api/src/app.nim, apps/api/tests/integration/ws_ticket_http_test.nim, modules/share/store.nim)
- fix(web): stop realtime reconnects on a permanent ticket refusal (27a92ee; apps/web/src/legacy/queries/sessionRealtime.test.tsx, apps/web/src/legacy/queries/sessions.ts)
- fix(api): close a user's sockets before the ticket revoke (3cc62f7; apps/api/src/live.nim, apps/api/tests/integration/ws_ticket_http_test.nim)
- fix(web): keep the account menu open when sign-out fails (bd22f8f; apps/web/src/App.test.tsx, apps/web/src/legacy/components/HomeLayout.tsx)
- fix(web): mark the session wizard roster stale when a player is added (38d687f; apps/web/src/pages/PlayersPage.tsx, apps/web/src/pages/__tests__/players.test.tsx)
- fix(api): read the sign-off inside the lock write (4897648; apps/api/src/app.nim, apps/api/tests/integration/session_lock_atomic_http_test.nim)
- fix(build): keep local .env files out of the image context (7770f70; .dockerignore, apps/api/.dockerignore)
- fix(ci): install cached runtime packages through apt only (6b61edd; task.d/runtime-deps.sh, tools/shelltests/tests/runtime_deps_test.nim)
- fix(ops): stop retrying a digest signed by another key (978cd5d; ops/scripts/deploy-vps.sh, tools/shelltests/tests/deploy_guards_test.nim)
- fix(web): mark rankings and player stats stale on session lock (ee2ef19; apps/web/src/legacy/queries/sessionOcc.test.tsx, apps/web/src/legacy/queries/sessions.ts)
- fix(rating): cap the board anchor on the community's day (614d834; modules/rating/read.nim, modules/rating/tests/integration/read_test.nim)
- fix(web): check for a new worker on a timer while the tab stays visible (6f399c4; apps/web/src/pwa/updateCheck.test.ts, apps/web/src/pwa/updateCheck.ts)
- fix(web): check the shape of a shared link before rendering it (c1a6fbf; apps/web/src/legacy/utils/__tests__/shareUrl.test.ts, apps/web/src/legacy/utils/shareUrl.ts)
- fix(account): refuse plain http provider urls under an https redirect (4f6feca; apps/api/tests/boot_contract_test.nim, modules/account/infrastructure/oidc.nim)
- fix(web): give each copy and rebuild message its own timer (d77cab4; apps/web/src/legacy/components/ShareButton.test.tsx, apps/web/src/legacy/components/ShareButton.tsx, apps/web/src/legacy/pages/__tests__/AdminPages.test.tsx (+1 more))
- fix(ci): explain the commit gap in the secrets-history scan (4985369; task.d/secrets-history.sh, tools/shelltests/tests/secrets_history_test.nim)
- fix(api): allow no browser origin from config, not localhost (a8752fd; README.md, apps/api/tests/integration/security/csrf_redirect_test.nim, apps/web/README.md (+4 more))
- fix(ops): refuse webhook install and check while the placeholder secret is set (aa057fb; ops/scripts/install-webhook.sh, tools/shelltests/tests/ops_scripts_test.nim)
- fix(ops): keep invite paths out of the access log (e08006c; ops/caddy/log-share.caddy, tools/shelltests/tests/deploy_guards_test.nim)
- fix(platform): redact invite tokens in logged paths (71d5572; shared/platform-lib/logger.nim, shared/platform-lib/tests/platform_lib_test.nim)
- fix(web): refresh the cached community config after a settings save (2fc1de7; apps/web/src/pages/SettingsPage.tsx, apps/web/src/pages/__tests__/settings.test.tsx)
- fix(web): load the legacy setup page through the shared config hook (5e0fe84; apps/web/src/legacy/pages/SetupPage.tsx, apps/web/src/legacy/pages/__tests__/SetupPage.test.tsx, apps/web/src/pages/__tests__/sessionTimezone.test.tsx)
- fix(api): answer a missing nonce claim with 401, not 500 (fbb92d5; apps/api/src/app.nim, apps/api/tests/integration/problem_codes_http_test.nim)
- fix(web): take default dates from the loaded community zone (eb8a598; apps/web/src/community/useCommunityConfig.ts, apps/web/src/legacy/pages/NewTournamentWizard.tsx, apps/web/src/legacy/pages/SetupPage.tsx (+5 more))
- fix(scoreboard): handle a rejected install prompt (bba650a; apps/scoreboard/src/App.test.tsx, apps/scoreboard/src/App.tsx)
- fix(scoreboard): catch failed update checks while polling (f625247; apps/scoreboard/src/hooks/useAppUpdate.test.tsx, apps/scoreboard/src/hooks/useAppUpdate.ts)
- fix(account): refuse an anonymise whose membership delete misses rows (c47fd05; modules/account/infrastructure/lifecycle_store.nim, modules/account/tests/integration/lifecycle_test.nim)
- fix(scoreboard): show a dismissed update again on the next poll (1d5e75e; apps/scoreboard/src/hooks/useAppUpdate.test.tsx, apps/scoreboard/src/hooks/useAppUpdate.ts)
- fix(ci): verify release tags against main's allowed_signers (2c9f27b; .github/workflows/release.yml, tools/shelltests/tests/workflow_contract_test.nim)
- fix(community): remove the unchecked role and remove procs (8397153; modules/community/infrastructure/membership.nim, modules/community/tests/integration/access_test.nim)
- fix(api): send the security headers on qummy's transport rejections (9a120d5; apps/api/src/main.nim, apps/api/src/security_headers.nim)

## [2.8.3] - 2026-12-27

### Fixed
- fix(web): show player tier as text again, not the hex medal (93b854b; apps/web/src/components/TierBadge.test.tsx, apps/web/src/components/TierBadge.tsx, apps/web/src/components/TierMedal.test.tsx (+5 more))

## [2.8.2] - 2026-12-27

### Fixed
- fix(web): drop the medal next box, the thin evidence badge and dead strings (11893f3; apps/web/src/i18n/en.ts, apps/web/src/legacy/components/ratings/AchievementDetailModal.test.tsx, apps/web/src/legacy/components/ratings/AchievementDetailModal.tsx (+1 more))
- fix(web): leave the parenthesised note out of player initials (8d64157; apps/web/src/utils/initials.test.ts, apps/web/src/utils/initials.ts)
- fix(web): keep the rankings page when returning from a player (61c62bf; apps/web/src/legacy/pages/RankingsPage.tsx, apps/web/src/legacy/pages/__tests__/RankingsPage.test.tsx)
- fix(web): keep focus on the players search while the query is written (d6bf37a; apps/web/src/components/RouteChange.test.tsx, apps/web/src/components/RouteChange.tsx, apps/web/src/pages/__tests__/players.test.tsx)
- fix(web): restore the v2.8.0 points breakdown and the 2.7.1 milestone medals (3d207e0; apps/web/src/legacy/components/ratings/AchievementDetailModal.test.tsx, apps/web/src/legacy/components/ratings/AchievementDetailModal.tsx, apps/web/src/legacy/pages/RatingPlayerPage.tsx (+1 more))
- fix(web): restore player tier as text and the v2.8.0 label palette (095e921; apps/web/src/components/tierLadder.ts, apps/web/src/legacy/config/tiers.test.ts, apps/web/src/legacy/config/tiers.ts (+2 more))

## [2.8.1] - 2026-12-27

### Changed
- test(e2e): update linux visual baselines for the v4.1 layout pass (0bbbc69; e2e/__screenshots__/linux/community-desktop.png, e2e/__screenshots__/linux/community-iphone-17.png, e2e/__screenshots__/linux/community-poco-f5.png (+22 more))
- test(e2e): refresh darwin visual baselines for the v4.1 layout pass (7e6833e; e2e/__screenshots__/darwin/community-desktop.png, e2e/__screenshots__/darwin/community-iphone-17.png, e2e/__screenshots__/darwin/community-poco-f5.png (+23 more))

### Fixed
- fix(scoreboard): clear the game-point badge and name the game point (0c032c3; apps/scoreboard/src/components/scoreboard-layout.test.tsx)
- fix(scoreboard): clear the game-point badge and name the game point (4ccae5b; apps/scoreboard/src/components/scoreboard-side.test.tsx, apps/scoreboard/src/pages/ScoreboardPage.test.tsx, apps/scoreboard/src/scoreboardLabels.ts (+2 more))
- fix(web): polish v4.1 layouts across admin, player, sessions and tournaments (225217e; THIRD-PARTY-NOTICES.md, apps/web/index.html, apps/web/public/fonts/Anton-OFL.txt (+95 more))

## [2.8.0] - 2026-12-27

### Added
- feat(scoreboard): redesign kiosk UI with portrait split and high-contrast controls (d4912bb; apps/scoreboard/src/components/ErrorBoundary.tsx, apps/scoreboard/src/components/InstallModal.tsx, apps/scoreboard/src/components/UpdatePrompt.tsx (+13 more))
- feat(ui): redesign mobile-first Majadu v4.1 web interface (99b4c86; apps/web/index.html, apps/web/src/App.tsx, apps/web/src/community/DirectoryList.tsx (+122 more))

### Changed
- test(e2e): update linux visual baselines for v4.1 redesign (193ccc1; e2e/__screenshots__/linux/community-desktop.png, e2e/__screenshots__/linux/community-iphone-17.png, e2e/__screenshots__/linux/community-poco-f5.png (+38 more))
- test(e2e): update darwin visual baselines and add v4.1 redesign assertions (f0c675c; e2e/__screenshots__/darwin/community-desktop.png, e2e/__screenshots__/darwin/community-iphone-17.png, e2e/__screenshots__/darwin/community-poco-f5.png (+39 more))

## [2.7.1] - 2026-12-27

### Fixed
- fix(recap): count team tournaments and show the tournament count (b502b70; apps/web/src/i18n/en.ts, apps/web/src/legacy/components/ratings/PlayerRecapCard.tsx, apps/web/src/legacy/queries/endpoints.ts (+4 more))

## [2.7.0] - 2026-12-26

### Added
- feat(recap): personal year recap for claimed players (ca08eed; README.md, apps/api/src/app.nim, apps/web/src/i18n/en.ts (+17 more))

### Changed
- chore(ci): sync release and gate scripts from server repo (4477028; task.d/gate.sh)

## [2.6.1] - 2026-12-22

### Fixed
- fix(release): push the image from buildx instead of load then docker push (ab26aa1; .github/workflows/release.yml)

## [2.6.0] - 2026-12-22

### Added
- feat(generator): read carry scoring weights from community config (2736310; README.md, apps/web/src/legacy/config/generator.ts, apps/web/src/legacy/generator/carryRules.test.ts (+7 more))

### Changed
- chore(security): drop the picomatch exception, its advisory was withdrawn (8252dc3; docs/handbook/deps-format.md, osv-scanner.toml, tools/shelltests/tests/osv_exception_test.nim)
- ci: drop mutation and parity jobs from the release workflow (a9a4c9b; .github/workflows/release.yml)
- ci: contract-check C8 — a FROM must name a digest (#114) (948a67d; ops/scripts/contract-check.sh, pnpm-lock.yaml)

### Fixed
- fix(web): keep the poster photo in this tab and list sessions without a search (97d79cf; apps/web/src/auth/AuthProvider.test.tsx, apps/web/src/auth/AuthProvider.tsx, apps/web/src/i18n/en.ts (+4 more))
- fix(deploy): record root deployed rev and verify container revision (e9993e5; ops/scripts/deploy-vps.sh)

## [2.5.4] - 2026-11-28

### Fixed
- fix(web): start the generate schedule at its first game (e69ecb4; apps/web/src/legacy/components/generate/ScheduleComponents.test.tsx, apps/web/src/legacy/components/generate/ScheduleComponents.tsx)

## [2.5.3] - 2026-11-28

### Changed
- test(ops): fail a connection string passed into a username slot (aa698ee; docs/test-plan.md, tools/shelltests/tests/dsn_username_guard_test.nim)

### Fixed
- fix(web): put the schedule on its court hours and keep a sized control's width (#109) (9407890; apps/web/src/components/Field.test.tsx, apps/web/src/components/Field.tsx, apps/web/src/legacy/components/summary/ScheduleGrid.readonly.test.tsx (+9 more))
- fix(archcheck): read a char literal as data, not as a string opener (d7002df; tools/archcheck/rules.nim, tools/archcheck/tests/archcheck_test.nim)

## [2.5.2] - 2026-11-28

### Changed
- test(e2e): record the linux session baseline for the court-label column (243c8da; e2e/__screenshots__/linux/session-desktop.png, e2e/__screenshots__/linux/session-iphone-17.png, e2e/__screenshots__/linux/session-poco-f5.png)

### Fixed
- fix(web): press the pair names against the court label, not 40px away (a40d444; apps/web/src/legacy/components/summary/ScheduleGrid.readonly.test.tsx, apps/web/src/legacy/components/summary/ScheduleGrid.tsx, e2e/__screenshots__/darwin/session-desktop.png (+2 more))

## [2.5.1] - 2026-11-27

### Changed
- test(e2e): record the linux session baseline for the pair-level ellipsis (efcf60d; e2e/__screenshots__/linux/session-desktop.png, e2e/__screenshots__/linux/session-iphone-17.png, e2e/__screenshots__/linux/session-poco-f5.png)

### Fixed
- fix(web): cut an idle pair once, at the end, instead of clipping each name (d3b9054; apps/web/src/legacy/components/summary/PlayerChipRenderer.tsx, apps/web/src/legacy/components/summary/ScheduleGrid.readonly.test.tsx, apps/web/src/legacy/components/summary/ScheduleGrid.tsx (+3 more))
- fix(web): give the share link the session screen's own column (612ee04; apps/web/src/pages/SharedSessionPage.tsx)

## [2.5.0] - 2026-11-27

### Added
- feat(web): name the screen in the document title (8081061; apps/web/src/hooks/usePageTitle.test.tsx, apps/web/src/hooks/usePageTitle.ts, apps/web/src/legacy/components/HomeLayout.tsx (+6 more))

### Changed
- test(e2e): record the batch B visual baseline on linux (d606d77; e2e/__screenshots__/linux/community-desktop.png, e2e/__screenshots__/linux/community-iphone-17.png, e2e/__screenshots__/linux/community-poco-f5.png (+35 more))
- test(e2e): record the batch B visual baseline on darwin (3145da9; e2e/__screenshots__/darwin/community-desktop.png, e2e/__screenshots__/darwin/community-iphone-17.png, e2e/__screenshots__/darwin/community-poco-f5.png (+35 more))
- refactor(web): one text control recipe, and one height for it (edccfc2; apps/web/src/components/Field.tsx, apps/web/src/legacy/components/ResolvePlayersModal.tsx, apps/web/src/legacy/components/SummaryModal.tsx (+16 more))
- refactor(web): name the type floor instead of spelling it 186 times (de558b0; apps/web/src/components/StandingsTable.tsx, apps/web/src/legacy/components/AccountSessions.tsx, apps/web/src/legacy/components/AnnotatedPlayerName.tsx (+43 more))
- refactor(web): three gaps, one per level, across the page sections (7fe263d; apps/web/src/pages/InvitePage.tsx, apps/web/src/pages/LoginPage.tsx, apps/web/src/pages/PlayerDetailPage.tsx (+5 more))
- refactor(web): one row recipe, Card radius=xl padding=sm (382a37e; apps/web/src/components/Card.tsx, apps/web/src/legacy/components/admin/AdminMenuGrid.tsx, apps/web/src/legacy/pages/SessionListPage.tsx (+4 more))
- refactor(web): one chip, with a pill variant (b173d79; apps/web/src/components/Chip.tsx, apps/web/src/legacy/pages/RankingsPage.tsx, apps/web/src/legacy/pages/TournamentListPage.tsx)
- refactor(web): one tab strip, with an underline variant (46987de; apps/web/src/components/TabBar.test.tsx, apps/web/src/components/TabBar.tsx, apps/web/src/components/Tabs.tsx (+3 more))
- docs(design): batch B contract at 3.0.0, and stop the path gate reading commands as files (263ec3a; apps/web/scripts/check-doc-paths.mjs, docs/design-system.md)
- test(e2e): record the linux scoreboard baselines from the batch run (f7b1fbc; e2e/__screenshots__/linux/scoreboard-desktop.png, e2e/__screenshots__/linux/scoreboard-iphone-17.png, e2e/__screenshots__/linux/scoreboard-poco-f5.png (+1 more))
- test(e2e): assert touch targets against the built CSS instead of the spelling (055e7b7; apps/web/package.json, apps/web/scripts/check-touch-targets.mjs, apps/web/scripts/touch-gate-selftest.mjs (+4 more))

### Fixed
- fix(web): emit no-scrollbar, the class the design system already promised (c933f07; apps/web/src/index.css)
- fix(web): let the played-match team cells shrink, so a name cannot reach the score (02c442c; apps/web/src/legacy/components/summary/PlayerChipRenderer.tsx, apps/web/src/legacy/components/summary/ScheduleGrid.tsx)
- fix(a11y): give the scoreboard controls a 44px target, and empty the exemption file (71ecb4e; apps/scoreboard/src/components/UpdatePrompt.tsx, apps/scoreboard/src/index.css, apps/web/scripts/touch-target-exemptions.json (+1 more))
- fix(web): one page-title recipe, text-lg font-bold sm:text-xl (7ab7157; apps/web/src/App.tsx, apps/web/src/components/PageHeader.tsx, apps/web/src/legacy/components/SummaryModal.tsx (+17 more))
- fix(a11y): say the connection is the problem instead of spinning forever (ddc7746; apps/web/src/App.tsx, apps/web/src/auth/AuthContext.ts, apps/web/src/auth/AuthProvider.test.tsx (+3 more))
- fix(web): remember where the user left, not where the new page clamped them (4e48511; apps/web/src/components/RouteChange.test.tsx, apps/web/src/components/RouteChange.tsx)
- fix(a11y): give the directory the shell it renders outside of (4a4aab7; apps/web/src/community/DirectoryPage.test.tsx, apps/web/src/community/DirectoryPage.tsx)
- fix(a11y): the shared session is the page, not a modal dialog (e0ded48; apps/web/src/legacy/components/SummaryModal.tsx, apps/web/src/legacy/components/__tests__/SummaryModal.a11y.test.tsx, apps/web/src/legacy/pages/SharedSessionPage.tsx (+5 more))
- fix(web): keep the player when an old ratings link is followed (bb4b48d; apps/web/src/App.tsx, apps/web/src/legacy/pages/__tests__/ratingsRedirect.test.tsx, e2e/a11y.spec.ts)
- fix(web): ship hit44 as a real utility and scan scoreboard-ui classes (d8d1255; apps/scoreboard/src/index.css, apps/web/src/index.css, apps/web/src/legacy/components/hitTarget.ts (+8 more))

## [2.4.1] - 2026-11-26

### Changed
- docs(ops): order the v1 DSN preflight before and after the owner-run (388d1dd; docs/handbook/current-status.md, docs/ops/cutover.md)
- docs: record the live bm ACL and the bm2 default-ACL gap (f55f755; docs/handbook/current-status.md)
- docs: say which Postgres each environment runs in the remaining two files (50da00c; CLAUDE.md, apps/api/README.md)
- docs(release): record all fourteen releases, not the first three (e9a93b5; docs/ops/release.md)
- docs(cutover): state who the CONNECT asserts actually fire for (d863c41; docs/ops/cutover.md)
- docs: record the 2026-11-26 host run and correct the stale Postgres/version lines (721d1a1; README.md, docs/decisions.md, docs/handbook/architecture.md (+9 more))
- docs: drop the host soak (T-074) and record ADR-023 (774dd9a; docs/decisions.md, docs/handbook/current-status.md, docs/handbook/roadmap.md (+3 more))
- ci: run registry retention daily (0c9de11; .github/workflows/retention.yml)

### Fixed
- fix(ops): require a usable majadu_app login before closing bm (249a51c; docs/ops/cutover.md, ops/db/roles.sql)
- fix(ops): require majadu_app to log in before closing bm (6eed589; docs/ops/cutover.md, ops/db/roles.sql)
- fix(ops): keep v1 able to reach bm when the role is missing (28147cc; docs/ops/cutover.md, ops/db/roles.sql)
- fix(ops): make the archive asserts conditional and the rehearsal runnable (f9da92b; ops/db/roles.sql, ops/scripts/cutover.sh, tools/rehearsal/README.md (+1 more))

## [2.4.0] - 2026-11-25

### Added
- feat(web): reach the community directory from the account menu (3eee581; apps/web/src/App.tsx, apps/web/src/community/DirectoryPage.test.tsx, apps/web/src/community/DirectoryPage.tsx (+3 more))

### Changed
- test(e2e): walk /directory in the a11y baseline (c37675a; e2e/visual.routes.ts)
- docs(routes): list /directory and the account-menu entry (e3a940e; docs/handbook/features-and-routes.md)
- test(security): move the ISO-17 fallback-origin suite to a reserved host (00570a3; apps/api/tests/integration/security/oidc_fallback_origin_test.nim)

## [2.3.1] - 2026-11-25

### Fixed
- fix(ci): nightly order-check provisions the import databases it runs (b962bd6; .github/workflows/nightly.yml)
- fix(levels): resolve the tenant before reading or writing a ladder (bffea98; task.d/policy-test.sh, tools/ratinglevels/main.nim, tools/ratinglevels/tests/integration/policy_levels_test.nim)
- fix(share): sweep every tenant in retire-legacy and rotate (0f0098d; modules/share/store.nim, modules/share/tests/integration/policy_share_tools_test.nim)
- fix(account): anonymize through the tenant facade in every community (45a9962; modules/account/infrastructure/lifecycle_store.nim, modules/account/tests/integration/policy_lifecycle_test.nim)

## [2.3.0] - 2026-11-24

### Added
- feat(db): guard community.membership and drop directory_entries (425eaba; db/migrations/0061_rls_tenant_policies.sql)
- feat(db): add 0061 row level security tenant policies (2694128; db/migrations/0061_rls_tenant_policies.sql)

### Changed
- ci(deps): finish the setup-nim bump the batch merge left behind (ead4e9e; .github/workflows/ci.yml)
- ci(tenancy): run the policy suites as bm2_app on a database that has 0061 (bd8c883; .github/workflows/ci.yml, task, task.d/policy-test.sh (+1 more))
- test(tenancy): fail hard when the policy set is absent (fc91341; apps/api/tests/integration/tenant_scope_route_test.nim, tools/ranksnapshot/tests/integration/snapshot_test.nim)
- test(db): prove a refusal audit row lands and is refused unscoped (bff505a; apps/api/tests/integration/rls_isolation_test.nim)
- test(db): derive views from the catalogue and pin the definer set (c479dd4; apps/api/tests/integration/policy_coverage_test.nim)
- docs: move the migration count to 61 (74eda03; README.md, docs/handbook/current-status.md)
- test(db): prove RLS binds for the application role (c5609f2; apps/api/tests/integration/rls_isolation_test.nim)
- test(db): assert RLS coverage from the catalogue (9caaf20; apps/api/tests/integration/policy_coverage_test.nim)
- chore(deps): pin playwright 1.65.1 in deps.lock and refresh the tree (050ab80; deps.lock)
- chore(deps-dev): bump @testing-library/jest-dom from 7.0.1 to 8.0.0 (530e376; apps/scoreboard/package.json, apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump the npm-patch-minor group with 10 updates (2d3a2aa; apps/scoreboard/package.json, apps/web/package.json, package.json (+1 more))
- chore(deps): bump the github-actions group with 2 updates (a5ee887; .github/workflows/ci.yml, .github/workflows/nightly.yml, .github/workflows/release.yml)

### Fixed
- fix(tenancy): send a share-link hash as the 32 bytes the column holds (2a3207a; apps/api/tests/integration/policy_definer_bytea_test.nim, modules/share/store.nim, shared/platform-lib/db/db.nim (+1 more))
- fix(deps): record the browser builds playwright 1.65.1 actually installs (ee237aa; deps.lock)
- fix(tenancy): audit each login grant in its own community (e218a54; apps/api/src/app.nim, apps/api/tests/integration/policy_login_audit_test.nim)

## [2.2.0] - 2026-11-24

### Added
- feat(tenancy): read the community context through a definer door (31a3acd; apps/api/src/community_context.nim)
- feat(db): ask the catalogue whether a tenant helper is installed (f849748; shared/platform-lib/db/db.nim)
- feat(tenancy): scope the reads that run before a context exists (6a4bd5b; apps/api/src/app.nim, modules/community/infrastructure/community_store.nim, modules/community/infrastructure/invite.nim (+3 more))
- feat(jobs): bind each community before its statements (71c3e73; modules/platform/janitor.nim, modules/rating/infrastructure/jobs.nim, tools/ranksnapshot/main.nim (+1 more))
- feat(db): declare a community per statement on a scoped facade (fe581ef; shared/platform-lib/db/db.nim, shared/platform-lib/tests/integration/db_test.nim)
- feat(community): serve many communities from one database (bcd0e49; apps/api/src/app.nim, apps/api/src/main.nim, apps/api/tests/http_support.nim (+17 more))
- feat(web): open the create-community panel on every build (87ff35e; apps/web/src/community/tenancy.ts, apps/web/src/i18n/en.ts, apps/web/src/pages/SetupPage.tsx (+2 more))
- feat(web): refuse a second community on a single-community deployment (581e804; apps/web/src/community/tenancy.ts, apps/web/src/i18n/en.ts, apps/web/src/pages/SetupPage.tsx (+2 more))
- feat(community): refuse a second community on the create route (0258c62; apps/api/src/app.nim, apps/api/src/main.nim, apps/api/tests/integration/community_limit_http_test.nim (+11 more))

### Changed
- test(jobs): give the janitor wrapper case a community to sweep (8b5c4a8; tools/opstoken/tests/integration/wrappers_test.nim)
- test(tenancy): prove the three pre-context paths against 0061 as bm2_app (112152a; apps/api/tests/integration/tenant_scope_guc_test.nim, apps/api/tests/integration/tenant_scope_route_test.nim)
- test(deploy): lock the job env split instead of the old shared one (7f61741; tools/shelltests/tests/deploy_guards_test.nim)
- test(jobs): run the nightly paths as the application role (30e3c70; apps/api/tests/integration/janitor_test.nim, modules/platform/janitor.nim, shared/platform-lib/tests/app_role_fixture.nim (+2 more))
- ops(job-env): run the scheduled jobs on a one-variable env file (3e8f4fd; ops/env/prod-job.env.example, ops/env/prod-tools.env.example, ops/systemd/majadu-ingest.service (+2 more))
- ci(e2e): run one browser job on pull requests, keep two on main (3a0aa14; .github/workflows/ci.yml)
- test(api): prove the prod refusal and give the tournament probe a real draw (14de1a5; apps/api/tests/http_support.nim, apps/api/tests/integration/community_isolation_matrix_test.nim)

### Fixed
- fix(jobs): fail loudly when a nightly run reached no community (e6b04c2; modules/platform/janitor.nim, tools/janitorcli/main.nim, tools/ranksnapshot/main.nim (+1 more))
- fix(tenancy): list memberships and create a community under a tenant (9be03ab; apps/api/src/app.nim, modules/community/infrastructure/community_store.nim)
- fix(tenancy): read a community's settings on its own scope (9124632; apps/api/src/community_context.nim)
- fix(import): declare the community before the loader writes (ef7e2eb; tools/import/main.nim)
- fix(audit): name the community on a refusal written before the tenant is installed (e288e9c; apps/api/src/app.nim)

## [2.1.2] - 2026-11-21

### Fixed
- fix(ops): keep :local alive across the rotation, reset a latched unit (1ef0c84; apps/web/README.md, apps/web/vercel.json, ops/scripts/deploy-vps.sh (+3 more))

## [2.1.1] - 2026-11-21

### Fixed
- fix(test): stop the two suites the release shards died on (94b6196; docs/decisions.md, modules/platform/tests/integration/idempotency_test.nim, modules/rating/tests/integration/read_test.nim)

## [2.1.0] - 2026-11-21

### Added
- feat(share): let a draft session carry a share link, capped at 48 hours (0d266c6; apps/api/src/app.nim, apps/api/tests/integration/problem_codes_http_test.nim, apps/api/tests/integration/security/idor_escalation_test.nim (+10 more))

### Changed
- docs(handbook): stop claiming CI judges the coverage ratchet (80de2cd; docs/handbook/current-status.md, docs/handbook/roadmap.md)
- refactor(ops): purge the release-candidate instance (227f83b; .github/workflows/release.yml, apps/scoreboard/README.md, apps/web/README.md (+23 more))
- test(ops): give release-rollback's fixtures the flock fake (27bf74e; tools/shelltests/tests/ops_scripts_test.nim)
- docs: state the real worker and pool sizing in the architecture handbook (d58b825; docs/handbook/architecture.md)
- test(qa): prove the drain on a real SIGTERM and cover the bootstrap ladder (70405ef; apps/api/tests/drain_shutdown_test.nim, apps/web/src/auth/AuthProvider.test.tsx)
- ci: state the nightly history plainly (f5b4b45; .github/workflows/nightly.yml)
- ci: fold the contract job into api-check and notify into gate (00f1c09; .github/workflows/ci.yml, .github/workflows/nightly.yml, docs/handbook/architecture.md (+3 more))
- ci(gate): one ./task gate target, same file as the other seven repos (abf2b36; .github/workflows/ci.yml, docs/handbook/current-status.md, ops/scripts/contract-check.sh (+6 more))
- ci(retention): cap the GHCR package at the 10 newest versions (d33d8ef; .github/workflows/retention.yml)
- ci(coverage): drop the instrumented coverage graph (bf84905; .github/workflows/ci.yml, .github/workflows/coverage.yml, .github/workflows/release.yml (+7 more))
- ci(deps): provision the runtime and coverage toolchains once per cache key (#82) (fc431d6; .github/workflows/ci.yml, .github/workflows/coverage.yml, .github/workflows/nightly.yml (+7 more))
- ci(pipeline): cheap preflight gate in front of the expensive jobs (#81) (3357944; .github/workflows/ci.yml, .github/workflows/coverage.yml, .github/workflows/release.yml (+4 more))

### Fixed
- fix(ops): keep one weekly bm2 dump outside the daily rotation (df80c46; ops/scripts/backup.sh)
- fix(rating): read every tournament's games in one bulk connection (444b234; modules/rating/infrastructure/tournament.nim, modules/rating/projection.nim, modules/rating/tests/integration/read_test.nim (+1 more))
- fix(ops): keep the owner DSN out of the process arguments (2132e73; ops/scripts/deploy-vps.sh, ops/scripts/rollback.sh)
- fix(ci): page on a cancelled nightly too (2da906f; .github/workflows/nightly.yml)
- fix(ops): stop rotate-log making one gzip per tick per idle log (df3e0df; ops/scripts/rotate-log.sh, tools/shelltests/tests/ops_scripts_test.nim)
- fix(ops): boot ordering and the deploy drift check from the host audit (82156f6; ops/scripts/deploy-check.sh, ops/systemd/majadu-api.container, ops/systemd/majadu-backup.service (+3 more))
- fix(task): detect suite order dependence inside one run and gate on it (22201d0; .github/workflows/nightly.yml, docs/test-plan.md, task.d/test.sh (+2 more))
- fix(dev): say how far behind the local database is before serving (e5a7b52; task.d/dev.sh, task.d/lib.sh, tools/shelltests/tests/lib_guards_test.nim)
- fix(web): re-raise the update banner while a worker waits (e514060; apps/web/src/App.tsx, apps/web/src/pwa/updateCheck.test.ts, apps/web/src/pwa/updateCheck.ts)
- perf(ci): cache the release image layers (4d0a22e; .github/workflows/release.yml)
- fix(ci): untag the pulled image, label the release build, keep failure evidence (5ece44c; .github/workflows/release.yml, ops/scripts/deploy-vps.sh)
- fix(ops): lock before the checkout, bound the migrations, lock the rollback (26ceecb; ops/scripts/deploy-vps.sh, ops/scripts/release-rollback.sh)
- fix(api): retry a failed rating job once, batch share tickets, cap auth sessions (12afa97; apps/api/src/app.nim, apps/api/src/live.nim, apps/api/src/server.nim (+8 more))
- fix(data): index the absent lookup, drop the duplicate keys, delete the dead config rows (6634fe4; CLAUDE.md, README.md, apps/api/README.md (+9 more))
- fix(web): keep the shell loading offline and stop one read blanking admin (a5c9abc; apps/web/src/auth/AuthProvider.test.tsx, apps/web/src/auth/AuthProvider.tsx, apps/web/src/i18n/en.ts (+2 more))
- fix(ops): outwait the drain on a stop, and settle the backup unit's schedule (8e9c025; .github/pull_request_template.md, docs/test-plan.md, ops/systemd/majadu-api.container (+4 more))
- fix(data): bound the janitor run and make a restore re-apply the roles (000ec97; CLAUDE.md, README.md, apps/api/README.md (+9 more))
- fix(api): size workers above core count, bound watcher queues, retryable drains (74edc26; apps/api/src/app.nim, apps/api/src/live.nim, apps/api/src/main.nim (+3 more))
- fix(task): make the gate layer fail when it cannot read or finish (b54047b; task.d/coverage-debt.sh, task.d/e2e.sh, task.d/flakeregister.sh (+6 more))
- fix(web): detect a dead session socket and keep a landed save landed (2aacf34; apps/web/src/legacy/hooks/useDebouncedPublish.test.tsx, apps/web/src/legacy/queries/sessionRealtime.test.tsx, apps/web/src/legacy/queries/sessions.ts)
- fix(web): stop the roster read from poisoning the cache (f5a9ffb; apps/web/src/legacy/queries/endpoints.ts, apps/web/src/legacy/queries/playerCache.test.ts)
- fix(ops): refuse a bm2 backup without an owner DSN and add the backup timer (2f89f71; docs/ops/cutover.md, ops/scripts/backup.sh, ops/systemd/majadu-backup.service (+1 more))
- fix(task): fail loudly when the test file list is empty (0719234; task.d/check.sh, task.d/coverage.sh, task.d/lib.sh (+2 more))
- fix(scoreboard): guard Reset with the writer check (9cce3f4; apps/scoreboard/src/pages/ScoreboardPage.test.tsx, apps/scoreboard/src/pages/ScoreboardPage.tsx)
- fix(web): make OCC recovery reads bypass the 30s cache (e435733; apps/web/src/legacy/queries/sessionOcc.test.tsx, apps/web/src/legacy/queries/sessions.ts)
- fix(api): revalidate pooled connections and settle idempotency keys in-transaction (23dda3a; apps/api/src/app.nim, modules/platform/tests/integration/idempotency_test.nim, shared/platform-lib/db/db.nim (+1 more))
- perf(ci): split the browser suite and take the fourth test shard (1b2d3c0; .github/workflows/ci.yml, .github/workflows/release.yml, task.d/test-costs.sh)
- perf(ci): three test shards, and the coverage toolchain leaves the pipeline (6a17411; .github/workflows/ci.yml, .github/workflows/release.yml, CONTRIBUTING.md (+8 more))
- fix(web): skip a Vercel build against the previous deploy, not HEAD^ (#80) (75a029c; apps/web/README.md, apps/web/vercel.json, task.d/ci-guards.sh (+1 more))

## [2.0.6] - 2026-11-18

### Changed
- ci(e2e): install the pinned browser libraries instead of --with-deps (#77) (684770b; .github/workflows/ci.yml, .github/workflows/nightly.yml, .github/workflows/release.yml (+6 more))

### Fixed
- fix(e2e): cache the browser system packages and cap the install step (#78) (27616d0; .github/workflows/ci.yml, .github/workflows/nightly.yml, .github/workflows/release.yml (+4 more))
- fix(release): install browsers with the launch check instead of a bare --with-deps (#76) (5c53cdd; .github/workflows/release.yml, tools/shelltests/tests/workflow_contract_test.nim)

## [2.0.5] - 2026-11-18

### Changed
- docs: drop em dashes from CONTRIBUTING (f2e6984; CONTRIBUTING.md)
- docs(security): document the osv-scanner exception contract and guard it (3880a8f; docs/handbook/deps-format.md, osv-scanner.toml, tools/shelltests/tests/osv_exception_test.nim)
- docs(security): name a channel that works while private reporting is off (5bb58fd; SECURITY.md)
- docs(readme): reorder the README to the repository documentation standard (3454a6c; README.md)
- ci(contract): accept a static-host frontend and never plan an empty shard (0a8314b; ops/scripts/cicd-standard-check.sh, task.d/lib.sh, tools/shelltests/tests/lib_guards_test.nim)
- docs(ops): record what a CI wall number does not say (933fb95; docs/ops/operations.md, task.d/test-costs.sh)
- ci(standard): drop the coverage poll, guard Dependabot PRs, run the static rules (b0f5778; .github/workflows/ci.yml, docs/handbook/current-status.md, ops/scripts/cicd-standard-check.sh (+1 more))

### Fixed
- fix(dev): reach Postgres through the pg18 container on a host without psql (222728b; CONTRIBUTING.md, README.md, e2e/global-setup.ts (+4 more))
- fix(deploy): serialise the RC build and use one lock-wait constant (797563a; docs/ops/rc.md, ops/scripts/deploy-vps-rc.sh, ops/scripts/deploy-vps.sh (+1 more))
- perf(ci): split the test shards by measured cost (147bea9; task.d/lib.sh, task.d/test-costs.sh, task.d/test.sh (+1 more))

## [2.0.4] - 2026-11-18

### Changed
- chore: ignore local mcp-results output (92074df; .gitignore)
- test(achievement): pin the BO3 format rule in the backfill suite (57abe7a; modules/achievement/tests/integration/backfill_format_test.nim)
- chore(ci): strip signature block from release notes in release.yml (2871e23; .github/workflows/release.yml)

### Fixed
- fix(web): show tier and tournament medals on the player shelf (113c88f; apps/web/src/legacy/components/ratings/AchievementBadge.tsx, apps/web/src/legacy/components/ratings/AchievementDetailModal.tsx, apps/web/src/legacy/config/achievements.ts (+4 more))

## [2.0.3] - 2026-11-16

### Changed
- docs: fix Button.tsx path in design-system.md (0181f14; docs/design-system.md)
- docs: prune stale QA spike sessions and handover snapshot (8f385f6; HANDOVER.md, docs/README.md, docs/handbook/README.md (+5 more))
- docs: audit and prune documentation for v2.0.2 (deaf079; CLAUDE.md, HANDOVER.md, README.md (+29 more))

### Fixed
- fix(docs): clarify release SOP, version bump workflow, and beautify README (d3f8d24; .gitignore, AGENTS.md, CLAUDE.md (+1 more))

## [2.0.2] - 2026-11-16

### Fixed
- fix(ops): wait for the image signature instead of failing the deploy (dfab039; ops/scripts/deploy-vps.sh, tools/shelltests/tests/deploy_guards_test.nim)
- fix(web): rebuild the SPA when VERSION changes (7ea5391; apps/web/README.md, apps/web/vercel.json)

## [2.0.1] - 2026-11-16

### Changed
- chore(ci): pin Nim 2.4.2 and record it in deps.lock (8bb85d6; .github/workflows/ci.yml, .github/workflows/coverage.yml, .github/workflows/nightly.yml (+2 more))
- chore(deps): pin playwright 1.65.0 and its browser builds (4989c57; deps.lock, e2e/README.md)
- chore(deps): bump the npm-patch-minor group with 9 updates (89ce1f4; apps/scoreboard/package.json, apps/web/package.json, package.json (+1 more))
- ci(image): start the image job after a green gate instead of skipping with it (7aa3a13; .github/workflows/ci.yml)
- test(docs-check): cover HEAD:main in the release order rule (a19112a; tools/shelltests/tests/docs_check_test.nim)
- test(ci): expect the gate without image and coverage-gate (#66) (47c1d32; tools/shelltests/tests/workflow_contract_test.nim)
- ci(deploy): publish the image only after the gate (#65) (44d7fd7; .github/workflows/ci.yml, docs/ops/release.md, ops/scripts/deploy-vps.sh)
- chore(deps-dev): bump jsdom from 30.1.3 to 31.0.0 (1bddab0; apps/scoreboard/package.json, apps/web/package.json, pnpm-lock.yaml)
- chore(deps): bump the github-actions group with 3 updates (c259d1c; .github/workflows/ci.yml, .github/workflows/coverage.yml, .github/workflows/nightly.yml (+1 more))
- ci(deploy): deploy the image of the pushed commit (6930ec3; docs/ops/release.md, ops/scripts/deploy-vps.sh, ops/scripts/release-rollback.sh (+1 more))
- ci(image): publish sha and main images on every push to main (208ce1d; .github/workflows/ci.yml, docs/ops/release.md)
- ci(deps): group patch and minor bumps so one weekly round is one PR (12ae897; .github/dependabot.yml)
- test(ops): give the cutover fixtures the roles.sql the script now feeds over stdin (6128883; ops/db/roles.sql, tools/shelltests/tests/deploy_guards_test.nim)

### Fixed
- fix(ops): restart Caddy on cutover, never reload (7ec266b; ops/scripts/cutover.sh)
- fix(deps): correct the deps.lock tree digest for the grouped bump (be1e216; deps.lock)
- fix(release): refresh the parity corpus digest with the version pin (5124c31; tools/release/main.nim, tools/release/tests/repo_test.nim)
- fix(release): keep release bookkeeping out of the changelog (c76ddc0; tools/release/repo.nim, tools/release/tests/repo_test.nim)
- fix(release): accept HEAD:main in the docs release-order check (3b76ab2; docs/ops/release.md, task.d/docs-check.sh)
- fix(release): move the parity version pin and push before tagging (d6c2db6; docs/ops/release.md, tools/release/main.nim, tools/release/tests/repo_test.nim)
- fix(release): print the SSH-signed tag command the gate accepts (295bc2a; docs/ops/release.md, tools/release/main.nim, tools/release/tests/repo_test.nim)
- fix(e2e): give every repeat its own fixture session (84edf1c; e2e/global-setup.ts, e2e/session-occ.spec.ts, e2e/session-write.spec.ts (+1 more))
- fix(web): fall back to the API socket host on deployed pages (e00a5d1; apps/web/README.md, apps/web/src/legacy/queries/sessionRealtime.test.tsx, apps/web/src/legacy/queries/sessions.ts (+1 more))
- fix(ops): accept the spaced asset digest field too (0e18fe9; ops/scripts/deploy-vps.sh, tools/shelltests/tests/deploy_guards_test.nim)
- fix(ops): count release-body digests, not the assets' own digests (4c9daca; ops/scripts/deploy-vps.sh, tools/shelltests/tests/deploy_guards_test.nim)
- fix(ops): judge a symlinked credential by the file it points at (fa78bb8; ops/scripts/bootstrap-rc.sh, ops/scripts/cutover.sh, ops/scripts/deploy-common.sh (+3 more))
- fix(player): let a sole admin decide a claim they filed (3da14d1; apps/api/tests/integration/problem_codes_http_test.nim, modules/player/claim.nim, modules/player/tests/integration/claim_test.nim)
- fix(ops): seed the owner under the import slug and tolerate a generated unit (e8b7f5b; ops/scripts/cutover.sh)
- fix(ops): feed roles.sql to the containerised psql over stdin (f209c5c; ops/scripts/cutover.sh)
- fix(ops): stop roles.sql from locking the v1 role out of bm (f181991; ops/db/roles.sql)
- fix(ops): count the release digest in the release text, not the asset digests (f07914e; ops/scripts/cutover.sh)
- fix(ops): unblock the bm2 cutover and the prune role (#52) (973ff1b; docs/ops/audit.md, ops/caddy/Caddyfile.api.qouver.com, ops/caddy/log-share.caddy (+4 more))

## [2.0.0] - 2026-11-09

### Added

- Google OIDC login with first-owner bootstrap and platform owner administration.
- Communities, players, sessions, doubles and singles scoring, and share links.
- Rating projection with Elo events, leaderboards, rank snapshots and achievements.
- Tournament support with point ladders and classic tournament views.
- Live session watchers over WebSocket with per-session and per-address limits.
- A v1 to v2 ETL importer, audit retention, janitor and account lifecycle tools.
- An installable scoreboard PWA and an internationalised web client.
- CI gates for contract drift, coverage, mutation, parity, E2E, visual and a11y.

### Changed

- The database is the `bm2` schema; production cutover from `bm` is a separate
  documented operation with a tested rollback.
- Releases are built once per tag, published by digest to GHCR, signed with
  cosign, and deployed by pulling that digest.
- The API runs as `bm2_app`; migrations and destructive tools use `bm2_owner`
  from a tool-only env file.

### Fixed

- Deploy failures no longer overwrite the record of the running release.
- A missed webhook delivery now produces a deploy drift alert.
- Ambiguous release notes cannot redirect production to an arbitrary digest.
