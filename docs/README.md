# Docs

Runtime, operations, and process documentation as it stands today. All files use
lowercase and hyphens; `README.md` is the only exception.

## Start Here

Read the handbook in this order:

1. [`handbook/current-status.md`](handbook/current-status.md): current condition, infrastructure, testing
2. [`handbook/product-overview.md`](handbook/product-overview.md): product description and feature areas
3. [`handbook/architecture.md`](handbook/architecture.md): FE/BE architecture, WebSocket, PWA

Reference: [`handbook/data-model.md`](handbook/data-model.md): v2 database schema (`bm2`) and API data shape

## Directory Map

| Folder | Contents |
|---|---|
| `handbook/` | runtime: product overview, architecture, schema, routes, status (with open items), requirements register, scoring presets, `coverage-debt.json`, `coverage-exclusions.json`, `flaky-tests.json`, `deps.lock` format |
| `ops/` | access and incidents, releases, OAuth, cutover, pre-push hook, RC environment |
| `docs/` root | [`decisions.md`](decisions.md), [`design-system.md`](design-system.md), [`privacy.md`](privacy.md), [`test-plan.md`](test-plan.md) |

## Conventions

- One fact, one place: schema in `data-model.md`, status, test numbers and open
  items in `current-status.md` (section 8 has the open items).
- Tracker IDs: `T-`, `QA-`, `SEC-`, `REL-`, `DB-`, `UX-`, `BEP-`, `ISO-`, `O-` and
  `D-` IDs refer to an internal tracker that is not part of this repository.
  `ADR`, `RSK`, `REQ` and `A11Y` IDs are defined here: `decisions.md`,
  `handbook/requirements.md` and `ops/accessibility.md`.
- Everything published here is written in English, including internal notes. Code,
  comments, and commit messages follow the same rule.
- Chat with the owner stays in Indonesian.
- Documents describing an old era or a plan that is already finished are not
  kept in the working tree. Get them from history: `git log --all -- docs/`.
