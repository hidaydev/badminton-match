import std/[json, options, strutils]
import db/db
import ./scoring
import ./lifecycle
import skips

type
  Side* = object
    ## Up to two players per side; an empty slot is a position, not a player.
    first*: string
    second*: string

  GameSpec* = object
    round*: int
    court*: int
    sideA*: Side
    sideB*: Side

  ScheduleStatus* = enum
    ssOk = "ok"
    ssNotFound = "not_found"
    ssStale = "stale"
    ssInvalid = "invalid"
    ssInvalidSequence = "invalid_sequence"
    ssHasSets = "has_sets"
    ssUnknownPlayer = "unknown_player"
    ssNotParticipant = "not_participant"
    ssLocked = "locked"

proc parseGameKey*(key: string): Option[(int, int)] =
  ## The contract calls a game `{round}-{court}`, the same pair the unique index
  ## uses, so a key never needs a lookup table.
  let parts = key.split('-')
  if parts.len != 2 or parts[0].len == 0 or parts[1].len == 0:
    return none((int, int))
  try:
    some((parseInt(parts[0]), parseInt(parts[1])))
  except ValueError:
    none((int, int))

proc parseSide(node: JsonNode): Side =
  if node.kind != JArray or node.len > 2:
    raise newException(ValueError, "a side takes at most two players")
  for entry in node:
    if entry.kind != JString:
      raise newException(ValueError, "side entries must be player ids")
  if node.len > 0: result.first = node[0].getStr()
  if node.len > 1: result.second = node[1].getStr()

proc parseSchedule*(body: JsonNode): seq[GameSpec] =
  if body.kind != JObject or not body.hasKey("games") or
     body["games"].kind != JArray:
    raise newException(ValueError, "body must contain a games array")
  var seen: seq[string] = @[]
  for entry in body["games"]:
    if entry.kind != JObject:
      raise newException(ValueError, "each game must be an object")
    var game = GameSpec()
    game.round = entry["round"].getInt()
    game.court = entry["court"].getInt()
    if game.round < 0 or game.court < 0:
      raise newException(ValueError, "round and court cannot be negative")
    if entry.hasKey("sideA"): game.sideA = parseSide(entry["sideA"])
    if entry.hasKey("sideB"): game.sideB = parseSide(entry["sideB"])
    let slot = $game.round & "-" & $game.court
    if slot in seen:
      raise newException(ValueError, "duplicate game " & slot)
    seen.add(slot)
    let players = @[game.sideA.first, game.sideA.second,
      game.sideB.first, game.sideB.second]
    for index in 0 ..< players.len:
      for other in index + 1 ..< players.len:
        if players[index].len > 0 and players[index] == players[other]:
          raise newException(ValueError, "a player cannot stand twice in one game")
    result.add(game)

proc parsePlayerIds*(body: JsonNode): seq[string] =
  if body.kind != JObject or not body.hasKey("playerIds") or
     body["playerIds"].kind != JArray:
    raise newException(ValueError, "body must contain a playerIds array")
  for entry in body["playerIds"]:
    if entry.kind != JString:
      raise newException(ValueError, "playerIds must be strings")
    result.add(entry.getStr())

proc gate(conn: DbConn, communityId, sessionId: string,
          expectedVersion: int): ScheduleStatus =
  ## One predicate for every write: a session edits only while it is a draft.
  ## Locking approves and rates it, so a change after that has to unlock first,
  ## which also withdraws what the session contributed to the board.
  let row = conn.queryOne(
    """select version, status from session.sessions
       where community_id = $1::uuid and id = $2::uuid""",
    @[textParam(communityId), textParam(sessionId)])
  if row.isNone:
    return ssNotFound
  if parseInt(row.get.get("version")) != expectedVersion:
    return ssStale
  if not isEditable(row.get.get("status")):
    return ssLocked
  ssOk

proc gameExists(conn: DbConn, communityId, sessionId: string,
                key: (int, int)): bool =
  conn.queryOne(
    """select 1 as ok from session.games
       where community_id = $1::uuid and session_id = $2::uuid
         and round_no = $3 and court_no = $4""",
    @[textParam(communityId), textParam(sessionId),
      intParam(key[0].int64), intParam(key[1].int64)]).isSome

