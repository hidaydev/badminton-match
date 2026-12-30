## The scheduling arms of the rating job queue that need no database: the bounded
## queue, duplicate joining, the idle and drain reads, and the worker's failure
## path. The failing job is refused by `Db.scoped` before any connection is
## taken, so the queue is built with a nil database.

import std/unittest
import ../infrastructure/jobs

var
  reported = 0
  reportedRebuilds = 0

proc countFailure(kind: JobKind, communityId: string) {.gcsafe.} =
  inc reported
  if kind == jkRebuild:
    inc reportedRebuilds

suite "rating job queue":
  test "a job for the same community and kind joins the queued one":
    let jobs = newRatingJobs(nil)
    let first = jobs.enqueue(jkRebuild, "club-a")
    check first.len > 0
    check jobs.enqueue(jkRebuild, "club-a") == first
    check jobs.enqueue(jkReconcile, "club-a") != first

  test "the queue refuses a new community at its cap and still joins a queued one":
    let jobs = newRatingJobs(nil)
    var first = ""
    for index in 1 .. maxPendingJobs:
      let id = jobs.enqueue(jkRebuild, "club-" & $index)
      check id.len > 0
      if index == 1:
        first = id
    check jobs.enqueue(jkRebuild, "club-overflow") == ""
    check jobs.enqueue(jkRebuild, "club-1") == first

  test "a queue with work is not idle and does not drain within its timeout":
    let jobs = newRatingJobs(nil)
    check jobs.idle
    check jobs.waitIdle(10)
    discard jobs.enqueue(jkRebuild, "club-a")
    check not jobs.idle
    check not jobs.waitIdle(10)

  test "a failing job is retried once, reported twice, then given up":
    ## The worker takes an empty community id, which `Db.scoped` refuses before
    ## the database is touched. The first run fails and is requeued; the second
    ## run fails and gives up. Both failures reach the callback, and the queue
    ## drains instead of spinning.
    let jobs = newRatingJobs(nil, countFailure)
    jobs.start()
    discard jobs.enqueue(jkRebuild, "")
    check jobs.waitIdle(5000)
    check jobs.idle
    check reported == maxAttempts
    check reportedRebuilds == maxAttempts
