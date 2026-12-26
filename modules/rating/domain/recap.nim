## The personal year recap is a read over the same games the career card counts:
## approved sessions, played games, skipped games excluded. The SQL that gathers
## the rows lives in rating/recap.nim. This file is the pure part: the tally, the
## streak reading and the window that decides whether the recap is served.

import std/[algorithm, strutils, tables]

type
  RecapGame* = object
    ## One game the player took part in. `mate` is empty when no teammate is
    ## recorded, and `won` is the player's own side.
    mate*: string
    opponents*: seq[string]
    won*: bool

  Pairing* = object
    ## Games and wins shared with one other player. For an opponent, `wins` is
    ## how often the player beat them.
    playerId*: string
    games*: int
    wins*: int

  RecapTally* = object
    games*: int
    wins*: int
    partners*: seq[Pairing] ## most games first, then most wins, then id
    opponents*: seq[Pairing] ## same order as partners

proc rankPairings(pairings: seq[Pairing]): seq[Pairing] =
  result = pairings
  result.sort(proc (a, b: Pairing): int =
    result = cmp(b.games, a.games)
    if result == 0: result = cmp(b.wins, a.wins)
    if result == 0: result = cmp(a.playerId, b.playerId))

proc bump(table: var Table[string, Pairing], playerId: string, won: bool) =
  var entry = table.getOrDefault(playerId, Pairing(playerId: playerId))
  inc entry.games
  if won: inc entry.wins
  table[playerId] = entry

proc tallyRecap*(games: openArray[RecapGame]): RecapTally =
  ## Counts the player's games and wins, then ranks the teammates and opponents
  ## they met. The ranking is total, so the top partner is the same every time.
  var partners = initTable[string, Pairing]()
  var opponents = initTable[string, Pairing]()
  for game in games:
    inc result.games
    if game.won: inc result.wins
    if game.mate.len > 0:
      partners.bump(game.mate, game.won)
    for opponent in game.opponents:
      opponents.bump(opponent, game.won)
  for entry in partners.values:
    result.partners.add(entry)
  for entry in opponents.values:
    result.opponents.add(entry)
  result.partners = rankPairings(result.partners)
  result.opponents = rankPairings(result.opponents)

proc bestStreak*(badgeKeys: openArray[string]): int =
  ## The longest attendance run among the `streak:N` badges earned in the year,
  ## or 0 when none was earned. Other badge keys do not count.
  const prefix = "streak:"
  for key in badgeKeys:
    if key.startsWith(prefix):
      try:
        result = max(result, parseInt(key[prefix.len .. ^1]))
      except ValueError:
        discard

proc recapOpen*(today, openUntil: string): bool =
  ## Both are community-local calendar days in ISO form, so a string comparison
  ## is a date comparison. The last day itself is still open, and an empty or
  ## malformed bound closes the recap rather than leaving it open.
  today.len == 10 and openUntil.len == 10 and today <= openUntil

proc yearBounds*(year: int): (string, string) =
  ## A half-open range of calendar days: [first day, first day of next year).
  ($year & "-01-01", $(year + 1) & "-01-01")
