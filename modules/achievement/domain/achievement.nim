## Badge catalog and the threshold rule. The numeric ladders are data: their
## rungs are the `achievement.definitions` rows (read by the backfill through
## `ladderBadge`), so a threshold edit changes the awards and the shelf together.
## The tier ladder is a rule (class floor and class levels) and stays here.
##
## A badge key encodes the metric and the level reached: `sessions:10`,
## `games:25`, `rank:3`. Tier badges read better with the class name in the key
## (`tier:C`) while their threshold stays the numeric class level.

import std/[algorithm, options, strutils]

type
  Category* = enum
    acAttendance = "attendance"
    acVolume = "volume"
    acOpponent = "opponent"
    acTournament = "tournament"
    acTier = "tier"
    acRank = "rank"
    acSocial = "social"

  Metric* = enum
    mcSessions, mcStreak, mcGames, mcWins, mcOpponents, mcPartners,
    mcTournaments, mcTier, mcRank

  Badge* = object
    key*: string
    category*: Category
    metric*: Metric
    threshold*: int

  Facts* = object
    ## Everything the rules need about one player, already aggregated.
    playerId*: string
    sessions*: int
    streak*: int
    games*: int
    wins*: int
    opponents*: int
    partners*: int
    tournaments*: int
    tierLevel*: int
    rank*: int
    ## Longest run of event dates spent at rank 3 or better, and the date that
    ## run ended. Zero means no run; the writer turns it into `rank_streak:<n>`.
    rankStreak*: int
    rankStreakEnd*: string

const tierClasses = [("D", 1), ("D+", 2), ("C", 3), ("C+", 4),
                     ("B", 5), ("B+", 6), ("A", 7), ("A+", 8)]

proc tierLevel*(tier: string): int =
  ## Skill class ordinal, lowest first. An empty or unknown class is zero, so
  ## an unrated player earns no tier badge.
  for (name, level) in tierClasses:
    if name == tier:
      return level
  0

proc metricValue*(facts: Facts, metric: Metric): int =
  case metric
  of mcSessions: facts.sessions
  of mcStreak: facts.streak
  of mcGames: facts.games
  of mcWins: facts.wins
  of mcOpponents: facts.opponents
  of mcPartners: facts.partners
  of mcTournaments: facts.tournaments
  of mcTier: facts.tierLevel
  of mcRank: facts.rank

proc qualifies*(badge: Badge, facts: Facts): bool =
  ## Rank is the one inverted metric: a lower number is the better result.
  if badge.metric == mcRank:
    facts.rank > 0 and facts.rank <= badge.threshold
  else:
    metricValue(facts, badge.metric) >= badge.threshold

proc addTiers(result: var seq[Badge]) =
  ## Classes below C earn no tier badge (see `catalog`).
  const floor = 3
  for (name, level) in tierClasses:
    if level >= floor:
      result.add(Badge(key: "tier:" & name, category: acTier, metric: mcTier,
        threshold: level))

proc catalog*(rungs: openArray[Badge]): seq[Badge] =
  ## `rungs` are the ladder rows the caller read from `achievement.definitions`
  ## (see `ladderBadge`), in the order they should be checked. Tier badges are
  ## appended here: the lowest class is C, so a D player still has a target,
  ## and a badge for simply being on the roster would be noise.
  result = @rungs
  result.addTiers()

proc awardedKeys*(facts: Facts, badges: openArray[Badge]): seq[string] =
  ## Every badge in `badges` the player qualifies for right now, in that order.
  for badge in badges:
    if badge.qualifies(facts):
      result.add(badge.key)

const medalTierNames* = ["Bronze", "Silver", "Gold", "Platinum", "Onyx"]

proc keyMetric*(key: string): string =
  ## The family prefix before the colon: `sessions:10` -> `sessions`.
  let colon = key.find(':')
  if colon < 0: key else: key[0 ..< colon]

proc keySuffix*(key: string): string =
  let colon = key.find(':')
  if colon < 0 or colon + 1 >= key.len: "" else: key[colon + 1 .. ^1]

