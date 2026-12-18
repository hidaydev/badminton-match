#!/usr/bin/env bash
# Deploy the released image after a push to main.
#
# Trigger: GitHub webhook -> webhook.service -> this script, with the repository
# name and the git ref as arguments. Live copy: /srv/qouver/apps/majadu/scripts/
# deploy-vps.sh; this file in the repository is the source of truth.
#
# The image is built on GitHub for every push to main (`ci.yml`) and pulled here
# by its `sha-<7>` tag, so the commit the webhook names is the commit that runs.
# The tag is only a name until the image states its own revision: the pull checks
# that label and then the cosign signature before `:local` moves. The schema is
# the one thing still bound to a release tag, because a migration cannot be
# rolled back the way an image can.
#
# This script never runs the cutover: until the operator has moved production to
# `bm2`, it only syncs the checkout and leaves v1 alone (the Dockerfile in this
# repository is already the v2 build, so deploying before the cutover would point
# v2 at the v1 schema).
#
# Overridable for rehearsal (T-063): MAJADU_APP_DIR, MAJADU_SERVICE,
# MAJADU_IMAGE, MAJADU_REGISTRY_IMAGE, MAJADU_SERVICE_CMD, MAJADU_SKIP_GIT_SYNC,
# MAJADU_HEALTH_URL, MAJADU_CUTOVER_NETWORK, MAJADU_PULL_ATTEMPTS,
# MAJADU_SIGNATURE_ATTEMPTS.
#
# Before restarting, the migrations shipped in the pulled image are applied and
# verified (`dbtools migrate` + `dbtools verify`, both against MAJADU_OWNER_DSN
# from $APP_DIR/env/majadu-tools.env; the API unit never loads that file).
# `migrate` only runs for a commit a release tag points at; every deploy runs
# `verify`, so a hotfix that changes the schema stops there instead of applying
# it. A failure leaves the running release and the tags untouched. Migrations
# must therefore stay expand/contract: `:prev` has to keep serving on the new
# schema, because that is what the readiness rollback starts.
#
# The schema a release expects is the last migration file in the image, and it
# is recorded in last-release.json next to the image digest. A rollback or an
# audit reads it from there instead of walking db/migrations at the old commit.
#
# After readiness, `scripts/smoke.sh` asserts that `/version` reports the release
# that was just pulled, not just that a process is up.
#
# The ERR trap is installed at the top level, so `set -E` is what carries it into
# functions and command substitutions. Without it a failure inside `service` or
# `wait_ready` exits through `set -e` with no ERROR line, no alert and no
# last-attempt.json.
set -Eeuo pipefail

# The log holds request paths and share codes are bearer credentials, so every
# file these scripts create is private from the first byte instead of waiting for
# the hourly rotation to chmod it.
umask 077

REPO_NAME="${1:-badminton-match}"
REF="${2:-}"

APP_DIR="${MAJADU_APP_DIR:-/srv/qouver/apps/majadu}"
SERVICE="${MAJADU_SERVICE:-majadu-api}"
LOCAL_IMAGE="${MAJADU_IMAGE:-localhost/majadu-api}"
REGISTRY_IMAGE="${MAJADU_REGISTRY_IMAGE:-ghcr.io/hidaydev/badminton-match}"
GITHUB_REPO="${MAJADU_GITHUB_REPO:-hidaydev/badminton-match}"
HEALTH_URL="${MAJADU_HEALTH_URL:-http://127.0.0.1:8080}"
# The database lives on the `qouver` podman network, so a one-shot tool
# container needs the same network the API unit declares.
NETWORK="${MAJADU_CUTOVER_NETWORK:-qouver}"
MONO_DIR="$APP_DIR/monorepo"
ENV_DIR="$APP_DIR/env"
ENV_FILE="$ENV_DIR/majadu-prod.env"
TOOLS_ENV="$ENV_DIR/majadu-tools.env"
STATE_DIR="$APP_DIR/deploy"
LOG="$APP_DIR/logs/deploy.log"
LOCK_FILE="$APP_DIR/.deploy.lock"

STEP="start"
SCHEMA=""
# The alert instance this script starts on failure; deploy-common.sh reads it.
ALERT_UNIT="deploy"
install -d -m 700 "$APP_DIR/logs" "$STATE_DIR"
: >>"$LOG"
chmod 600 "$LOG" 2>/dev/null || true

# Shared helpers: log, json_field, alert, file_mode, service, wait_ready. Both
# deploy paths source the same file (SQ-16); a missing copy is a failed deploy,
# not a reason to fall back to a second implementation.
#
# A fresh host has the checkout before it has the installed copy, and the check
# below used to run first and exit 1, so nothing ever wrote the file and the
# first deploy could not start (measured 2026-11-11). Bootstrap it from the
# checkout instead, but only when that copy parses, and install it atomically so
# a half-written file is never sourced. A host with no checkout yet still fails
# closed: there is no trustworthy source to copy from.
COMMON_LIB="$(cd "$(dirname "$0")" && pwd)/deploy-common.sh"
if [ ! -f "$COMMON_LIB" ]; then
  COMMON_SRC="$MONO_DIR/ops/scripts/deploy-common.sh"
  if [ -f "$COMMON_SRC" ] && bash -n "$COMMON_SRC" 2>/dev/null; then
    if install -m 755 "$COMMON_SRC" "$COMMON_LIB.new.$$" &&
      mv -f "$COMMON_LIB.new.$$" "$COMMON_LIB"; then
      echo "deploy-vps.sh: installed $COMMON_LIB from $COMMON_SRC" >&2
    else
      rm -f "$COMMON_LIB.new.$$"
    fi
  fi
