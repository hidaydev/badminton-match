## Test-only counters over the statement observer in db/db. The library reports
## what happens (a statement, its rows, a transaction boundary) and keeps no
## count of its own; the counting lives here, so production code carries no
## test state. Importing this module installs the probe for the whole process.

import std/[atomics, locks, strutils, tables]
import db/db

var
  issuedAll: Atomic[int]
  rowsAll: Atomic[int]
  recording: Atomic[bool]
  logLock: Lock
  statementLog = initTable[string, int]()
  # Per thread, like the library hook: a transaction and a measured body count
  # the statements their own thread sends.
  inTx {.threadvar.}: bool
  txStatements {.threadvar.}: int
  measuring {.threadvar.}: bool
  measured {.threadvar.}: int

initLock(logLock)

proc probe(event: StatementEvent) {.nimcall.} =
  case event.kind
  of skStatement:
    discard issuedAll.fetchAdd(1)
    if inTx:
      inc txStatements
    if measuring:
      inc measured
    if recording.load(moRelaxed):
      acquire(logLock)
      try:
        let key = event.sql.strip()
        statementLog[key] = statementLog.getOrDefault(key) + 1
      finally:
        release(logLock)
  of skRows:
    discard rowsAll.fetchAdd(event.rows)
  of skTxBegin:
    inTx = true
    txStatements = 0
  of skTxEnd:
    inTx = false

setStatementObserver(probe)

proc measureStatements*(body: proc()): int =
  ## Statements `body` sends on this thread, whatever connections it checks out.
  ## A read that costs one statement per row must fail this without wrapping the
  ## body in a transaction, which would change which connection it uses.
  measuring = true
  measured = 0
  try:
    body()
    result = measured
  finally:
    measuring = false

proc recordStatements*(on: bool) =
  ## Clears the log and starts or stops recording. A suite turns it on around
  ## one request, so the count it asserts is that request's rather than the
  ## process's.
  acquire(logLock)
  try:
    statementLog.clear()
  finally:
    release(logLock)
  recording.store(on, moRelaxed)

proc statementsMatching*(needle: string): int =
  ## Recorded statements whose text contains `needle`, since the last
  ## `recordStatements(true)`. Zero in a process that never enabled the log.
  acquire(logLock)
  try:
    for sql, count in statementLog.pairs:
      if needle in sql:
        result += count
  finally:
    release(logLock)

proc statementsIssued*(): int =
  ## Statements executed since the process started, over every thread. A suite
  ## reads the delta around one call to prove a read costs a fixed number of
  ## round trips regardless of how many rows it returns.
  issuedAll.load()

proc rowsReturned*(): int =
  ## Rows returned to the driver since the process started, over every thread.
  ## A suite reads the delta around one call to prove a detail read fetches one
  ## row instead of materialising the whole board.
  rowsAll.load()

proc statementsInTransaction*(): int =
  ## How many statements the most recent transaction on this thread sent,
  ## `BEGIN`/`COMMIT` excluded.
  txStatements
