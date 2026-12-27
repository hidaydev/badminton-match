## The personal year recap read. It gathers one calendar year of the player's
## approved sessions and hands the game rows to domain/recap.nim for the tally.
## The filters are the ones read.nim uses for the career card, so the recap and
## the card cannot disagree about what counts as a game.

import std/[json, options, tables]
import db/db
import ./domain/recap
import ./read

proc gameRows(db: Db, communityId, playerId, fromDay, toDay: string,
              names: var Table[string, string]): seq[RecapGame] =
  ## One row per game the player took part in during the year. The names come
  ## back in the same query, so the top partner and opponent can be labelled
  ## without a second round trip.
  for row in db.query(
    """select coalesce(g.side_a1::text, '') as a1,
              coalesce(g.side_a2::text, '') as a2,
              coalesce(g.side_b1::text, '') as b1,
              coalesce(g.side_b2::text, '') as b2,
              coalesce(pa1.canonical_name, '') as a1_name,
              coalesce(pa2.canonical_name, '') as a2_name,
              coalesce(pb1.canonical_name, '') as b1_name,
              coalesce(pb2.canonical_name, '') as b2_name,
              g.winner
       from session.game_results g
       join session.sessions s
         on s.community_id = g.community_id and s.id = g.session_id
       left join player.players pa1 on pa1.id = g.side_a1
         and pa1.community_id = g.community_id
       left join player.players pa2 on pa2.id = g.side_a2
         and pa2.community_id = g.community_id
       left join player.players pb1 on pb1.id = g.side_b1
         and pb1.community_id = g.community_id
       left join player.players pb2 on pb2.id = g.side_b2
         and pb2.community_id = g.community_id
       where g.community_id = $1::uuid
         and (g.side_a1 = $2::uuid or g.side_a2 = $2::uuid
              or g.side_b1 = $2::uuid or g.side_b2 = $2::uuid)
         and s.session_date >= $3::date and s.session_date < $4::date
         and """ & playedGameFilter & """
         and """ & approvedSessionFilter & """
         and not exists (
           select 1 from session.game_skips k
           where k.community_id = g.community_id
             and k.session_id = g.session_id
             and k.round_no = g.round_no and k.court_no = g.court_no
             and k.player_id = $2::uuid)""",
    @[textParam(communityId), textParam(playerId),
      textParam(fromDay), textParam(toDay)]):
    let sideA = [(row.get("a1"), row.get("a1_name")),
                 (row.get("a2"), row.get("a2_name"))]
    let sideB = [(row.get("b1"), row.get("b1_name")),
                 (row.get("b2"), row.get("b2_name"))]
    for side in [sideA, sideB]:
      for (id, name) in side:
        if id.len > 0: names[id] = name
    let onA = playerId == sideA[0][0] or playerId == sideA[1][0]
    let ours = if onA: sideA else: sideB
    let theirs = if onA: sideB else: sideA
    var game = RecapGame(
      won: (onA and row.get("winner") == "a") or
           (not onA and row.get("winner") == "b"))
    for (id, _) in ours:
      if id.len > 0 and id != playerId: game.mate = id
    for (id, _) in theirs:
      if id.len > 0: game.opponents.add(id)
    result.add(game)

proc pairingJson(pairing: Pairing, names: Table[string, string]): JsonNode =
  %*{
    "name": names.getOrDefault(pairing.playerId, ""),
    "games": pairing.games,
    "wins": pairing.wins,
  }

