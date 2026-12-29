import std/[json, os]
import cli
import db/db
import platform/audit_retention

const program = "audit-retention"

proc dsnArg(): string =
  ## The owner DSN is a separate variable on purpose: pointing this tool at the
  ## application DSN would either fail the privilege check or, worse, work by
  ## accident on a machine where the roles are wrong.
  ## The variable wins; `--dsn` is the fallback when the variable is unset.
  if getEnv("MAJADU_AUDIT_DSN").len == 0:
    for (flag, value) in flags(program, 1, ["--dsn"]):
      if flag == "--dsn" and value.len > 0:
        return value
  dsnOrFail(program, "MAJADU_AUDIT_DSN",
    "MAJADU_AUDIT_DSN is required (owner role, not bm2_app)")

proc main() =
  let db = openDb(dsnArg(), 1)
  defer: db.close()
  if not auditCanBeDeleted(db):
    fail(program, "current role cannot delete account.audit; run as bm2_owner")
  let days = auditRetentionDays(db)
  let deleted = purgeAudit(db, days)
  echo $(%*{"deleted": deleted, "retentionDays": days})

when isMainModule:
  main()