fi
if [ ! -f "$COMMON_LIB" ]; then
  echo "deploy-vps.sh: missing $COMMON_LIB" >&2
  exit 1
fi
# shellcheck source=deploy-common.sh
. "$COMMON_LIB"

require_private_file() {
  local path="$1" mode
  [ -f "$path" ] || return 0
  mode=$(file_mode "$path")
  case "$mode" in
    600|400) ;;
    *) fail "$path must be mode 600 (found $mode)" ;;
  esac
}

# GNU stat and BSD stat disagree on the flag, and both forms are already used
# for the mode above; the owner is checked the same way.
file_owner() {
  stat -Lc '%U' "$1" 2>/dev/null || stat -Lf '%Su' "$1" 2>/dev/null || echo "?"
}

# Every credential file, not only the two the deploy reads by name: a 0644
# alert.env or vercel-token is a read-only host compromise turned into a
# supply-chain one.
require_private_env() {
  local dir="$1" file mode
  [ -d "$dir" ] || return 0
  for file in "$dir"/*; do
    [ -f "$file" ] || continue
    mode=$(file_mode "$file")
    case "$mode" in
      600|400) ;;
      *) fail "$file must be mode 600 (found $mode)" ;;
    esac
  done
}

# One record, one rename. A crash, a full disk or a SIGKILL between two `>`
# redirections used to leave half-written JSON and a version with no digest;
# the temp file is fsynced and renamed in the same directory, so a reader sees
# either the previous record or the new one.
atomic_write() {
  local dest="$1" tmp="$1.tmp.$$"
  cat >"$tmp"
  sync
  mv -f "$tmp" "$dest"
}

# A failed attempt must not erase the record of what is still serving. The
# failure goes to last-attempt.json with the running release's version, schema
# and digest copied in; last-release.json is written only by a successful
# deploy and is the input a rollback or an audit reads.
fail() {
  local message="$1" run_version run_schema run_digest
  log "ERROR: $message (step: $STEP)"
  run_version=$(json_field "$STATE_DIR/last-release.json" version)
  run_schema=$(json_field "$STATE_DIR/last-release.json" schema)
  run_digest=$(json_field "$STATE_DIR/last-release.json" digest)
  : "${run_version:=${VERSION:-unknown}}"
  : "${run_schema:=${SCHEMA:-unknown}}"
  : "${run_digest:=${DIGEST:-unknown}}"
  printf '{"step":"%s","message":"%s","version":"%s","schema":"%s","digest":"%s","at":"%s"}\n' \
    "$STEP" "$message" "$run_version" "$run_schema" "$run_digest" \
    "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" |
    atomic_write "$STATE_DIR/last-attempt.json"
  alert
  exit 1
}

trap 'fail "command failed at line $LINENO"' ERR

# One-shot tool from the image that was just pulled, not from :local: :local may
# still be the previous release until the rotation step runs.
#
# REL-CI-02: every call is bounded. `dbtools migrate` takes
# `pg_advisory_xact_lock`, which waits forever while another session holds it,
# and this runs while holding `.deploy.lock`, so an unbounded call turned one
# wedged lock into a deploy that hung until the next one gave up after 1200 s
# with no line saying why. `timeout` turns that into a named failure at the call
# site instead.
TOOL_TIMEOUT="${MAJADU_TOOL_TIMEOUT:-900}"

# REL-CI-08: the owner DSN never becomes a command-line argument. It carries full
# DDL rights, and `podman run -e MAJADU_PG_DSN="$dsn"` expanded it into podman's
# argv, where any user on the host can read it from `ps` or
# /proc/<pid>/cmdline for the length of a migration. Two facts make the fix
# small: `dbtools` reads the DSN from its environment (`getEnv` in
# shared/platform-lib/cli.nim:25), and `podman run -e VAR` with no `=value`
# copies VAR from podman's own environment. So the value is set as an
# environment prefix on the command and podman is told only the *name*. The
# value is in the deploy process's environment (readable by its own uid) and
# never in argv (readable by every user on the host).
run_tool() {
  local entry="$1" dsn="$2"
  shift 2
  MAJADU_PG_DSN="$dsn" \
    timeout --signal=TERM --kill-after=30 "$TOOL_TIMEOUT" \
    podman run --rm --network "$NETWORK" -e MAJADU_PG_DSN \
    --entrypoint "$entry" "$PULLED_ID" "$@"
}

# 124 is `timeout`'s own exit code for "the command ran out of time". It is
# reported as its own sentence, because "the migration did not finish in 900 s"
# (a lock held elsewhere, or a long DDL) reads differently from "the migration
# failed", and the operator's next move differs.
tool_timed_out() {
  local what="$1" status="$2"
  if [ "$status" -eq 124 ] || [ "$status" -eq 137 ]; then
    fail "$what did not finish within ${TOOL_TIMEOUT}s and was stopped; $SHORT is not deployed and the running release was left alone (a lock held by another session, or a migration this schema cannot run inside ${TOOL_TIMEOUT}s)"
  fi
}

# Fail closed: anything that is not a push to main must not deploy. An empty ref
# takes this branch too, which is why the literal comparison is used.
if [ "$REF" != "refs/heads/main" ]; then
  echo "deploy ignored: ref '${REF:-<empty>}' is not refs/heads/main"
  exit 0
fi

if [ "$REPO_NAME" != "badminton-match" ]; then
  echo "deploy ignored: repository '$REPO_NAME' is not badminton-match"
  exit 0
fi

log "deploy trigger for $REPO_NAME"

# ---------------------------------------------------------------------------
# Concurrency: wait up to 15 minutes for the running deploy, never silently drop
# a release.
# ---------------------------------------------------------------------------
# REL-CI-01: the lock is taken before the checkout, not after it. Two deliveries
# that land close together used to run `git reset --hard` concurrently, so the
# second one could move the tree between the first one's `git rev-parse` and its
# read of VERSION and db/migrations; the first deploy then recorded a revision
# from A next to a schema from B. Everything below this point reads one tree that
# no other deploy can move.
#
# BM-07: one value, used by both the wait and the line that reports it. The two
# were 1200 and 900, so a timeout claimed a shorter wait than it performed.
DEPLOY_LOCK_WAIT=1200
# The self re-exec below replaces this process with the newer copy of this
# script, and fd 9 survives that `exec` with the lock still attached to the open
# file description. Re-opening and re-flocking the same file in the new process
# would block against the lock it inherited, so the re-exec is told the lock is
# already held and skips the acquisition. The lock therefore spans A -> B
# without a gap: a second delivery waits on the same flock the whole time.
if [ "${MAJADU_DEPLOY_LOCK_HELD:-0}" != "1" ]; then
  exec 9>"$LOCK_FILE"
  if ! flock -w "$DEPLOY_LOCK_WAIT" 9; then
    log "another deploy still holds the lock after ${DEPLOY_LOCK_WAIT}s; giving up"
    exit 1
  fi
  MAJADU_DEPLOY_LOCK_HELD=1
  export MAJADU_DEPLOY_LOCK_HELD
fi

# ---------------------------------------------------------------------------
# Checkout: fetch + reset survives a force-push; the old revision is kept only
# long enough to know what changed.
# ---------------------------------------------------------------------------
if [ "${MAJADU_SKIP_GIT_SYNC:-0}" != "1" ]; then
  STEP="git-sync"
  if [ -d "$MONO_DIR/.git" ]; then
    cd "$MONO_DIR"
    git fetch origin main >>"$LOG" 2>&1
    git reset --hard origin/main >>"$LOG" 2>&1
    NEW_REV=$(git rev-parse HEAD)
  else
    git clone "https://github.com/$GITHUB_REPO.git" "$MONO_DIR" >>"$LOG" 2>&1
    cd "$MONO_DIR"
    git checkout -B main origin/main >>"$LOG" 2>&1
    NEW_REV=$(git rev-parse HEAD)
  fi
  # `umask 077` at the top of this script makes every file git just rewrote mode
  # 600. The image copies db/ with those modes and the container runs as uid
  # 10001, so the migration runner cannot read the schema it is handed; the RC
  # deploy died on exactly this at 0037 on 2026-11-11, and production carries the
  # same latent bug. Restore the read bits before anything reads the checkout.
  chmod -R a+rX "$MONO_DIR/db" ||
    fail "cannot make $MONO_DIR/db readable by the container user"
else
  cd "$MONO_DIR"
  NEW_REV=$(git rev-parse HEAD)
fi

# ---------------------------------------------------------------------------
# Self re-exec: a push that changes this script must deploy with the new logic
# on that same push. The lock was taken above, before the checkout, and it is
# handed to the new process through MAJADU_DEPLOY_LOCK_HELD rather than
# re-acquired (see the comment on the lock block).
# ---------------------------------------------------------------------------
SELF="$APP_DIR/scripts/deploy-vps.sh"
REPO_SCRIPT="$MONO_DIR/ops/scripts/deploy-vps.sh"
if [ "${MAJADU_SKIP_GIT_SYNC:-0}" != "1" ] && [ -f "$REPO_SCRIPT" ] && ! cmp -s "$REPO_SCRIPT" "$SELF"; then
  TMP="$SELF.new.$$"
  if cp -f "$REPO_SCRIPT" "$TMP" && bash -n "$TMP" && chmod 755 "$TMP"; then
    mv -f "$TMP" "$SELF"
    # The new script sources deploy-common.sh from its own directory, so the
    # library has to move with it before the re-exec, not at the later
    # script-sync step. A syntax check here would not prove the library is
    # usable, so a missing file stops the deploy instead of falling back.
    REPO_LIB="$MONO_DIR/ops/scripts/deploy-common.sh"
    SELF_LIB="$(dirname "$SELF")/deploy-common.sh"
    [ -f "$REPO_LIB" ] ||
      fail "$REPO_LIB is missing from the checkout; cannot install the shared deploy library"
    if ! cmp -s "$REPO_LIB" "$SELF_LIB"; then
      install -m 755 "$REPO_LIB" "$SELF_LIB"
    fi
    log "deploy script updated from the repository; re-executing"
    exec "$SELF" "$REPO_NAME" "$REF"
  fi
  rm -f "$TMP"
  log "WARNING: repository deploy script did not pass bash -n; keeping the current one"
fi

# ---------------------------------------------------------------------------
# Cutover gate: production keeps the v1 database until the operator runs
# cutover.sh. The prod env file is the switch, not a marker file: while its DSN
# still names `bm`, this repository's image (already v2) must not run there.
# ---------------------------------------------------------------------------
STEP="cutover-gate"
# A missing env file is not "the cutover has not happened": it means the deploy
# cannot tell which database it is about to serve, so it fails instead of
# reporting success.
[ -f "$ENV_FILE" ] || fail "prod env file $ENV_FILE is missing"
PROD_DSN=$(sed -n 's/^MAJADU_PG_DSN=//p' "$ENV_FILE" | tail -1)
case "$PROD_DSN" in
  */bm2|*/bm2\?*|*/bm2\"*) ;;
  *)
    log "production does not point at bm2 yet: cutover has not happened, nothing to deploy"
    exit 0
    ;;