proc bump(conn: DbConn, communityId, sessionId: string,
          expectedVersion: int): bool =
  conn.execUpdate(
    """update session.sessions set version = version + 1, updated_at = now()
       where community_id = $1::uuid and id = $2::uuid and version = $3""",
    @[textParam(communityId), textParam(sessionId),
      intParam(expectedVersion.int64)]) == 1

# The flat score columns are only the migration's backfill source: every write
# after 0029 clears them and the sets are the result. They live here once, and
# the swap folds this assignment into its own games update so one row update
# still fires `games_bump_version` once.
const clearedScoreColumns* = "score_a = null, score_b = null"

proc clearSets*(conn: DbConn, communityId, sessionId: string,
                round, court: int) =
  ## A game's result is its set list, so replacing or dropping it starts from an
  ## empty slate. Deleting first also frees the (game, set_no) keys, so a
  ## two-game swap can move a list between slots without a collision.
  discard conn.execUpdate(
    """delete from session.game_sets
       where community_id = $1::uuid and session_id = $2::uuid
         and round_no = $3 and court_no = $4""",
    @[textParam(communityId), textParam(sessionId),
      intParam(round.int64), intParam(court.int64)])

proc setGameStatus*(conn: DbConn, communityId, sessionId: string,
                    round, court: int, status: string): int =
  ## Moves one game to `status` and clears the flat score. The row count lets a
  ## caller tell a missing game from a written one.
  conn.execUpdate(
    """update session.games
       set status = $3, """ & clearedScoreColumns & """
       where community_id = $1::uuid and session_id = $2::uuid
         and round_no = $4 and court_no = $5""",
    @[textParam(communityId), textParam(sessionId), textParam(status),
      intParam(round.int64), intParam(court.int64)])

proc countKnownPlayers(db: Db, communityId: string,
                       playerIds: seq[string]): int =
  ## Counts how many of the given players exist in this community.
  if playerIds.len == 0:
    return 0
  let row = db.queryOne(
    """select count(*)::int as found from player.players
       where community_id = $1::uuid and id = any($2::uuid[])""",
    @[textParam(communityId),
      textParam("{" & playerIds.join(",") & "}")])
  parseInt(row.get.get("found"))

proc unknownParticipants(conn: DbConn, communityId, sessionId: string,
                         playerIds: seq[string]): bool =
  ## A player who exists in the community but is not in this session cannot be
  ## marked absent: the write would bump the version and change nothing.
  if playerIds.len == 0:
    return false
  conn.queryOne(
    """select 1 as missing from unnest($1::uuid[]) as wanted(id)
       where not exists (
         select 1 from session.participants p
         where p.community_id = $2::uuid and p.session_id = $3::uuid
           and p.player_id = wanted.id)
       limit 1""",
    @[textParam("{" & playerIds.join(",") & "}"), textParam(communityId),
      textParam(sessionId)]).isSome

