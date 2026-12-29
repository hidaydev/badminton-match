## The personal year recap reads one calendar year of approved, played, not
## skipped games, plus the attendance, badges and tournaments in that year. The
## fixture puts a row on each side of every boundary the recap must respect:
## the year before, the year after, an unapproved session, an absence, a skipped
## game, and a badge earned in the first minutes of the year in Jakarta. Classic
## and team tournaments both count, and a team partai counts only for the classes
## that play it.

import std/[json, options, os, unittest]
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
  p, q, r, s, w: string
  recapOf: JsonNode

proc cleanup() =
  purgeCommunity(database, slug)
  discard database.execUpdate(
    "delete from platform.user where google_sub like 'app-recap-%'")

proc newTournament(format, eventDate: string): string =
  ## A finished tournament in the community, on the given calendar day.
  database.queryOne(
    """insert into tournament.tournaments
         (id, community_id, name, event_date, format, version, status)
       values (gen_random_uuid(), $1::uuid, $2, $3::date, $4, 1, 'completed')
       returning id""",
    @[textParam(communityId), textParam("Recap cup " & eventDate),
      textParam(eventDate), textParam(format)]).get.get("id")

proc newPair(tournamentId, a, b: string): string =
  database.queryOne(
    """insert into tournament.pairs
         (id, community_id, tournament_id, display_name, player_a_id, player_b_id)
       values (gen_random_uuid(), $1::uuid, $2::uuid, 'Pair', $3::uuid, $4::uuid)
       returning id""",
    @[textParam(communityId), textParam(tournamentId), textParam(a),
      textParam(b)]).get.get("id")

proc newClassicMatch(tournamentId, pairA, pairB: string;
                     round, order, scoreA, scoreB: int; played = true) =
  discard database.execUpdate(
    """insert into tournament.matches
         (id, community_id, tournament_id, round_no, pair_a_id, pair_b_id,
          score_a, score_b, status, phase, group_id, match_key, match_order)
       values (gen_random_uuid(), $1::uuid, $2::uuid, $3, $4::uuid, $5::uuid,
               $6, $7, $8, 'group', null, $9, $10)""",
    @[textParam(communityId), textParam(tournamentId), intParam(round.int64),
      textParam(pairA), textParam(pairB),
      (if played: intParam(scoreA.int64) else: nullParam()),
      (if played: intParam(scoreB.int64) else: nullParam()),
      textParam(if played: "played" else: "scheduled"),
      textParam("m" & $order & "-" & tournamentId), intParam(order.int64)])

proc newTeam(tournamentId, name: string; seed: int): string =
  database.queryOne(
    """insert into tournament.teams (id, community_id, tournament_id, seed, team_name)
       values (gen_random_uuid(), $1::uuid, $2::uuid, $3, $4)
       returning id""",
    @[textParam(communityId), textParam(tournamentId), intParam(seed.int64),
      textParam(name)]).get.get("id")

proc newTeamPlayer(teamId, name, playerId, cls: string) =
  discard database.execUpdate(
    """insert into tournament.team_players
         (community_id, team_id, player_name, player_id, cls)
       values ($1::uuid, $2::uuid, $3, $4::uuid, $5)""",
    @[textParam(communityId), textParam(teamId), textParam(name),
      textParam(playerId), textParam(cls)])

proc newTeamMatch(tournamentId, teamA, teamB: string; order: int): string =
  database.queryOne(
    """insert into tournament.team_matches
         (id, community_id, tournament_id, phase, match_order, match_key,
          team_a_id, team_b_id, courts)
       values (gen_random_uuid(), $1::uuid, $2::uuid, 'group', $3, $4,
               $5::uuid, $6::uuid, '{}'::text[])
       returning id""",
    @[textParam(communityId), textParam(tournamentId), intParam(order.int64),
      textParam("t" & $order & "-" & tournamentId), textParam(teamA),
      textParam(teamB)]).get.get("id")