esac

# The cutover gate exited 0 on a pre-cutover host, so everything below only
# applies once production points at bm2. The tool file holds the owner DSN the
# migrate step needs; check it before the digest and the image pull so a host
# that never created it fails fast instead of after pulling a release it cannot
# migrate.
[ -f "$TOOLS_ENV" ] || fail "tool env file $TOOLS_ENV is missing; copy ops/env/prod-tools.env.example"

# This file is the API unit's EnvironmentFile. A leftover owner, ETL or audit
# DSN from the single-file layout would be handed to the public process, so the
# deploy stops and names the line instead of starting a container with it.
# systemd skips leading whitespace, allows whitespace around `=`, and accepts an
# `export` prefix, so the match has to see those forms; comments do not match.
STEP="env-split"
for key in MAJADU_OWNER_DSN MAJADU_ETL_DSN MAJADU_ETL_SOURCE_DSN MAJADU_BACKUP_DSN_BM2 \
  MAJADU_CUTOVER_RESTORE_DSN MAJADU_AUDIT_DSN; do
  if hit=$(grep -Ein "^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*=" "$ENV_FILE"); then
    fail "$ENV_FILE:${hit%%:*} must not contain $key; move it to $TOOLS_ENV"
  fi
done

# The directory is the first half of the promise: a 700 directory hides the
# credential file names from every other host user, while a 755 one leaks the
# inventory and still passes a per-file mode check. Only the deploy user writes
# here, so a file copied in with sudo is fixed by hand, not chmod-ed from the
# deploy.
OWNER=$(file_owner "$ENV_DIR")
[ "$OWNER" = "$(id -un)" ] ||
  fail "$ENV_DIR is owned by $OWNER, not the deploy user $(id -un)"
