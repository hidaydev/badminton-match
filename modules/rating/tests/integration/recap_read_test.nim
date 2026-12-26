## The personal year recap reads one calendar year of approved, played, not
## skipped games, plus the attendance, badges and tournaments in that year. The
## fixture puts a row on each side of every boundary the recap must respect:
## the year before, the year after, an unapproved session, an absence, a skipped
## game, and a badge earned in the first minutes of the year in Jakarta.

import std/[json, os, unittest]
import db/db
import community/infrastructure/community_store
import rating/recap
import tests/fixtures

proc dsn(): string = getEnv("MAJADU_PG_DSN")

const slug = "app-recap-club"
const tz = "Asia/Jakarta"

var
  database: Db
  communityId: string
  p, q, r, s: string
  recapOf: JsonNode

proc cleanup() =
  purgeCommunity(database, slug)
  discard database.execUpdate(
    "delete from platform.user where google_sub like 'app-recap-%'")

proc bootstrap() =
  database = openDb(dsn(), 2)
  cleanup()
  let ownerId = newUser(database, "app-recap-owner",
    "app-recap-owner@example.com", "Owner", owner = true)
  communityId = community_store.create(database, slug, "Recap Club",
    "app-recap-admin@example.com", tz, ownerId).communityId
  p = newPlayer(database, communityId, "Recap P")
  q = newPlayer(database, communityId, "Recap Q")
  r = newPlayer(database, communityId, "Recap R")
  s = newPlayer(database, communityId, "Recap S")

  # 2026, approved: P plays two games and sits out a third, which is skipped.
  let inYear = newSession(database, communityId, "Recap night",
    sessionDate = "2026-03-10", status = "locked", approved = true)
  for player in [p, q, r, s]:
    newParticipant(database, communityId, inYear, player)
  newPlayedGame(database, communityId, inYear, 1, 1, [p, q], [r, s], 21, 15)
  newPlayedGame(database, communityId, inYear, 2, 1, [p, r], [q, s], 15, 21)
  newPlayedGame(database, communityId, inYear, 3, 1, [p, q], [r, s], 21, 10)
  discard database.execUpdate(
    """insert into session.game_skips
         (community_id, session_id, round_no, court_no, player_id)
       values ($1::uuid, $2::uuid, 3, 1, $3::uuid)""",
    @[textParam(communityId), textParam(inYear), textParam(p)])

  # 2026, approved, but P was absent: no game, no session count.
  let absentSession = newSession(database, communityId, "Absent night",
    sessionDate = "2026-06-01", status = "locked", approved = true)
  newParticipant(database, communityId, absentSession, p, absent = true)

  # 2026, never approved: a played game here is not a record of a result.
  let unapproved = newSession(database, communityId, "Unapproved night",
    sessionDate = "2026-07-01", status = "draft", approved = false)
  for player in [p, q, r, s]:
    newParticipant(database, communityId, unapproved, player)
  newPlayedGame(database, communityId, unapproved, 1, 1, [p, q], [r, s], 21, 15)

  # The year before and the year after: neither may leak into 2026.
  let before = newSession(database, communityId, "Last year",
    sessionDate = "2025-12-30", status = "locked", approved = true)
  for player in [p, q, r, s]:
    newParticipant(database, communityId, before, player)
  newPlayedGame(database, communityId, before, 1, 1, [p, q], [r, s], 21, 5)
  let after = newSession(database, communityId, "Next year",
    sessionDate = "2027-01-02", status = "locked", approved = true)
  for player in [p, q, r, s]:
    newParticipant(database, communityId, after, player)
  newPlayedGame(database, communityId, after, 1, 1, [p, q], [r, s], 21, 5)

  # Badges: the 2026 ones count, and the two edge times are read in Jakarta,
  # so 00:10 on 1 Jan 2026 counts and 00:30 on 1 Jan 2027 does not.
  for (key, earnedAt) in [
      ("streak:8", "2026-05-01 10:00+07"),
      ("sessions:5", "2026-03-20 10:00+07"),
      ("games:10", "2026-01-01 00:10+07"),
      ("streak:3", "2025-03-01 10:00+07"),
      ("games:25", "2027-01-01 00:30+07")]:
    discard database.execUpdate(
      """insert into achievement.earned
           (community_id, player_id, achievement_key, earned_at)
         values ($1::uuid, $2::uuid, $3, $4::timestamptz)""",
      @[textParam(communityId), textParam(p), textParam(key),
        textParam(earnedAt)])

if dsn().len == 0:
  echo "SKIP year recap read (MAJADU_PG_DSN is not set)"
else:
  bootstrap()
  recapOf = recapFor(database, communityId, tz, p, 2026)

  suite "year recap read":
    test "counts only the approved, played, not skipped games of the year":
      check recapOf["games"].getInt == 2
      check recapOf["wins"].getInt == 1
      check recapOf["losses"].getInt == 1

    test "counts a session only when the player was present and it is approved":
      check recapOf["sessions"].getInt == 1

    test "the top partner is the teammate with the most games, then wins":
      let partner = recapOf["topPartner"]
      check partner["name"].getStr == "Recap Q"
      check partner["games"].getInt == 1
      check partner["wins"].getInt == 1

    test "the top opponent is the one met most, with the player's wins":
      let opponent = recapOf["topOpponent"]
      check opponent["name"].getStr == "Recap S"
      check opponent["games"].getInt == 2
      check opponent["wins"].getInt == 1

    test "badges count by their Jakarta date, and the best streak is read":
      check recapOf["badges"].getInt == 3
      check recapOf["bestStreak"].getInt == 8

    test "a player with no tournament matches has zero tournaments":
      check recapOf["tournaments"].getInt == 0
      check recapOf["tournamentWins"].getInt == 0

  cleanup()
  database.close()
