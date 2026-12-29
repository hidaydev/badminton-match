#!/bin/sh
# R0 walking skeleton: real binary, local database, OIDC stub.
#
# Proves the frozen contract is actually served: log in, create a community,
# create a session, issue a share link, then read the public endpoints.
set -eu

. "$(dirname "$0")/lib.sh"

require_cmd curl
require_cmd python3
require_cmd psql

PORT=${MAJADU_DEMO_PORT:-18080}
STUB_PORT=${MAJADU_DEMO_STUB_PORT:-19080}
DB=${MAJADU_DEMO_DB:-bm2_r0}
OWNER_EMAIL=${MAJADU_DEMO_OWNER_EMAIL:-owner@example.com}

json() {
  python3 -c "import sys, json; print(json.loads(sys.stdin.read())$1)"
}

# The demo acts as a browser, and a browser sends Origin on state-changing
# requests. Putting it in a temp curlrc keeps every call in this file honest
# without repeating the header, and the deliberate CSRF probe opts out.
#
# Everything the run writes (curlrc, cookie jar, response headers, the two
# server logs) lives in one private temp dir, so a run never leaves files in
# /tmp and two runs cannot overwrite each other.
demo_dir=$(mktemp -d)
CURL_HOME="$demo_dir/curl"
mkdir -p "$CURL_HOME"
export CURL_HOME
printf 'header = "Origin: http://127.0.0.1:5173"\n' > "$CURL_HOME/.curlrc"
JAR="$demo_dir/cookies.txt"
HEADERS="$demo_dir/headers"

API_PID=""
STUB_PID=""
cleanup() {
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
  [ -n "$STUB_PID" ] && kill "$STUB_PID" 2>/dev/null || true
  rm -rf "$demo_dir"
}
trap cleanup EXIT INT TERM

fail_step() {
  printf 'r0-demo: FAIL %s\n' "$*" >&2
  exit 1
}

# Completes the OIDC flow again. Membership granted by an email-bound
# invitation only materialises at login, so this is also how the first admin
# of a freshly created community gets in.
relogin() {
  _start=$(curl -s -X POST -H 'Content-Type: application/json' \
    -d '{"returnTo":"/"}' "$base/auth/start")
  _authorize=$(printf '%s' "$_start" | json "['authorizeUrl']")
  _hint=$(printf '%s' "$OWNER_EMAIL" | python3 -c \
    'import sys,urllib.parse;print(urllib.parse.quote(sys.stdin.read().strip(), safe=""))')
  _location=$(curl -s -o /dev/null -D - "$_authorize&login_hint=$_hint" |
    grep -i '^location:' | tr -d '\r' | cut -d' ' -f2)
  [ -n "$_location" ] || fail_step "authorize redirect"
  curl -s -o /dev/null -b "$JAR" -c "$JAR" "$_location" || fail_step "callback"
}

sh "$REPO_ROOT/ops/dev/reset.sh" r0 >/dev/null

bin_dir="$REPO_ROOT/.cache/$WORKTREE/bin"
mkdir -p "$bin_dir"
nim c $CHECK_FLAGS --nimcache:"$NIMCACHE_CHECK" -o:"$bin_dir/dbtools" \
  "$REPO_ROOT/tools/dbtools/main.nim"
nim c $CHECK_FLAGS --nimcache:"$NIMCACHE_CHECK" -o:"$bin_dir/oidc-stub" \
  "$REPO_ROOT/tools/oidc-stub/main.nim"
sh "$REPO_ROOT/task.d/build.sh" >/dev/null

export MAJADU_PG_DSN="${MAJADU_DEMO_DSN:-postgresql://$(whoami)@127.0.0.1:5432/$DB}"
"$bin_dir/dbtools" migrate --dir "$REPO_ROOT/db/migrations" >/dev/null
"$bin_dir/dbtools" seed --dir "$REPO_ROOT/db/seeds" >/dev/null

OIDC_STUB_PORT=$STUB_PORT OIDC_STUB_ISSUER=http://127.0.0.1:$STUB_PORT \
  OIDC_STUB_CLIENT_ID=majadu-dev "$bin_dir/oidc-stub" >"$demo_dir/stub.log" 2>&1 &
STUB_PID=$!