chmod 700 "$ENV_DIR"

# The one-shot job units (ingest, janitor, snapshot) load this file as their
# only --env-file, so the application DSN has to live in it. A tools file with
# just the owner role installs timers that fail on every tick.
if ! grep -Eq "^[[:space:]]*(export[[:space:]]+)?MAJADU_PG_DSN[[:space:]]*=" "$TOOLS_ENV"; then
  fail "$TOOLS_ENV must define MAJADU_PG_DSN for the job units (ingest, janitor, snapshot)"
fi

# The split is symmetric: a tool container serves no request, so a share-code
# keyring or the OIDC client secret in this file would hand the crown jewels to
# the process with the widest runtime rights.
for key in SHARE_CODE_KEYS OIDC_CLIENT_SECRET; do
  if hit=$(grep -Ein "^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*=" "$TOOLS_ENV"); then
    fail "$TOOLS_ENV:${hit%%:*} must not contain $key; it belongs in $ENV_FILE"
  fi
done

VERSION=$(tr -d '[:space:]' <"$MONO_DIR/VERSION")
[ -n "$VERSION" ] || fail "VERSION is empty"
SHORT=$(printf '%.7s' "$NEW_REV")
TARGET_IMAGE="$REGISTRY_IMAGE:sha-$SHORT"

# The decision is the commit, not VERSION: a hotfix that lands on main without a
# version bump still has to deploy, and the image published for that commit is
# the one that runs. A commit that also carries a release tag is what lets the
# schema step below migrate.
#
# The state file records intent, not observed state: a host rebuilt from a
# snapshot, a `podman image prune` or a deleted tag leaves it saying a commit is
# live when nothing serves it. The short-circuit is only taken when the image
# exists, the container runs and the container carries this commit's revision
# label, which is the label the image job stamps at build time.
container_running() {
  [ "$(podman inspect --format '{{.State.Running}}' "$SERVICE" 2>/dev/null || true)" = "true" ]
}

container_revision() {
  podman inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' \
    "$SERVICE" 2>/dev/null || true
}

