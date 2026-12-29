# Audit trail controls

`account.audit` is the record of who changed what. Four controls protect it, and
the gaps below are still open in this release.

## What is enforced today

| Control | Where | What it prevents |
|---|---|---|
| the application role cannot update or delete audit rows | `db/migrations/0004_platform.sql` | a bug or an injection in the API rewriting history |
| the `account.audit_append_only` trigger raises on UPDATE and DELETE for every role unless the transaction sets `majadu.audit_maintenance` to `on` | `db/migrations/0049_audit_append_only.sql`, `modules/platform/audit_retention.nim` | a rewrite or a delete of past rows by any role, the owner included, that does not first drop or disable the trigger |
| retention runs as `bm2_audit_prune`, not `bm2_owner` | `ops/db/roles.sql`, `ops/systemd/majadu-audit-retention.service` | the credential that can change the schema also erasing the record |
| a daily digest is written next to the dumps | `ops/scripts/audit-digest.sh`, `majadu-audit-digest.timer` | an edit by a role that can write the table leaving no trace once the file leaves the host |

`ops/db/roles.sql` creates `bm2_audit_prune` with `SELECT` and `DELETE` on
`account.audit`, `SELECT` on the two `platform.config` tables (the window comes
from `audit.retention_days`), and no other right. `cutover.sh step_prepare_bm2`
turns on LOGIN and sets the password from `BM2_AUDIT_PASSWORD`; do not alter the
role by hand.

The digest is a JSON file per UTC day in `MAJADU_BACKUP_DIR`:

```json
{"rows":1234,"digest":"<md5 of the hashed rows>","at":"2026-11-10T02:10:00Z"}
```

Copy the backup directory off the host on the same schedule as the dumps. A
digest that only exists on the host it describes proves nothing.

## What is still open

- **The trigger does not bind the table owner.** Migration 0049 creates the
  trigger. With the flag on, it lets UPDATE and DELETE through; the retention code
  sets the flag for its transaction. `bm2_owner` runs the migrations and owns the
  table, so it can still disable or drop the trigger, and the grant and the trigger
  are not a control against a privileged operator.
- **Retention is a configuration value without a legal basis.** The window is
  365 days (`docs/privacy.md`); nothing records why that number.
- **The digest is only as good as the copy.** It is written to the backup
  directory; until that directory is copied off the host, it shares the disk's
  fate.
