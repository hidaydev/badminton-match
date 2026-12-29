#!/usr/bin/env bash
# Install the repository's webhook definition on the host without destroying the
# secret it already holds.
#
#   ./ops/scripts/install-webhook.sh            # merge the routing into the host file
#   ./ops/scripts/install-webhook.sh --check    # report drift, change nothing
#
# The live file is /srv/qouver/config/webhook.json (mode 600). It carries the
# HMAC secret, which must never enter the repository, so this script replaces
# only `execute-command` and `command-working-directory`. The repository copy
# carries a placeholder secret, so the host file is never created from it: both
# modes refuse while the placeholder is still present.
#
# Env: MAJADU_APP_DIR, MAJADU_WEBHOOK_CONFIG.
set -Eeuo pipefail

APP_DIR="${MAJADU_APP_DIR:-/srv/qouver/apps/majadu}"
TARGET="${MAJADU_WEBHOOK_CONFIG:-/srv/qouver/config/webhook.json}"
DISPATCH="$APP_DIR/scripts/deploy-dispatch.sh"
EXPECT_DIR="$APP_DIR"
MODE="install"

case "${1:-}" in
  "") ;;
  --check) MODE="check" ;;
  -h|--help)
    sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  *) printf 'install-webhook: unknown argument %s\n' "$1" >&2; exit 2 ;;
esac

log() { printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }

# The template ships a placeholder HMAC secret. A file that still carries it
# accepts requests signed with a value the repository publishes, so neither a
# check nor an install may pass while it is there.
refuse_placeholder() {
  if grep -Eq '"secret"[[:space:]]*:[[:space:]]*"YOUR_[A-Z0-9_]*"' "$1"; then
    printf 'install-webhook: %s still carries the placeholder HMAC secret; set the real secret first\n' "$1" >&2
    exit 1
  fi
}

if [ ! -f "$TARGET" ]; then
  if [ "$MODE" = "check" ]; then
    log "webhook: $TARGET is missing"
    exit 1
  fi
  # Installing the template would write the placeholder into place, so the file
  # has to be created by hand with the real HMAC secret.
  printf 'install-webhook: %s is missing; create it with the real HMAC secret, the template only has the placeholder\n' "$TARGET" >&2
  exit 1
fi

refuse_placeholder "$TARGET"

grep -q '"execute-command"' "$TARGET" ||
  { printf 'install-webhook: %s has no execute-command; refusing to replace it\n' "$TARGET" >&2; exit 1; }

current=$(sed -n 's/.*"execute-command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$TARGET" | head -1)
if [ "$MODE" = "check" ]; then
  if [ "$current" = "$DISPATCH" ]; then
    log "webhook: $TARGET already routes to $DISPATCH"
    exit 0
  fi
  log "webhook: $TARGET routes to '${current:-<none>}', expected $DISPATCH"
  exit 1
fi

escaped_dispatch=$(printf '%s' "$DISPATCH" | sed 's/[&|\\]/\\&/g')
escaped_dir=$(printf '%s' "$EXPECT_DIR" | sed 's/[&|\\]/\\&/g')
tmp=$(mktemp "${TMPDIR:-/tmp}/majadu-webhook.XXXXXX")
trap 'rm -f "$tmp"' EXIT

sed -e "s|\"execute-command\":[[:space:]]*\"[^\"]*\"|\"execute-command\": \"$escaped_dispatch\"|" \
    -e "s|\"command-working-directory\":[[:space:]]*\"[^\"]*\"|\"command-working-directory\": \"$escaped_dir\"|" \
    "$TARGET" >"$tmp"

if cmp -s "$tmp" "$TARGET"; then
  log "webhook: $TARGET already routes to $DISPATCH"
  exit 0
fi

install -m 600 "$tmp" "$TARGET"
log "webhook: $TARGET now routes to $DISPATCH"
log "webhook: restart the daemon for the change to take effect: systemctl --user restart webhook"
