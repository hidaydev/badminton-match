# Task runner

`./task <target> [args...]`

The dispatcher resolves `task.d/<target>.sh` and executes it with `sh`. The target
name is always the file name; there are no aliases and no hidden targets. An
unknown target prints the list and exits 2.

## Guaranteed environment

| Variable | Meaning |
|---|---|
| `REPO_ROOT` | absolute path of this worktree |
| `WORKTREE` | sanitized basename + 8-char digest of the absolute path |
| `NIMCACHE_CHECK` | `$REPO_ROOT/.cache/$WORKTREE/check` |
| `NIMCACHE_BUILD` | `$REPO_ROOT/.cache/$WORKTREE/build` |

Two worktrees never share a cache directory. `check` and `build` keep separate
directories so switching between them does not churn artefacts; passing an
explicit `--nimcache` does not add a suffix.

## Targets

| Target | Purpose | Needs database |
|---|---|---|
| `check` | `nim check`, deadcode, proc length, unit tests, the flaky register, the coverage debt register and the TypeScript gate | no |
| `deadcode` | fail on dead declarations, unused imports, shadowing and warnings | no |
| `proc-length` | fail when a production proc grows past 100 lines | no |
| `typescript` | the web gate: types, lint, Tailwind, touch targets, docs and unit tests | no |
| `build` | release build of `majadu-api` into `.cache/$WORKTREE/bin/`; `tools/*` and `dbtools` are not built here — compile them by hand with the same flags | no |
| `test` | unit + integration tests; every suite runs on its own freshly copied database | integration only |
| `verify <module>` | build and test one module | when it has integration tests |
| `contract-gen` | regenerate routes, client and fingerprint | no |
| `contract-check` | fail when specs and generated files drift | no |
| `contract-keys` | fail when a contract operation has no access-table key or no explicit rule | no |
| `docs-check` | fail when a document quotes a stale migration or operation count, when a path in `requirements.md` does not exist, when `CONTRIBUTING.md` drifts from the pinned Node and pnpm versions, or when the design system document loses its version or its review goes past 90 days | no |
| `loadtest` | committed HTTP/watcher load test for the capacity statement; needs a live API | no |
| `ci` | check + build + test (`--timing`) + contract-check + docs-check (`task.d/ci.sh`) | same as `test` |
| `gate` | golden CI/CD contract, shell syntax, secret scan, the repo's static checks (`task.d/gate.local.sh`) | no |
| `gate-full` | `gate`, then `./task ci` (`task.d/gate-full.local.sh`) | yes |
| `coverage` | line coverage per module, ratcheted against `coverage-baseline-<platform>.json`; `--update` rewrites the baseline | no |
| `deps-check` | compare the installed toolchain and Nim packages with `deps.lock` | no |
| `coverage-debt` | fail on a low-coverage file with no dated exception | no |
| `flakereport` | print the slowest suites and browser specs from the last run | no |
| `flakeregister` | validate the quarantine register: owner, first seen, expiry, issue | no |
| `branch-protection` | verify the required checks on a protected branch with `gh api` | no |
| `mutation` | run the mutation manifest in `tools/mutation` | no |
| `sharekeys` | generate or rotate session share-link keys; `retire-legacy` closes imported links | no |
| `secrets-history` | scan the whole git history with the repository gitleaks config | no |
| `ci-guards` | reject mutable or malformed action pins; `--release` also rejects an SPA rewrite to the RC API | no |
| `osv-scan` | scan the lockfiles against the OSV advisory database and fail on HIGH or CRITICAL; needs the pinned `osv-scanner` on `PATH` (CI installs it) | no |
| `deps-install` | install the Nim packages pinned in `deps.lock` into `~/.nimble` | no |
| `bootstrap` | migrate, seed L1 config, create the first owner and a default community | yes |
| `dev-db` | create the roles, databases and dev schema through `ops/dev/pg-up.sh` | no |
| `dev` | OIDC stub plus the API in watch mode against `bm2_dev`; the web runs under `pnpm dev` | yes |
| `dev-v1` | rebuild `bm_v1_dev` from the captured v1 schema and seed | yes |
| `hooks` | set `core.hooksPath=.githooks` so the pre-push guard runs | no |
| `e2e` | Playwright against a disposable database and the OIDC stub; `--update-snapshots` rewrites the visual baseline | yes |
| `scoreboard-pwa` | assert the built scoreboard service worker precaches `/index.html` and the entry chunk from `dist/index.html` | no |
| `rehearsal` | `check` reads the committed timings, `run` needs the VPS | `run` only |
| `mock-api` | build the mock API binary the web tests use | no |
| `parity` | v1 golden HTTP corpus (`verify`) and the v2 per-operation corpus (`v2 verify`) | for `replay`/`v2` |
| `account` | anonymise an account: close claims, unlink players, drop sessions | yes |
| `ingest` | ingest approved sessions into rating events (tick, session, rebuild) | yes |
| `ranksnapshot` | write today's ranking snapshot for every community | yes |
| `levels` | read or write the tournament point ladder in `rating.levels` | yes |
| `opstoken` | issue, list or revoke CLI bearer tokens | yes |
| `janitor` | purge expired OAuth flows, idempotency keys, outbox rows, revoked links and ws tickets | yes |
| `audit-retention` | prune `account.audit` beyond `audit.retention_days` as `bm2_owner` | yes |
| `r0-demo` | walking skeleton over HTTP against `bm2_r0` | yes |
| `release` | compute the next SemVer from Conventional Commits; `--apply` writes `VERSION` and `CHANGELOG.md` (dry run otherwise) | no |

## Rules

- `lib.sh` is the shared library, not a target; every script sources it.
- Every script starts with `set -eu` (inherited from `lib.sh`) and exits non-zero
  on failure. Use `fail "message"` for errors.
- Tests live next to their module. Files under `tests/integration/` only run when
  `INTEGRATION=1` (set by `test`, not by `check`).
- `test` and `ci` refuse to start unless `MAJADU_PG_DSN` is set and its database
  name contains `test`; `ALLOW_SHARED_DB=1` is the deliberate opt-out and also
  turns isolation off. The suites mutate rows they do not fully own, so pointing
  them at `bm2_dev` is how unrelated failures are manufactured.
- `test` gives every file a database of its own, copied from a database that
  `bm2_template` plus `db/migrations` and `db/seeds` built once for the run
  (`ops/dev/worker.sh` reaches the same helpers by hand). The database
  `MAJADU_PG_DSN` names is never written, which is why a suite no longer has to
  clean up after itself and why the run order cannot change a result.
  `WORKERS=N` builds N of those databases, so two shard jobs share nothing;
  `ISOLATION=0` restores the old shared-database behaviour.
- The integration fixture layer purges a community through
  `purgeCommunity(db, slug)`, which deletes from every base table carrying a
  `community_id` and then the community row. It needs a role with DELETE on the
  append-only tables (`account.audit`, `player.merge_log`, `import.row_map`) —
  the owner/postgres role, not `bm2_app`.
- `.cache/` and `nimcache/` are ignored by Git.

## Timing on the development machine (2026-11-03)

- Cold `./task check` (empty `.cache`): 2.4 s
- Warm `./task check`: 2.2 s
- `./task build` warm: 2.2 s