proc ladderMetric(family: string): Option[Metric] =
  ## The families whose rows are rungs. Tier is not one (tiers come from
  ## `tierClasses`), and the rank-streak family is measured by the backfill.
  case family
  of "sessions": some(mcSessions)
  of "streak": some(mcStreak)
  of "games": some(mcGames)
  of "wins": some(mcWins)
  of "opponents": some(mcOpponents)
  of "partners": some(mcPartners)
  of "tournaments": some(mcTournaments)
  of "rank": some(mcRank)
  else: none(Metric)

proc ladderBadge*(key, category: string, threshold: int): Option[Badge] =
  ## One `achievement.definitions` row as a rung. The threshold column is the
  ## number awarded; rows outside the rung families yield none.
  let metric = ladderMetric(keyMetric(key))
  if metric.isNone:
    return none(Badge)
  some(Badge(key: key, category: parseEnum[Category](category),
    metric: metric.get, threshold: threshold))

proc ladderFor*(metric: string, thresholds: seq[int]): seq[int] =
  ## Medal ladder order. Rank improves downward (10 is the loosest rung, 1 the
  ## best); every other metric climbs.
  result = thresholds
  result.sort(proc(a, b: int): int = cmp(a, b))
  if metric == "rank":
    result.reverse

proc ladderLevel*(metric: string, threshold: int, ladder: seq[int]): int =
  ## 1-based rung on the five-name ladder, or 0 when the family has no ladder.
  ## Tier keys carry their level in the key suffix, so they stay unlevelled.
  ## A rank-streak row stores the best run, not the rung, so it counts every
  ## rung the run has passed.
  if metric == "tier" or ladder.len < 2 or ladder.len > medalTierNames.len:
    return 0
  if metric == "rank_streak":
    for index, value in ladder:
      if threshold >= value: result = index + 1
    return
  for index, value in ladder:
    if value == threshold:
      return index + 1
  0

proc nextTarget*(metric: string, threshold: int, ladder: seq[int]): Option[int] =
  ## The next rung in ladder order, or none at the top of the family.
  if metric == "tier" or ladder.len < 2:
    return none(int)
  if metric == "rank_streak":
    for value in ladder:
      if value > threshold: return some(value)
    return none(int)
  for index, value in ladder:
    if value == threshold and index + 1 < ladder.len:
      return some(ladder[index + 1])
  none(int)

proc achievementTitle*(key, category: string, threshold: int): string =
  ## Deterministic English copy derived from the key; no lore is invented.
  let metric = keyMetric(key)
  let suffix = keySuffix(key)
  case metric
  of "sessions": "Sessions " & $threshold
  of "streak": "Streak " & $threshold
  of "games": "Games " & $threshold
  of "wins": "Wins " & $threshold
  of "opponents": "Opponents " & $threshold
  of "partners": "Partners " & $threshold
  of "tournaments": "Tournaments " & $threshold
  of "rank": "Rank Top " & $threshold
  of "rank_streak": "Rank streak " & $threshold
  of "tier": "Tier " & suffix
  else: capitalizeAscii(category) & " " & $threshold

proc achievementDetail*(key, category: string, threshold: int): string =
  let metric = keyMetric(key)
  let suffix = keySuffix(key)
  case metric
  of "sessions": "Attend " & $threshold & " sessions."
  of "streak": "Attend " & $threshold & " sessions in a row."
  of "games": "Play " & $threshold & " games."
  of "wins": "Win " & $threshold & " games."
  of "opponents": "Face " & $threshold & " different opponents."
  of "partners": "Partner with " & $threshold & " different players."
  of "tournaments": "Join " & $threshold & " tournaments."
  of "rank": "Reach rank " & $threshold & " or better."
  of "rank_streak": "Hold a ranked position for " & $threshold & " sessions in a row."
  of "tier": "Reach tier " & suffix & "."
  else: "Reach " & $threshold & " " & category & "."