DEPLOYED=""
[ -f "$STATE_DIR/deployed-rev" ] && DEPLOYED=$(tr -d '[:space:]' <"$STATE_DIR/deployed-rev")
if [ "$DEPLOYED" = "$NEW_REV" ]; then
  if ! podman image exists "$LOCAL_IMAGE:local"; then
    log "$SHORT is recorded as live but $LOCAL_IMAGE:local is missing; deploying $NEW_REV again"
  elif ! container_running; then
    log "$SHORT is recorded as live but container $SERVICE is not running; deploying $NEW_REV again"
  elif [ "$(container_revision)" != "$NEW_REV" ]; then
    log "$SHORT is recorded as live but $SERVICE does not carry revision $NEW_REV; deploying again"
  else
    LOCAL_DIGEST="$(podman image inspect --format '{{.Digest}}' "$LOCAL_IMAGE:local" 2>/dev/null || true)"
    printf '%s\n' "$NEW_REV" | atomic_write "$APP_DIR/.deployed_rev"
    if [ -n "$LOCAL_DIGEST" ]; then
      printf '%s %s\n' "$NEW_REV" "$LOCAL_DIGEST" | atomic_write "$APP_DIR/.deployed_image"
    fi
    log "commit $SHORT is already live; nothing to do"
    exit 0
  fi
fi

# ---------------------------------------------------------------------------
# The image for this commit. `ci.yml` builds ghcr.io/<repo>:sha-<7> on every push
# to main and signs that digest with the release key, so the commit the webhook
# names is the commit that runs, released or not. The tag is only a name until
# the image states its own revision, so the label check below is what makes it
# binding, and the signature is what makes it this repository's build.
# ---------------------------------------------------------------------------
STEP="registry-login"
TOKEN_FILE="$APP_DIR/env/ghcr-token"
require_private_file "$ENV_FILE"
# The owner and ETL DSNs are for the deploy and cutover tools, not for the API
# unit. They live next to the API env in a second file that the unit never
# loads, and that file too must stay private.
require_private_file "$TOOLS_ENV"
require_private_file "$TOKEN_FILE"
require_private_env "$APP_DIR/env"
if [ -f "$TOKEN_FILE" ]; then
  podman login ghcr.io -u "${MAJADU_GHCR_USER:-hidaydev}" --password-stdin \
    <"$TOKEN_FILE" >>"$LOG" 2>&1 || fail "podman login ghcr.io failed"
else
  log "no GHCR token file; using the existing podman credentials"
fi

STEP="pull"
# A failed pull is a failed deploy. Falling back to :prev used to keep the old
# image running while the state files below recorded the release as deployed,
# and the version check then skipped every later push for that version. The
# service is left on :local instead, and the state files are not written.
#
# The push reaches the host before the image job has finished building, so a tag
# that is not in the registry yet is waited for rather than failed: the running
# container keeps serving through the window. The image is now published only
# after the gate, so the window has to cover gate + queue + build: 45 x 20s = 15
# minutes.
PULL_OUT=$(mktemp)
PULLED_ID=""
PULL_ATTEMPTS="${MAJADU_PULL_ATTEMPTS:-45}"
PULL_TRY=0
while [ "$PULL_TRY" -lt "$PULL_ATTEMPTS" ]; do
  PULL_TRY=$((PULL_TRY + 1))
  if podman pull "$TARGET_IMAGE" >"$PULL_OUT" 2>&1; then
    PULLED_ID=$(podman image inspect --format '{{.Id}}' "$TARGET_IMAGE")
    break
  fi
  # A missing tag means the build is still running; anything else (auth, network)
  # is a failed deploy and waiting will not fix it.
  if ! grep -qiE 'manifest unknown|no such manifest|manifest for .* not found|name unknown' "$PULL_OUT"; then
    TAIL_OUT=$(tail -3 "$PULL_OUT" 2>/dev/null || true)
    rm -f "$PULL_OUT"
    log "ERROR: could not pull $TARGET_IMAGE: $TAIL_OUT; $SHORT is not deployed and :local was left untouched (step: $STEP)"
    alert
    exit 1
  fi
  log "$TARGET_IMAGE is not in the registry yet; the image job is still building (attempt $PULL_TRY of $PULL_ATTEMPTS)"
  sleep 20
done
rm -f "$PULL_OUT"
if [ -z "$PULLED_ID" ]; then
  log "ERROR: $TARGET_IMAGE never appeared in the registry; $SHORT is not deployed and :local was left untouched (step: $STEP)"
  alert
  exit 1
fi
log "pulled $TARGET_IMAGE"