proc newPartai(teamMatchId: string; index, scoreA, scoreB: int;
               played = true) =
  discard database.execUpdate(
    """insert into tournament.team_partai
         (community_id, team_match_id, partai_index, score_a, score_b)
       values ($1::uuid, $2::uuid, $3, $4, $5)""",
    @[textParam(communityId), textParam(teamMatchId), intParam(index.int64),
      (if played: intParam(scoreA.int64) else: nullParam()),
      (if played: intParam(scoreB.int64) else: nullParam())])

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
  w = newPlayer(database, communityId, "Recap W")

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

  # Tournaments in 2026. P is on a classic pair on either side of the net, and
  # in a team tournament as class B, which plays partai 2 only.
  let classicIn = newTournament("classic", "2026-04-14")
  let pq = newPair(classicIn, p, q)
  let rs = newPair(classicIn, r, s)
  let qs = newPair(classicIn, q, s)
  let pr = newPair(classicIn, p, r)
  newClassicMatch(classicIn, pq, rs, 1, 1, 21, 15)  # P's pair wins
  newClassicMatch(classicIn, rs, pq, 1, 2, 21, 18)  # P's pair is side B, loses
  newClassicMatch(classicIn, qs, pr, 2, 3, 10, 21)  # P's pair is side B, wins
  newClassicMatch(classicIn, pq, rs, 2, 4, 0, 0, played = false)

  let teamIn = newTournament("team", "2026-06-06")
  let red = newTeam(teamIn, "Recap Red", 1)
  let blue = newTeam(teamIn, "Recap Blue", 2)
  newTeamPlayer(red, "Recap P", p, "B")
  newTeamPlayer(red, "Recap Q", q, "A+")
  newTeamPlayer(blue, "Recap S", s, "B")
  newTeamPlayer(blue, "Recap R", r, "C")
  let tm1 = newTeamMatch(teamIn, red, blue, 1)
  newPartai(tm1, 0, 30, 10)  # C+/C: P does not play it, so it is not counted
  newPartai(tm1, 1, 21, 15)  # A+/A: P does not play it either
  newPartai(tm1, 2, 21, 15)  # B+/B: red is P's side and wins
  let tm2 = newTeamMatch(teamIn, blue, red, 2)
  newPartai(tm2, 2, 12, 21)  # red is side B and wins
  let tm3 = newTeamMatch(teamIn, red, blue, 3)
  newPartai(tm3, 2, 0, 0, played = false)

  # A team tournament where class B plays no partai that was played: only
  # partai 0 (C+/C) and 1 (A+/A) have scores, so it must not count.
  let teamNoPlay = newTournament("team", "2026-08-15")
  let redNoPlay = newTeam(teamNoPlay, "Recap Red", 1)
  let blueNoPlay = newTeam(teamNoPlay, "Recap Blue", 2)
  newTeamPlayer(redNoPlay, "Recap P", p, "B")
  newTeamPlayer(blueNoPlay, "Recap S", s, "A")
  let tmNoPlay = newTeamMatch(teamNoPlay, redNoPlay, blueNoPlay, 1)
  newPartai(tmNoPlay, 0, 21, 10)
  newPartai(tmNoPlay, 1, 21, 12)

  # Just outside 2026: a classic match and a team partai that P won. Neither
  # may count, so the total stays at two tournaments.
  let classicBefore = newTournament("classic", "2025-12-28")
  newClassicMatch(classicBefore, newPair(classicBefore, p, q),
                  newPair(classicBefore, r, s), 1, 1, 21, 5)
  let teamAfter = newTournament("team", "2027-01-03")
  let redAfter = newTeam(teamAfter, "Recap Red", 1)
  let blueAfter = newTeam(teamAfter, "Recap Blue", 2)
  newTeamPlayer(redAfter, "Recap P", p, "B")
  newTeamPlayer(blueAfter, "Recap S", s, "B")
  newPartai(newTeamMatch(teamAfter, redAfter, blueAfter, 1), 2, 21, 5)

if dsn().len == 0:
  echo "SKIP year recap read (MAJADU_PG_DSN is not set)"
  quit(77)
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

    test "a player with no tournament games has zero tournaments":
      let none = recapFor(database, communityId, tz, w, 2026)
      check none["tournaments"].getInt == 0

    test "a classic or team tournament in the year counts once each":
      check recapOf["tournaments"].getInt == 2

    test "a team tournament counts only when the class plays a played partai":
      # The fixture's last team tournament has partai 0 and 1 played, which
      # class B does not play, so it adds nothing and the total stays at two.
      check recapOf["tournaments"].getInt == 2

  cleanup()
  database.close()