proc tournamentCount(db: Db, scope: seq[DbParam]): int =
  ## Tournaments the player took part in during the year. A classic tournament
  ## counts when the player has a played match in it. A team tournament counts
  ## when the player's class plays a played partai in it: partai 0 is C+/C, 1 is
  ## A+/A, 2 is B+/B, the same mapping as PartaiClasses in
  ## modules/tournament/domain/team.nim. The integration test pins it, so a
  ## change there fails here too.
  let row = db.queryOne(
    """with classic as (
         select m.tournament_id
         from tournament.matches m
         join tournament.tournaments t
           on t.community_id = m.community_id and t.id = m.tournament_id
         join tournament.pairs pa on pa.community_id = m.community_id
                                  and pa.id = m.pair_a_id
         join tournament.pairs pb on pb.community_id = m.community_id
                                  and pb.id = m.pair_b_id
         where m.community_id = $1::uuid
           and t.format = 'classic'
           and (pa.player_a_id = $2::uuid or pa.player_b_id = $2::uuid
                or pb.player_a_id = $2::uuid or pb.player_b_id = $2::uuid)
           and m.score_a is not null and m.score_b is not null
           and t.event_date >= $3::date and t.event_date < $4::date
       ),
       team as (
         select tm.tournament_id
         from tournament.team_players mp
         join tournament.team_matches tm
           on tm.community_id = mp.community_id
          and (tm.team_a_id = mp.team_id or tm.team_b_id = mp.team_id)
         join tournament.team_partai tp
           on tp.community_id = mp.community_id and tp.team_match_id = tm.id
         join tournament.tournaments t
           on t.community_id = mp.community_id and t.id = tm.tournament_id
         where mp.community_id = $1::uuid
           and mp.player_id = $2::uuid
           and t.format = 'team'
           and (tp.partai_index, mp.cls) in
               ((0, 'C+'), (0, 'C'), (1, 'A+'), (1, 'A'), (2, 'B+'), (2, 'B'))
           and tp.score_a is not null and tp.score_b is not null
           and t.event_date >= $3::date and t.event_date < $4::date
       )
       select count(*)::int as tournaments
       from (select tournament_id from classic
             union
             select tournament_id from team) played""",
    scope)
  if row.isSome: row.get.getInt("tournaments") else: 0

proc recapFor*(db: Db, communityId, timezone, playerId: string,
               year: int): JsonNode =
  ## The recap payload for one player and one year. The caller decides who may
  ## read it and whether the window is open; this only computes the numbers.
  let (fromDay, toDay) = yearBounds(year)
  let scope = @[textParam(communityId), textParam(playerId),
                textParam(fromDay), textParam(toDay)]
  var names = initTable[string, string]()
  let games = gameRows(db, communityId, playerId, fromDay, toDay, names)
  let tally = tallyRecap(games)

  let sessionsRow = db.queryOne(
    """select count(*)::int as sessions
       from session.participants p
       join session.sessions s
         on s.community_id = p.community_id and s.id = p.session_id
       where p.community_id = $1::uuid and p.player_id = $2::uuid
         and not p.is_absent
         and s.session_date >= $3::date and s.session_date < $4::date
         and """ & approvedSessionFilter,
    scope)
  let sessions = if sessionsRow.isSome: sessionsRow.get.getInt("sessions") else: 0

  var badgeKeys: seq[string] = @[]
  for row in db.query(
    """select e.achievement_key
       from achievement.earned e
       where e.community_id = $1::uuid and e.player_id = $2::uuid
         and (e.earned_at at time zone $5)::date >= $3::date
         and (e.earned_at at time zone $5)::date < $4::date""",
    scope & @[textParam(timezone)]):
    badgeKeys.add(row.get("achievement_key"))

  let tournaments = tournamentCount(db, scope)

  let topPartner =
    if tally.partners.len > 0: pairingJson(tally.partners[0], names)
    else: newJNull()
  let topOpponent =
    if tally.opponents.len > 0: pairingJson(tally.opponents[0], names)
    else: newJNull()

  %*{
    "year": year,
    "sessions": sessions,
    "games": tally.games,
    "wins": tally.wins,
    "losses": tally.games - tally.wins,
    "topPartner": topPartner,
    "topOpponent": topOpponent,
    "tournaments": tournaments,
    "badges": badgeKeys.len,
    "bestStreak": bestStreak(badgeKeys),
  }