proc putSchedule*(db: Db, communityId, sessionId: string, expectedVersion: int,
                  games: seq[GameSpec]): ScheduleStatus =
  ## Replaces the teams of the named games and registers every referenced player
  ## as a participant. Games not named in the payload keep their row, so a
  ## partially filled schedule is a valid state.
  var playerIds: seq[string] = @[]
  for game in games:
    for playerId in [game.sideA.first, game.sideA.second,
                     game.sideB.first, game.sideB.second]:
      if playerId.len > 0 and playerId notin playerIds:
        playerIds.add(playerId)
  if countKnownPlayers(db, communityId, playerIds) != playerIds.len:
    return ssUnknownPlayer

  var outcome = ssOk
  try:
    db.tx(proc(conn: DbConn) =
      let allowed = gate(conn, communityId, sessionId, expectedVersion)
      if allowed != ssOk:
        outcome = allowed
        return
      if not bump(conn, communityId, sessionId, expectedVersion):
        outcome = ssStale
        return
      # One statement for the whole roster: the games below name these players
      # anyway, and a row that is already a participant is left alone.
      discard conn.execUpdate(
        """insert into session.participants (community_id, session_id, player_id)
           select $1::uuid, $2::uuid, t.player_id
           from unnest($3::uuid[]) as t(player_id)
           on conflict (session_id, player_id) do nothing""",
        @[textParam(communityId), textParam(sessionId),
          textParam(textArray(playerIds))])
      # Every game in one statement: the arrays line up by position. The parser
      # rejects a repeated round and court, so no slot is written twice by the
      # same insert, which the upsert would refuse.
      var rounds, courts, sideA1, sideA2, sideB1, sideB2: seq[string] = @[]
      for game in games:
        rounds.add($game.round)
        courts.add($game.court)
        sideA1.add(game.sideA.first)
        sideA2.add(game.sideA.second)
        sideB1.add(game.sideB.first)
        sideB2.add(game.sideB.second)
      discard conn.execUpdate(
        """insert into session.games
             (community_id, session_id, round_no, court_no,
              side_a1, side_a2, side_b1, side_b2)
           select $1::uuid, $2::uuid, t.round_no, t.court_no,
                  nullif(t.side_a1, '')::uuid, nullif(t.side_a2, '')::uuid,
                  nullif(t.side_b1, '')::uuid, nullif(t.side_b2, '')::uuid
           from unnest($3::int[], $4::int[], $5::text[], $6::text[],
                       $7::text[], $8::text[])
             as t(round_no, court_no, side_a1, side_a2, side_b1, side_b2)
           on conflict (community_id, session_id, round_no, court_no) do update set
             side_a1 = excluded.side_a1, side_a2 = excluded.side_a2,
             side_b1 = excluded.side_b1, side_b2 = excluded.side_b2""",
        @[textParam(communityId), textParam(sessionId),
          textParam(textArray(rounds)), textParam(textArray(courts)),
          textParam(textArray(sideA1)), textParam(textArray(sideA2)),
          textParam(textArray(sideB1)), textParam(textArray(sideB2))])
      # Rewriting the sides can orphan a skip that named a player who is no
      # longer in that game.
      discard clearStaleSkips(conn, communityId, sessionId))
  except DbError as error:
    if error.sqlState.len >= 2 and error.sqlState[0 .. 1] == "23":
      return ssInvalid
    raise
  outcome

proc setAbsent*(db: Db, communityId, sessionId: string, expectedVersion: int,
                playerIds: seq[string]): ScheduleStatus =
  ## Absent is a per-session flag, not a deletion: the game history still names
  ## the player, and rating ingest skips absent participants.
  var unique: seq[string] = @[]
  for playerId in playerIds:
    if playerId notin unique:
      unique.add(playerId)
  if countKnownPlayers(db, communityId, unique) != unique.len:
    return ssUnknownPlayer
  var outcome = ssOk
  db.tx(proc(conn: DbConn) =
    let allowed = gate(conn, communityId, sessionId, expectedVersion)
    if allowed != ssOk:
      outcome = allowed
      return
    if unknownParticipants(conn, communityId, sessionId, unique):
      outcome = ssNotParticipant
      return
    if not bump(conn, communityId, sessionId, expectedVersion):
      outcome = ssStale
      return
    # One statement for the whole session: absent is true exactly for the
    # players the caller named, so a participant left out of the list falls
    # back to false, which is what the reset-then-mark pair wrote. Rating ingest
    # and the achievement backfill read this flag, so the predicate is the
    # contract.
    discard conn.execUpdate(
      """update session.participants
         set is_absent = (player_id = any($3::uuid[]))
         where community_id = $1::uuid and session_id = $2::uuid""",
      @[textParam(communityId), textParam(sessionId),
        textParam(textArray(unique))]))
  outcome

proc sessionRules*(db: Db, communityId, sessionId: string): Option[ScoringRules] =
  ## The frozen rules of one session, for readers that only need the format.
  let row = db.queryOne(
    """select scoring_rules from session.sessions
       where community_id = $1::uuid and id = $2::uuid""",
    @[textParam(communityId), textParam(sessionId)])
  if row.isNone:
    return none(ScoringRules)
  some(parseSnapshotNode(parseJson(row.get.get("scoring_rules"))))