export MAJADU_PORT=$PORT
export MAJADU_DRAIN_MS=0
export SHARE_CODE_KEYS='{"1":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="}'
export SHARE_CODE_ACTIVE_KEY_ID=1
export OIDC_AUTHORIZE_URL=http://127.0.0.1:$STUB_PORT/authorize
export OIDC_TOKEN_URL=http://127.0.0.1:$STUB_PORT/token
export OIDC_JWKS_URL=http://127.0.0.1:$STUB_PORT/jwks
export OIDC_ISSUER=http://127.0.0.1:$STUB_PORT
export OIDC_CLIENT_ID=majadu-dev
export OIDC_REDIRECT_URI=http://127.0.0.1:$PORT/auth/callback
export CORS_ALLOWED_ORIGINS=http://127.0.0.1:5173
export MAJADU_BOOTSTRAP_OWNER_EMAIL=$OWNER_EMAIL

"$bin_dir/majadu-api" >"$demo_dir/api.log" 2>&1 &
API_PID=$!

sleep 1

base="http://127.0.0.1:$PORT"
[ "$(curl -s "$base/healthz")" = '{"status":"ok"}' ] || fail_step "healthz"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$base/readyz")" = "200" ] || fail_step "readyz"

start=$(curl -s -X POST -H 'Content-Type: application/json' -d '{"returnTo":"/"}' \
  "$base/auth/start")
authorize=$(printf '%s' "$start" | json "['authorizeUrl']")
location=$(curl -s -o /dev/null -D - "$authorize&login_hint=$(printf '%s' "$OWNER_EMAIL" |
  python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.stdin.read().strip(), safe=""))')" |
  grep -i '^location:' | tr -d '\r' | cut -d' ' -f2)
[ -n "$location" ] || fail_step "authorize redirect"

curl -s -o /dev/null -c "$JAR" "$location" || fail_step "callback"
me=$(curl -s -b "$JAR" "$base/auth/me")
[ "$(printf '%s' "$me" | json "['platformOwner']")" = "True" ] || fail_step "auth/me"

community=$(curl -s -b "$JAR" -X POST -H 'Content-Type: application/json' \
  -d "{\"slug\":\"demo-club\",\"name\":\"Demo Club\",\"adminEmail\":\"$OWNER_EMAIL\"}" \
  "$base/communities")
[ "$(printf '%s' "$community" | json "['slug']")" = "demo-club" ] || fail_step "community"
[ "$(printf '%s' "$community" | json "['timezone']")" = "Asia/Jakarta" ] ||
  fail_step "community timezone default"

# The creator is not a member yet: the first-admin invitation is honoured when
# that address logs in.
relogin
[ "$(curl -s -b "$JAR" "$base/c/demo-club/members" | json "['items'][0]['role']")" = "admin" ] ||
  fail_step "first admin membership"

csrf=$(curl -q -s -o /dev/null -w '%{http_code}' -b "$JAR" -X POST \
  -H 'Origin: https://evil.example' -H 'Content-Type: application/json' \
  -d '{"slug":"csrf","name":"CSRF"}' "$base/communities")
[ "$csrf" = "403" ] || fail_step "foreign origin should be 403, got $csrf"

curl -s -D "$HEADERS" -o /dev/null "$base/healthz"
grep -qi '^X-Content-Type-Options: nosniff' "$HEADERS" || fail_step "security headers"
grep -qi '^Content-Security-Policy:' "$HEADERS" || fail_step "CSP header"

duplicate=$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X POST \
  -H 'Content-Type: application/json' \
  -d "{\"slug\":\"demo-club\",\"name\":\"Again\",\"adminEmail\":\"$OWNER_EMAIL\"}" \
  "$base/communities")
[ "$duplicate" = "409" ] || fail_step "duplicate slug should be 409, got $duplicate"

session=$(curl -s -b "$JAR" -X POST -H 'Content-Type: application/json' \
  -d '{"title":"Tuesday Night","date":"2026-11-03","startTime":"19:00"}' \
  "$base/c/demo-club/sessions")
session_id=$(printf '%s' "$session" | json "['id']")

other=$(curl -s -b "$JAR" -X POST -H 'Content-Type: application/json' \
  -d "{\"slug\":\"demo-other\",\"name\":\"Other Club\",\"adminEmail\":\"$OWNER_EMAIL\"}" \
  "$base/communities" | json "['id']")
relogin
other_session=$(curl -s -b "$JAR" -X POST -H 'Content-Type: application/json' \
  -d '{"title":"Foreign","date":"2026-11-03"}' "$base/c/demo-other/sessions" | json "['id']")
