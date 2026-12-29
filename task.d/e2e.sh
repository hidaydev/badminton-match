#!/bin/sh
# T-072: browser regression against a real API, a real database and the OIDC
# stub. Four servers (the scoreboard preview is PWA-03), one disposable
# database, then Playwright.
#
#   ./task e2e                    # a11y + visual + compat + scoreboard
#   ./task e2e --update-snapshots # rewrite the visual baseline
set -eu

. "$(dirname "$0")/lib.sh"

require_cmd curl
require_cmd node
require_cmd pnpm
require_cmd psql

API_PORT=${MAJADU_E2E_API_PORT:-18093}
STUB_PORT=${MAJADU_E2E_STUB_PORT:-19081}
# The preview is the browser origin, so the API is told to allow it below.
WEB_PORT=${MAJADU_E2E_WEB_PORT:-5173}
# The scoreboard makes no API calls, so its origin only has to be stable for the
# service worker and the spec that drives it.
SCOREBOARD_PORT=${MAJADU_E2E_SCOREBOARD_PORT:-4173}
# QAE-03: a second copy of the same release binary, started with
# MAJADU_TEST_ROUTES=1. A production build compiles the flag out, so this
# process must serve the real routes; the `api` project asserts it.
FLAG_PORT=${MAJADU_E2E_FLAG_PORT:-18094}
DB=${MAJADU_E2E_DB:-bm2_e2e}
STUB_EMAIL=stub@example.com

sh "$REPO_ROOT/ops/dev/reset.sh" e2e >/dev/null

bin_dir="$REPO_ROOT/.cache/$WORKTREE/bin"
mkdir -p "$bin_dir"
nim_build -o:"$bin_dir/dbtools" "$REPO_ROOT/tools/dbtools/main.nim"
nim_build -o:"$bin_dir/oidc-stub" "$REPO_ROOT/tools/oidc-stub/main.nim"
sh "$REPO_ROOT/task.d/build.sh" >/dev/null

export MAJADU_PG_DSN="${MAJADU_E2E_DSN:-postgresql://$(whoami)@127.0.0.1:5432/$DB}"
"$bin_dir/dbtools" migrate --dir "$REPO_ROOT/db/migrations" >/dev/null
"$bin_dir/dbtools" seed --dir "$REPO_ROOT/db/seeds" >/dev/null
# The harness drives four browser projects from one address, and the seeded 300
# requests per minute per route template is a real-user budget: two workers on
# the players screen alone exhaust it and a visual route then renders the 429
# error state. The limiter has its own integration suite, so the end-to-end
# database gets headroom instead of a weaker check.
psql "$MAJADU_PG_DSN" -q -v ON_ERROR_STOP=1 \
  -c "update platform.config set value = to_jsonb(5000) where key = 'security.rate_limit_per_minute'" \
  -c "update platform.config_version set version = version + 1"

OIDC_STUB_PORT=$STUB_PORT OIDC_STUB_ISSUER=http://127.0.0.1:$STUB_PORT \
  OIDC_STUB_CLIENT_ID=majadu-e2e "$bin_dir/oidc-stub" >/tmp/e2e-stub.log 2>&1 &
STUB_PID=$!

export MAJADU_PORT=$API_PORT
export MAJADU_DRAIN_MS=0
export SHARE_CODE_KEYS='{"1":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="}'
export SHARE_CODE_ACTIVE_KEY_ID=1
export OIDC_AUTHORIZE_URL=http://127.0.0.1:$STUB_PORT/authorize
export OIDC_TOKEN_URL=http://127.0.0.1:$STUB_PORT/token
export OIDC_JWKS_URL=http://127.0.0.1:$STUB_PORT/jwks
export OIDC_ISSUER=http://127.0.0.1:$STUB_PORT
export OIDC_CLIENT_ID=majadu-e2e
export OIDC_REDIRECT_URI=http://127.0.0.1:$WEB_PORT/api/auth/callback
export CORS_ALLOWED_ORIGINS=http://127.0.0.1:$WEB_PORT,http://localhost:$WEB_PORT
export MAJADU_BOOTSTRAP_OWNER_EMAIL=$STUB_EMAIL