# The tag is a file name until the image states its own commit: an image built
# from another commit is a failed deploy, not a deploy of what the tag says.
STEP="verify-revision"
IMAGE_REV=$(podman image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' \
  "$PULLED_ID" 2>/dev/null || true)
if [ "$IMAGE_REV" != "$NEW_REV" ]; then
  fail "image $TARGET_IMAGE carries revision '${IMAGE_REV:-<none>}', not $NEW_REV; :local was left untouched"
fi

# The revision label binds the tag to a commit; only the signature binds the
# image to this repository's build job. The public key is installed next to the
# env files, and a missing cosign is a failed deploy rather than a skipped check.
#
# The image job pushes the tag and signs the digest in two steps, so a deploy
# that pulls in between gets an image that is real and not signed yet: on
# 2026-11-16 that failed the deploy 3 seconds after the pull and left production
# on the previous commit until it was re-run by hand. Only that answer is
# waited for; a wrong key, a tampered digest or any other error fails on the
# first attempt, because waiting cannot fix those. 18 x 10s = 3 minutes, which
# is well inside the pull window the build already gets.
STEP="verify-signature"
COSIGN_PUB="$APP_DIR/env/cosign.pub"
[ -f "$COSIGN_PUB" ] ||
  fail "release signature key $COSIGN_PUB is missing; cannot verify $TARGET_IMAGE"
require_private_file "$COSIGN_PUB"
command -v cosign >/dev/null 2>&1 ||
  fail "cosign is required to verify $TARGET_IMAGE"
SIGN_OUT=$(mktemp)
SIGN_ATTEMPTS="${MAJADU_SIGNATURE_ATTEMPTS:-18}"
SIGN_TRY=0
SIGNED=""
while [ "$SIGN_TRY" -lt "$SIGN_ATTEMPTS" ]; do
  SIGN_TRY=$((SIGN_TRY + 1))
  if cosign verify --key "$COSIGN_PUB" "$TARGET_IMAGE" >"$SIGN_OUT" 2>&1; then
    SIGNED=1
    break
  fi
  if ! grep -qiE 'no signatures found|no matching signatures|signature not found' "$SIGN_OUT"; then
    break
  fi
  log "$TARGET_IMAGE is not signed yet; the image job is still signing it (attempt $SIGN_TRY of $SIGN_ATTEMPTS)"
  sleep 10
done
cat "$SIGN_OUT" >>"$LOG" 2>/dev/null || true
rm -f "$SIGN_OUT"
[ -n "$SIGNED" ] ||
  fail "cosign verify failed for $TARGET_IMAGE"
DIGEST=$(podman image inspect --format '{{.Digest}}' "$PULLED_ID" 2>/dev/null || true)
[ -n "$DIGEST" ] || DIGEST="unknown"
log "image $TARGET_IMAGE verified at revision $IMAGE_REV"


# ---------------------------------------------------------------------------
# Schema first, service second. The image carries db/migrations, db/seeds and
# dbtools, so the deploy that is about to run also migrates the database.
# `migrate` is a single transaction with an advisory lock; `seed` then lands the
# config registry the image expects, before `verify` reads the ledger back and
# proves it matches the committed files. Either failure aborts here, while
# :local and :prev still point at the release that is running. The owner DSN is
# required because DDL needs bm2_owner, not the application role. No
# --allow-contract: a migration marked `-- contract` is refused here and applied
# by hand one release later, so a deploy can never be the step that removes the
# old shape.
#
# `migrate` is the one step still bound to a release: `./task release` pushes the
# signed tag and only then main, so a released commit carries a tag here. A
# hotfix pushed straight to main gets the image and the container, and `verify`
# below refuses it if it brought a migration, which is the case that has to be
# released instead of applied by a hotfix.
# ---------------------------------------------------------------------------
# The previous release's schema is read before `migrate`: a later failure writes
# last-attempt.json and leaves last-release.json as the record of what runs.
PREV_SCHEMA=$(sed -n 's/.*"schema":"\([^"]*\)".*/\1/p' \
  "$STATE_DIR/last-release.json" 2>/dev/null | tail -1 || true)
[ -n "$PREV_SCHEMA" ] || PREV_SCHEMA="unknown"
STEP="release-gate"
# Annotated tags carry both `refs/tags/vX` (the tag object) and `refs/tags/vX^{}`
# (the commit), so the peeled name is stripped before the sha is compared.
RELEASE_TAG=$(git -C "$MONO_DIR" ls-remote --tags origin 2>/dev/null |
  awk -v rev="$NEW_REV" '{
    name = $2
    sub(/\^\{\}$/, "", name)
    sub("refs/tags/", "", name)
    if ($1 == rev && name ~ /^v[0-9]/) print name
  }' | head -1 || true)
OWNER_DSN=$(sed -n 's/^MAJADU_OWNER_DSN=//p' "$TOOLS_ENV" | tail -1)
if [ -z "$OWNER_DSN" ]; then
  fail "MAJADU_OWNER_DSN is missing from $TOOLS_ENV; cannot migrate"
fi
if [ -n "$RELEASE_TAG" ]; then
  log "commit $SHORT carries release $RELEASE_TAG; applying migrations"
  STEP="migrate"
  tool_status=0
  run_tool /usr/local/bin/dbtools "$OWNER_DSN" \
    migrate --dir /app/db/migrations >>"$LOG" 2>&1 || tool_status=$?
  tool_timed_out "dbtools migrate" "$tool_status"
  if [ "$tool_status" -ne 0 ]; then
    fail "dbtools migrate failed; $SHORT is not deployed and the running release was left alone"
  fi
  # DB-06: a registry key with no seeded row boots into a container that cannot
  # answer, and the RC path has seeded since it was written. The seed files are
  # idempotent upserts, so running them on every release deploy is what keeps the
  # database and the image's config registry in step. It runs between `migrate`
  # and `verify` so the schema, the rows the schema needs and the ledger are one
  # ordered release step: a missing seed aborts before the deploy claims the
  # database is at the committed schema.
  STEP="seed"
  tool_status=0
  run_tool /usr/local/bin/dbtools "$OWNER_DSN" \
    seed --dir /app/db/seeds >>"$LOG" 2>&1 || tool_status=$?
  tool_timed_out "dbtools seed" "$tool_status"
  if [ "$tool_status" -ne 0 ]; then
    fail "dbtools seed failed; $SHORT is not deployed and the running release was left alone"
  fi
  log "applied the seed files"
else
  log "commit $SHORT carries no release tag; the schema is verified, not migrated"
fi
STEP="verify-schema"
tool_status=0
run_tool /usr/local/bin/dbtools "$OWNER_DSN" \
  verify --dir /app/db/migrations >>"$LOG" 2>&1 || tool_status=$?
tool_timed_out "dbtools verify" "$tool_status"
if [ "$tool_status" -ne 0 ]; then
  fail "dbtools verify failed; the database is not at the schema of $SHORT, so $SHORT is not deployed (a commit that adds a migration needs a release: ./task release)"
fi
# The last migration file is the schema this release expects. An empty name is
# not a version: without it the release record cannot say which schema the image
# needs, so the deploy stops instead of writing metadata that a later rollback
# or audit would have to guess at.
SCHEMA_FILE=$(ls "$MONO_DIR"/db/migrations/*.sql 2>/dev/null | tail -1 || true)
if [ -z "$SCHEMA_FILE" ] || [ ! -f "$SCHEMA_FILE" ]; then
  fail "cannot name the schema version: no migration file in $MONO_DIR/db/migrations"
fi
SCHEMA=$(basename "$SCHEMA_FILE" .sql)
log "schema verified at $SCHEMA"

STEP="rotate"
CURRENT_ID=""
if podman image exists "$LOCAL_IMAGE:local"; then
  CURRENT_ID=$(podman image inspect --format '{{.Id}}' "$LOCAL_IMAGE:local")
fi
# A redeploy of the same image must not rotate :prev onto the image it is meant
# to replace.
if [ "$PULLED_ID" != "$CURRENT_ID" ] && [ -n "$CURRENT_ID" ]; then
  podman tag "$LOCAL_IMAGE:local" "$LOCAL_IMAGE:prev"
fi
podman tag "$PULLED_ID" "$LOCAL_IMAGE:local"
# REL-CI-05: the pull leaves a `ghcr.io/...:sha-<7>` name behind, and
# `podman image prune -f` below only drops images with no name at all, so every
# deploy added one full API image to the volume. Retention is :local and :prev.
#
# The form matters: `untag <id> <name>`, never `untag <name>`. On podman 5.8.5
# `untag <name>` drops the image from the store once it holds no names, and the
# probe on qouver1 (2026-11-21) showed the `:local` created milliseconds earlier
# going with it. The unit then crash-looped on "localhost/majadu-api:local:
# image not known", systemd latched into "start request repeated too quickly",
# and the rollback below could not restart it either, so production stayed down
# until it was started by hand.
podman untag "$PULLED_ID" "$TARGET_IMAGE" 2>/dev/null || true
if ! podman image exists "$LOCAL_IMAGE:local"; then
  fail "the :local tag did not survive the rotation; refusing to restart onto a missing image"
fi

# ---------------------------------------------------------------------------
# Units come from the repository, not from whatever was left on the VPS.
# ---------------------------------------------------------------------------
STEP="sync-units"
# Quadlet reads .container files; services and timers are plain user units.
# Timers are installed but never enabled here: enabling is the operator's step
# in docs/ops/cutover.md, so a deploy cannot start a timer the runbook has not
# cleared yet.
for kind in container service timer; do
  if [ "$kind" = "container" ]; then
    UNIT_DEST="$HOME/.config/containers/systemd"
  else
    UNIT_DEST="$HOME/.config/systemd/user"
  fi
  mkdir -p "$UNIT_DEST"
  for SRC in "$MONO_DIR"/ops/systemd/*."$kind"; do
    [ -f "$SRC" ] || continue
    NAME=$(basename "$SRC")
    if ! cmp -s "$SRC" "$UNIT_DEST/$NAME"; then
      [ -f "$UNIT_DEST/$NAME" ] && cp -f "$UNIT_DEST/$NAME" "$UNIT_DEST/$NAME.bak"
      install -m 644 "$SRC" "$UNIT_DEST/$NAME"
      log "unit $NAME updated from the repository"
    fi
  done
done
# The units are on disk; a reload failure would leave systemd running the old
# ones, so report it instead of hiding it.
if ! reload_out=$(service daemon-reload 2>&1); then
  log "WARNING: daemon-reload failed: $reload_out"
fi

# ---------------------------------------------------------------------------
# Operator scripts come from the repository too: cutover.sh calls backup.sh,
# restore.sh and smoke.sh from $APP_DIR/scripts/, so a fix that only lands in
# the checkout never reaches the VPS. Each file is syntax-checked before the
# move, and the swap is a rename, so a script is never half-written in place.
# ---------------------------------------------------------------------------
STEP="sync-scripts"
SCRIPTS_DIR="$APP_DIR/scripts"
mkdir -p "$SCRIPTS_DIR"
for SRC in "$MONO_DIR"/ops/scripts/*.sh; do
  [ -f "$SRC" ] || continue
  NAME=$(basename "$SRC")
  if cmp -s "$SRC" "$SCRIPTS_DIR/$NAME"; then
    continue
  fi
  # `sh -n` is the first gate. These scripts use `#!/usr/bin/env bash` and
  # arrays/local, which dash rejects even though they are valid for the shebang
  # interpreter, so bash is the fallback for a bash shebang. Neither passing
  # means nothing is moved.
  if ! sh -n "$SRC" 2>/dev/null; then
    if ! head -n 1 "$SRC" | grep -q 'bash' || ! bash -n "$SRC" 2>/dev/null; then
      fail "$NAME does not pass a syntax check"
    fi
  fi
  TMP="$SCRIPTS_DIR/$NAME.new.$$"
  install -m 755 "$SRC" "$TMP"
  mv -f "$TMP" "$SCRIPTS_DIR/$NAME"
  log "script $NAME updated from the repository"
done

STEP="restart"
# Rule 8 (restart-guard v1.1): a non-zero restart is a warning, never the end of
# the deploy. Here the ERR trap calls fail(), which alerts and exits without
# rolling back, so an unguarded restart left :local on an image that never
# became ready and the readiness gate never ran.
#
# `reset-failed` first: after five failed starts systemd refuses a plain `start`
# with "start request repeated too quickly" until the unit is reset. The crash
# loop that follows a bad image therefore latched the unit, and both this
# restart and the rollback below could not bring it back (2026-11-21).
service reset-failed "$SERVICE" >>"$LOG" 2>&1 \
  || log "WARNING: reset-failed $SERVICE returned non-zero; starting anyway"
service restart "$SERVICE" >>"$LOG" 2>&1 \
  || log "WARNING: restart $SERVICE returned non-zero; unit may be crash-looping, checking the readiness gate anyway"

STEP="readiness"
if ! wait_ready; then
  log "readiness gate failed; rolling back to :prev: schema $PREV_SCHEMA -> $SCHEMA (the schema is not rolled back, so :prev must still serve $SCHEMA)"
  if podman image exists "$LOCAL_IMAGE:prev"; then
    podman tag "$LOCAL_IMAGE:prev" "$LOCAL_IMAGE:local"
    # Same rule for the restore restart: it must not abort before the readiness
    # check below and the alert inside fail(); a failure here is logged instead.
    service reset-failed "$SERVICE" >>"$LOG" 2>&1 || true
    service restart "$SERVICE" >>"$LOG" 2>&1 \
      || log "WARNING: ROLLBACK restart $SERVICE returned non-zero; unit may be crash-looping, checking readiness anyway"
    if wait_ready; then
      log "rolled back: :prev answers /readyz"
    else
      log "ERROR: rollback did not become ready either"
    fi
  else
    log "ERROR: no :prev image to roll back to"
  fi
  fail "readiness gate failed for v$VERSION"
fi

STEP="smoke"
# `/readyz` only proves the process is willing to serve. The smoke test proves
# the thing that was released is the thing answering: `/version` must report
# $VERSION, because a stale container that passed readiness would otherwise be
# recorded as this release.
if ! "$SCRIPTS_DIR/smoke.sh" "$HEALTH_URL" "$VERSION" >>"$LOG" 2>&1; then
  fail "smoke test failed for v$VERSION; see $LOG (the release is not recorded, so the next push retries it)"
fi

STEP="verify-image"
CONTAINER_IMAGE=$(podman inspect --format '{{.Image}}' "$SERVICE" 2>/dev/null || true)
LOCAL_ID=$(podman image inspect --format '{{.Id}}' "$LOCAL_IMAGE:local")
if [ -n "$CONTAINER_IMAGE" ] && [ "$CONTAINER_IMAGE" != "$LOCAL_ID" ]; then
  fail "container is not running the :local image"
fi
CONTAINER_REV=$(podman inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$SERVICE" 2>/dev/null || true)
if [ "$CONTAINER_REV" != "$NEW_REV" ]; then
  fail "container revision '$CONTAINER_REV' is not $NEW_REV"
fi

printf '%s\n' "$VERSION" | atomic_write "$STATE_DIR/deployed-version"
printf '%s\n' "$NEW_REV" | atomic_write "$STATE_DIR/deployed-rev"
# Host-wide readers (deploy-drift-watch, tg-bot, alert-notify) look for
# .deployed_rev at the app root, same as every other app. Keep both paths.
printf '%s\n' "$NEW_REV" | atomic_write "$APP_DIR/.deployed_rev"
printf '%s %s\n' "$NEW_REV" "$DIGEST" | atomic_write "$APP_DIR/.deployed_image"
# release-rollback.sh needs the previous release's identity after this record is
# replaced; the image label is not guaranteed to carry it.
if [ -f "$STATE_DIR/last-release.json" ]; then
  cp -f "$STATE_DIR/last-release.json" "$STATE_DIR/last-release.json.prev"
fi
printf '{"version":"%s","commit":"%s","digest":"%s","schema":"%s","at":"%s"}\n' \
  "$VERSION" "$NEW_REV" "$DIGEST" "$SCHEMA" "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" |
  atomic_write "$STATE_DIR/last-release.json"

# Retention: :local and :prev stay tagged, :v1-final is never touched, and
# everything the rotation left untagged goes away.
STEP="prune"
podman image prune -f >>"$LOG" 2>&1 || true

log "deployed $SHORT (v$VERSION, $DIGEST)"
