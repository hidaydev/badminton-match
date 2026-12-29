#!/bin/sh
# SQ-01: a second, quiet `nim check` pass for the finding classes the fast gate
# hides. `nim_check` in lib.sh runs with `--hints:off` so its output stays
# readable, but `XDeclaredButNotUsed` is a hint: dead code was invisible by
# construction. This pass keeps only the defect classes and fails on anything
# the reviewed allowlist does not name.
#
# F-163: the compiler never flags an export, because a `*` keeps the name live
# for every importer. The exported pass after the compiler pass counts each
# exported routine, type and const across the tracked Nim files and fails at a
# count of 1, which is the declaration alone.
#
# The allowlist is `tools/archcheck/allowlist_deadcode.txt`, one `path:name` per
# line, with a reason above it.
. "$(dirname "$0")/lib.sh"

require_cmd nim
require_cmd mktemp

categories='XDeclaredButNotUsed|UnusedImport|ShadowIdent|CaseTransition|UserWarning'
allowlist="$REPO_ROOT/tools/archcheck/allowlist_deadcode.txt"

log=$(mktemp "${TMPDIR:-/tmp}/majadu-hint.XXXXXX")
bad=0
for entry in "$(api_entrypoint)" "$REPO_ROOT"/tools/*/main.nim; do
  code=0
  nim check --hints:on --warnings:on --nimcache:"$NIMCACHE_CHECK" \
    "$entry" >"$log" 2>&1 || code=$?
  if [ "$code" -ne 0 ]; then
    cat "$log" >&2
    rm -f "$log"
    fail "deadcode: nim check failed for ${entry#"$REPO_ROOT"/}"
  fi
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    file=$(printf '%s' "$line" | sed 's/(.*//')
    name=$(printf '%s' "$line" | sed -n "s/.*'\([^']*\)'.*/\1/p" | head -1)
    key="${file#"$REPO_ROOT"/}:$name"
    if [ -f "$allowlist" ] && grep -Fxq "$key" "$allowlist"; then
      printf 'deadcode: allowed %s\n' "$key"
    else
      printf 'deadcode: %s\n' "$line" >&2
      bad=$((bad + 1))
    fi
  done <<EOF
$(grep -E "\[($categories)\]" "$log" || true)
EOF
done
rm -f "$log"

# F-163: one awk pass over every tracked Nim file. It records each exported
# routine, type and const, counts every identifier token in the tree (comment
# lines skipped; the match folds case and underscores, as Nim's identifiers do.
# Folding only raises a count, so a used name is never flagged), and prints the
# declarations whose name occurs once.
# Operators in backquotes are not listed: the compiler calls them by syntax.
exported_awk='
function norm(s) {
  s = tolower(s)
  gsub(/_/, "", s)
  return s
}
function declare(kind, name) {
  nd++
  dk[nd] = kind
  dn[nd] = name
  df[nd] = FILENAME
  dl[nd] = FNR
}
FNR == 1 { section = "" }
/^[ \t]*#/ { next }
/^[^ \t]/ {
  section = ""
  if ($0 ~ /^(type|const|let|var)([ \t]|$)/) section = $1
}
match($0, /^[ \t]*(proc|func|template|macro|iterator|converter|method)[ \t]+[A-Za-z_][A-Za-z0-9_]*\*/) {
  decl = substr($0, RSTART, RLENGTH)
  sub(/\*$/, "", decl)
  sub(/^.*[ \t]/, "", decl)
  declare("routine", decl)
}
match($0, /^(type|const|let|var)[ \t]+[A-Za-z_][A-Za-z0-9_]*\*/) {
  decl = substr($0, RSTART, RLENGTH)
  kw = decl
  sub(/[ \t].*$/, "", kw)
  sub(/\*$/, "", decl)
  sub(/^[a-z]+[ \t]+/, "", decl)
  declare(kw, decl)
}
section == "type" && match($0, /^[ \t]+[A-Za-z_][A-Za-z0-9_]*\*[ \t]*(\[[^]]*\][ \t]*)?(\{[^}]*\}[ \t]*)?=/) {
  decl = substr($0, RSTART, RLENGTH)
  sub(/^[ \t]+/, "", decl)
  sub(/\*.*$/, "", decl)
  declare("type", decl)
}
(section == "const" || section == "let" || section == "var") &&
  match($0, /^[ \t]+[A-Za-z_][A-Za-z0-9_]*\*[ \t]*[:=]/) {
  decl = substr($0, RSTART, RLENGTH)
  sub(/^[ \t]+/, "", decl)
  sub(/\*.*$/, "", decl)
  declare(section, decl)
}
{
  rest = $0
  while (match(rest, /[A-Za-z_][A-Za-z0-9_]*/)) {
    used[norm(substr(rest, RSTART, RLENGTH))]++
    rest = substr(rest, RSTART + RLENGTH)
  }
}
END {
  for (i = 1; i <= nd; i++)
    if (used[norm(dn[i])] == 1)
      printf "%s\t%d\t%s\t%s\n", df[i], dl[i], dk[i], dn[i]
}
'
# The tracked set is the Nim the gate means, Nim script files included. A tree
# that is not a git work tree has no tracked set, so the same source roots are
# read instead; it still counts every file, so no export is skipped.
if (cd "$REPO_ROOT" && git rev-parse --is-inside-work-tree) >/dev/null 2>&1; then
  nim_files=$(cd "$REPO_ROOT" && git ls-files '*.nim' '*.nims' '*.nimble')
  # An empty list would make awk read stdin and report nothing, which is not ok.
  [ -n "$nim_files" ] ||
    fail "deadcode: git lists no tracked Nim files; refusing to report ok"
else
  nim_files=$(cd "$REPO_ROOT" &&
    find apps modules shared tools -type f \
      \( -name '*.nim' -o -name '*.nims' -o -name '*.nimble' \) 2>/dev/null ||
    true)
fi
exported=
if [ -n "$nim_files" ]; then
  exported=$(cd "$REPO_ROOT" && printf '%s\n' "$nim_files" |
    xargs awk "$exported_awk")
fi
tab=$(printf '\t')
while IFS="$tab" read -r file line kind name; do
  [ -n "$file" ] || continue
  key="$file:$name"
  if [ -f "$allowlist" ] && grep -Fxq "$key" "$allowlist"; then
    printf 'deadcode: allowed %s (exported %s)\n' "$key" "$kind"
  else
    printf 'deadcode: %s:%s exported %s %s is never named in the tracked Nim\n' \
      "$file" "$line" "$kind" "$name" >&2
    bad=$((bad + 1))
  fi
done <<EOF
$exported
EOF

[ "$bad" -eq 0 ] ||
  fail "deadcode: $bad finding(s) are not in ${allowlist#"$REPO_ROOT"/}"
printf 'deadcode: %s\n' \
  "no unallowlisted dead declaration, unused import, shadow, case transition or exported name"