[ "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" \
  "$base/c/demo-club/sessions/$other_session")" = "404" ] ||
  fail_step "foreign session must be 404"
details=$(curl -s -b "$JAR" "$base/c/demo-club/sessions/$session_id")
[ "$(printf '%s' "$details" | json "['version']")" = "1" ] || fail_step "session version"
printf '%s' "$details" | grep -q 'shareCode\|viewCode' && fail_step "read leaks a code"

patched=$(curl -s -b "$JAR" -X PATCH -H 'If-Match: "1"' \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: demo-patch' \
  -d '{"title":"Tuesday Night A","slotMinutes":40}' \
  "$base/c/demo-club/sessions/$session_id")
[ "$(printf '%s' "$patched" | json "['version']")" = "2" ] || fail_step "patch version"
[ "$(printf '%s' "$patched" | json "['title']")" = "Tuesday Night A" ] || fail_step "patch title"

replay=$(curl -s -b "$JAR" -X PATCH -H 'If-Match: "1"' \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: demo-patch' \
  -d '{"title":"Tuesday Night A","slotMinutes":40}' \
  "$base/c/demo-club/sessions/$session_id")
[ "$(printf '%s' "$replay" | json "['version']")" = "2" ] || fail_step "idempotent replay"

stale=$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X PATCH \
  -H 'If-Match: "1"' -H 'Content-Type: application/json' \
  -d '{"title":"Stale"}' "$base/c/demo-club/sessions/$session_id")
[ "$stale" = "412" ] || fail_step "stale version should be 412, got $stale"

missing=$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X PATCH \
  -H 'Content-Type: application/json' -d '{"title":"No precondition"}' \
  "$base/c/demo-club/sessions/$session_id")
[ "$missing" = "428" ] || fail_step "missing If-Match should be 428, got $missing"

locked=$(curl -s -b "$JAR" -X POST -H 'If-Match: "2"' \
  "$base/c/demo-club/sessions/$session_id/lock")
[ "$(printf '%s' "$locked" | json "['status']")" = "locked" ] || fail_step "lock status"
[ "$(printf '%s' "$locked" | json "['approvedAt']")" != "None" ] || fail_step "lock approval stamp"

settings=$(curl -s -b "$JAR" -X PATCH -H 'Content-Type: application/json' \
  -d '{"api.page_size_default":25}' "$base/c/demo-club/settings")
[ "$(printf '%s' "$settings" | json "['values']['api.page_size_default']")" = "25" ] ||
  fail_step "settings override"
over=$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X PATCH \
  -H 'Content-Type: application/json' -d '{"api.page_size_default":999999}' \
  "$base/c/demo-club/settings")
[ "$over" = "400" ] || fail_step "override above ceiling should be 400, got $over"

share=$(curl -s -b "$JAR" -X POST "$base/c/demo-club/sessions/$session_id/share")
code=$(printf '%s' "$share" | json "['code']")
[ "${#code}" = "32" ] || fail_step "share code length"

shared=$(curl -s "$base/s/$code")
[ "$(printf '%s' "$shared" | json "['session']['id']")" = "$session_id" ] ||
  fail_step "shared session"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$base/s/$code/rankings")" = "200" ] ||
  fail_step "shared rankings"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$base/s/00000000000000000000000000000000")" = "404" ] ||
  fail_step "unknown share code"

redisplay=$(curl -s -b "$JAR" "$base/c/demo-club/sessions/$session_id/share")
[ "$(printf '%s' "$redisplay" | json "['code']")" = "$code" ] || fail_step "share re-display"

rotated=$(curl -s -b "$JAR" -X POST "$base/c/demo-club/sessions/$session_id/share")
[ "$(printf '%s' "$rotated" | json "['code']")" != "$code" ] || fail_step "share rotation"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$base/s/$code")" = "404" ] ||
  fail_step "revoked share code must be 404"

sessions=$(curl -s -b "$JAR" "$base/auth/sessions")
[ "$(printf '%s' "$sessions" | python3 -c 'import sys,json;print(len(json.load(sys.stdin)["items"]))')" -ge 1 ] ||
  fail_step "auth/sessions list"
[ "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X DELETE "$base/auth/sessions")" = "204" ] ||
  fail_step "auth/sessions revoke-all"

curl -s -o /dev/null -b "$JAR" -X POST "$base/auth/logout"
[ "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$base/auth/me")" = "401" ] ||
  fail_step "logout"

printf 'r0-demo: ok (login, community, session, share, public read, rotation, logout)\n'
