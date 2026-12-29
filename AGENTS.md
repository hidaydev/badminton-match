# CRITICAL_ENVIRONMENT_RULES: Token Economy & Release Rules

## Token Economy
- Standalone Codex CLI cannot auto-intercept raw shell queries. 
- You MUST manually prepend `rtk` to any command that generates heavy text outputs to prevent polluting the context window.
- MANDATORY MANDATE: Always substitute naked commands with `rtk <command>`.
- CORRECT EXAMPLES: Use `rtk git status`, `rtk git diff`, `rtk grep -rn "search"`, and `rtk pnpm check` (repo is pnpm-only, no `npm`/`package-lock.json`).

## Versioning & Release SOP for Agents
Run `./task release` (dry run) and then `./task release --apply`. The bump rule,
the release sequence and the signed tag steps are in `docs/ops/release.md`; push
the tag before `main`. CLAUDE.md has the short version.