"$bin_dir/majadu-api" >/tmp/e2e-api.log 2>&1 &
API_PID=$!

# QAE-03: the same binary with the skeleton flag. The release build compiles the
# flag out, so this instance must answer the real routes; a flag that still
# swapped the router would show up as `/healthz: stub` and a 404 `/readyz` here,
# which is exactly the process an orchestrator would keep in service.
MAJADU_PORT=$FLAG_PORT MAJADU_TEST_ROUTES=1 "$bin_dir/majadu-api" \
  >/tmp/e2e-api-flag.log 2>&1 &
FLAG_PID=$!

cleanup() {
  kill "$API_PID" "$FLAG_PID" "$STUB_PID" "${WEB_PID:-}" \
    "${SCOREBOARD_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# REL-QA-12: one deadline for the whole readiness phase. Four independent loops
# of up to 20s each meant the worst case was 80s of sleeping inside a
# 15-minute job, and the fourth failure still reported only its own server. Every
# probe below draws from the same budget, so the wall is bounded once and the
# message names the deadline rather than one port.
READY_DEADLINE=$(( $(date +%s) + ${E2E_READY_TIMEOUT_S:-120} ))

wait_for_url() {
  _url=$1
  _what=$2
  _log=$3
  while :; do
    if curl -fsS --max-time 1 "$_url" >/dev/null 2>&1; then
      return 0
    fi
    if [ "$(date +%s)" -ge "$READY_DEADLINE" ]; then
      fail "$_what did not answer $_url within ${E2E_READY_TIMEOUT_S:-120}s of the readiness deadline (log: $_log)"
    fi
    sleep 0.2
  done
}

# Without this the suite runs against a dead API and Playwright reports a
# timeout per spec instead of one actionable line.
wait_for_url "http://127.0.0.1:$API_PORT/healthz" "API" /tmp/e2e-api.log
wait_for_url "http://127.0.0.1:$FLAG_PORT/healthz" \
  "the test-route instance" /tmp/e2e-api-flag.log

# The e2e database holds several communities on purpose (the visual baseline
# opens one and `global-setup` creates another), which is an ordinary build now:
# the Setup screen offers the create form to a platform owner in every
# environment, production included.
pnpm --filter badminton-pair-tmp build >/dev/null
pnpm --filter majadu-score build >/dev/null

# REL-QA-11: `--strictPort` on both previews. Without it vite answers on the next
# free port, so a preview left over from an earlier run keeps 5173 and the suite
# drives whatever process already owned it, against the wrong build.
E2E_API_PROXY="http://127.0.0.1:$API_PORT" \
  pnpm --filter badminton-pair-tmp exec vite preview --host 127.0.0.1 \
  --port "$WEB_PORT" --strictPort \
  >/tmp/e2e-web.log 2>&1 &
WEB_PID=$!

pnpm --filter majadu-score exec vite preview --host 127.0.0.1 \
  --port "$SCOREBOARD_PORT" --strictPort \
  >/tmp/e2e-scoreboard.log 2>&1 &
SCOREBOARD_PID=$!

wait_for_url "http://127.0.0.1:$WEB_PORT/" "web preview" /tmp/e2e-web.log
wait_for_url "http://127.0.0.1:$SCOREBOARD_PORT/" "scoreboard preview" \
  /tmp/e2e-scoreboard.log

E2E_BASE_URL="http://127.0.0.1:$WEB_PORT" \
  E2E_SCOREBOARD_BASE_URL="http://127.0.0.1:$SCOREBOARD_PORT" \
  E2E_API_URL="http://127.0.0.1:$API_PORT" \
  E2E_FLAG_API_URL="http://127.0.0.1:$FLAG_PORT" \
  E2E_API_LOG=/tmp/e2e-api.log \
  pnpm exec playwright test --config "$REPO_ROOT/apps/web/playwright.config.ts" "$@"