proc setSets*(db: Db, communityId, sessionId, gameKey: string,
              expectedVersion: int, sets: seq[SetScore],
              flat = false): tuple[status: ScheduleStatus, verdict: SetVerdict] =
  ## Replaces the whole set list of one match. The status follows the format:
  ## `played` once one side reaches `gamesToWin`, `scheduled` while partial.
  ## An empty list clears the score. `flat` marks the one-set body, which a
  ## best-of-N format refuses.
  ##
  ## The verdict travels with the status: the caller maps it to a message once
  ## instead of validating the list a second time.
  let key = parseGameKey(gameKey)
  if key.isNone:
    return (status: ssInvalid, verdict: SetVerdict())
  var outcome = ssOk
  var verdict: SetVerdict
  db.tx(proc(conn: DbConn) =
    # The rules come first, then the list is judged, then existence and the
    # version gate: an invalid score is a 400 even when the If-Match is stale,
    # which is the order the route used when it validated on its own.
    let rulesRow = conn.queryOne(
      """select scoring_rules from session.sessions
         where community_id = $1::uuid and id = $2::uuid""",
      @[textParam(communityId), textParam(sessionId)])
    if rulesRow.isNone:
      outcome = ssNotFound
      return
    let rules = parseSnapshotNode(parseJson(rulesRow.get.get("scoring_rules")))
    if flat and not flatScoreAllowed(rules):
      verdict = SetVerdict(error: seSetsRequired)
      outcome = ssInvalid
      return
    verdict = validateSets(rules, sets)
    if verdict.error != seOk:
      outcome =
        if verdict.error in {seTooManySets, seSetAfterEnd}: ssInvalidSequence
        else: ssInvalid
      return
    if not gameExists(conn, communityId, sessionId, key.get):
      outcome = ssNotFound
      return
    let allowed = gate(conn, communityId, sessionId, expectedVersion)
    if allowed != ssOk:
      outcome = allowed
      return
    if not bump(conn, communityId, sessionId, expectedVersion):
      outcome = ssStale
      return
    clearSets(conn, communityId, sessionId, key.get[0], key.get[1])
    for index, entry in sets:
      discard conn.execUpdate(
        """insert into session.game_sets
             (community_id, session_id, round_no, court_no, set_no,
              score_a, score_b)
           values ($1::uuid, $2::uuid, $3, $4, $5, $6, $7)""",
        @[textParam(communityId), textParam(sessionId),
          intParam(key.get[0].int64), intParam(key.get[1].int64),
          intParam((index + 1).int64), intParam(entry.a.int64),
          intParam(entry.b.int64)])
    let status = if matchComplete(rules, sets): "played" else: "scheduled"
    discard setGameStatus(conn, communityId, sessionId, key.get[0], key.get[1],
      status))
  (status: outcome, verdict: verdict)

proc setScore*(db: Db, communityId, sessionId, gameKey: string,
               expectedVersion, scoreA, scoreB: int): ScheduleStatus =
  ## The flat body stays for single-set sessions; it is one set. The range and
  ## tie come from `validSet`, the same rule `setSets` applies.
  let rules = sessionRules(db, communityId, sessionId)
  if rules.isNone:
    return ssNotFound
  if validSet(rules.get, SetScore(a: scoreA, b: scoreB)) != seOk:
    return ssInvalid
  setSets(db, communityId, sessionId, gameKey, expectedVersion,
    @[SetScore(a: scoreA, b: scoreB)], flat = true).status

proc setPlayed*(db: Db, communityId, sessionId, gameKey: string,
                expectedVersion: int, played: bool): ScheduleStatus =
  ## v1 kept a played flag apart from the score: a host can mark a game played
  ## before entering the score. The status carries it; scores stay cleared.
  let key = parseGameKey(gameKey)
  if key.isNone:
    return ssInvalid
  var outcome = ssOk
  db.tx(proc(conn: DbConn) =
    if not gameExists(conn, communityId, sessionId, key.get):
      outcome = ssNotFound
      return
    let allowed = gate(conn, communityId, sessionId, expectedVersion)
    if allowed != ssOk:
      outcome = allowed
      return
    if played and conn.queryOne(
        """select 1 as ok from session.game_sets
           where community_id = $1::uuid and session_id = $2::uuid
             and round_no = $3 and court_no = $4 limit 1""",
        @[textParam(communityId), textParam(sessionId),
          intParam(key.get[0].int64), intParam(key.get[1].int64)]).isSome:
      # Marking a scored match played would erase the sets. Clearing it first is
      # an explicit choice, not a side effect of one click.
      outcome = ssHasSets
      return
    if not bump(conn, communityId, sessionId, expectedVersion):
      outcome = ssStale
      return
    clearSets(conn, communityId, sessionId, key.get[0], key.get[1])
    let status = if played: "played" else: "scheduled"
    let updated = setGameStatus(conn, communityId, sessionId, key.get[0],
      key.get[1], status)
    if updated == 0:
      outcome = ssNotFound
      return)
  if outcome != ssOk: return outcome
  ssOk

