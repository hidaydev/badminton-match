## The pure part of the year recap: the tally, the streak reading and the window.
## The SQL that feeds it is covered by the integration suite.

import std/unittest
import ../domain/recap

suite "year recap tally":
  test "no games gives an empty tally with no top partner":
    let tally = tallyRecap(@[])
    check tally.games == 0
    check tally.wins == 0
    check tally.partners.len == 0
    check tally.opponents.len == 0

  test "counts games and wins for the player's side":
    let tally = tallyRecap(@[
      RecapGame(mate: "b", opponents: @["c", "d"], won: true),
      RecapGame(mate: "b", opponents: @["c", "d"], won: false),
      RecapGame(mate: "e", opponents: @["c", "f"], won: true),
    ])
    check tally.games == 3
    check tally.wins == 2

  test "a game with no recorded teammate does not add a partner":
    let tally = tallyRecap(@[
      RecapGame(mate: "", opponents: @["c", "d"], won: true),
    ])
    check tally.games == 1
    check tally.partners.len == 0
    check tally.opponents.len == 2

  test "partners rank by games, then wins, then id":
    let tally = tallyRecap(@[
      RecapGame(mate: "z", opponents: @[], won: true),
      RecapGame(mate: "z", opponents: @[], won: false),
      RecapGame(mate: "a", opponents: @[], won: true),
      RecapGame(mate: "a", opponents: @[], won: true),
      RecapGame(mate: "m", opponents: @[], won: true),
    ])
    check tally.partners[0].playerId == "a"
    check tally.partners[0].games == 2
    check tally.partners[0].wins == 2
    check tally.partners[1].playerId == "z"
    check tally.partners[2].playerId == "m"

  test "opponent wins count how often the player beat them":
    let tally = tallyRecap(@[
      RecapGame(mate: "", opponents: @["x"], won: true),
      RecapGame(mate: "", opponents: @["x"], won: false),
      RecapGame(mate: "", opponents: @["x"], won: true),
    ])
    check tally.opponents.len == 1
    check tally.opponents[0].games == 3
    check tally.opponents[0].wins == 2

suite "year recap streak":
  test "the longest streak badge wins":
    check bestStreak(@["streak:3", "streak:12", "streak:5"]) == 12

  test "no streak badge gives zero":
    check bestStreak(@["sessions:10", "games:25"]) == 0
    check bestStreak(@[]) == 0

  test "a malformed streak key is ignored, not fatal":
    check bestStreak(@["streak:", "streak:x", "streak:8"]) == 8

suite "year recap window":
  test "the last day itself is still open":
    check recapOpen("2026-12-31", "2026-12-31")

  test "the day after the last day is closed":
    check not recapOpen("2027-01-01", "2026-12-31")

  test "an empty or malformed bound closes the recap":
    check not recapOpen("2026-12-26", "")
    check not recapOpen("2026-12-26", "2026-12")
    check not recapOpen("", "2026-12-31")

  test "the year bounds are a half-open range of calendar days":
    let (fromDay, toDay) = yearBounds(2026)
    check fromDay == "2026-01-01"
    check toDay == "2027-01-01"