proc setSkips*(db: Db, communityId, sessionId, gameKey: string,
               expectedVersion: int, playerIds: seq[string]): ScheduleStatus =
  ## Per-player skip: the game stays scheduled/played, only the named players
  ## are excluded from that game's tally. An empty list clears the skips.
  let key = parseGameKey(gameKey)
  if key.isNone:
    return ssInvalid
  var unique: seq[string] = @[]
  for playerId in playerIds:
    if playerId notin unique:
      unique.add(playerId)
  if countKnownPlayers(db, communityId, unique) != unique.len:
    return ssUnknownPlayer
  var outcome = ssOk
  db.tx(proc(conn: DbConn) =
    let game = conn.queryOne(
      """select 1 as ok from session.games
         where community_id = $1::uuid and session_id = $2::uuid
           and round_no = $3 and court_no = $4""",
      @[textParam(communityId), textParam(sessionId),
        intParam(key.get[0].int64), intParam(key.get[1].int64)])
    if game.isNone:
      outcome = ssNotFound
      return
    for playerId in unique:
      let participant = conn.queryOne(
        """select 1 as ok from session.participants
           where community_id = $1::uuid and session_id = $2::uuid
             and player_id = $3::uuid""",
        @[textParam(communityId), textParam(sessionId), textParam(playerId)])
      if participant.isNone:
        outcome = ssNotParticipant
        return
    let allowed = gate(conn, communityId, sessionId, expectedVersion)
    if allowed != ssOk:
      outcome = allowed
      return
    if not bump(conn, communityId, sessionId, expectedVersion):
      outcome = ssStale
      return
    discard conn.execUpdate(
      """delete from session.game_skips
         where community_id = $1::uuid and session_id = $2::uuid
           and round_no = $3 and court_no = $4""",
      @[textParam(communityId), textParam(sessionId),
        intParam(key.get[0].int64), intParam(key.get[1].int64)])
    for playerId in unique:
      discard conn.execUpdate(
        """insert into session.game_skips
             (community_id, session_id, round_no, court_no, player_id)
           values ($1::uuid, $2::uuid, $3, $4, $5::uuid)
           on conflict do nothing""",
        @[textParam(communityId), textParam(sessionId),
          intParam(key.get[0].int64), intParam(key.get[1].int64),
          textParam(playerId)])
    discard clearStaleSkips(conn, communityId, sessionId))
  if outcome != ssOk: return outcome
  ssOk

proc skipGame*(db: Db, communityId, sessionId, gameKey: string,
               expectedVersion: int): ScheduleStatus =
  let key = parseGameKey(gameKey)
  if key.isNone:
    return ssInvalid
  var outcome = ssOk
  db.tx(proc(conn: DbConn) =
    if not gameExists(conn, communityId, sessionId, key.get):
      outcome = ssNotFound
      return
    let allowed = gate(conn, communityId, sessionId, expectedVersion)
    if allowed != ssOk:
      outcome = allowed
      return
    if not bump(conn, communityId, sessionId, expectedVersion):
      outcome = ssStale
      return
    let updated = setGameStatus(conn, communityId, sessionId, key.get[0],
      key.get[1], "cancelled")
    if updated == 0:
      outcome = ssNotFound
      return
    # A cancelled game has no result; keeping the sets would leave the results
    # view reporting a winner for a match the session cancelled.
    clearSets(conn, communityId, sessionId, key.get[0], key.get[1]))
  if outcome != ssOk: return outcome
  ssOk

proc listParticipants*(db: Db, communityId, sessionId: string): seq[JsonNode] =
  for row in db.query(
    """select p.id as player_id, p.canonical_name, p.tier,
              sp.is_absent
       from session.participants sp
       join player.players p on p.id = sp.player_id
       where sp.community_id = $1::uuid and sp.session_id = $2::uuid
       order by p.canonical_name""",
    @[textParam(communityId), textParam(sessionId)]):
    result.add(%*{
      "playerId": row.get("player_id"),
      "name": row.get("canonical_name"),
      "tier": if row["tier"].isNone: newJNull() else: %row.get("tier"),
      "absent": row.get("is_absent") == "t",
    })
