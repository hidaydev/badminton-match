import { describe, expect, it } from 'vitest'
import type { PlayerRecap } from '../../queries/endpoints'
import { recapHasActivity, recapHasTournaments, winRatePercent } from './recapView'

const base: PlayerRecap = {
  year: 2026,
  sessions: 4,
  games: 10,
  wins: 6,
  losses: 4,
  topPartner: null,
  topOpponent: null,
  tournaments: 0,
  tournamentWins: 0,
  badges: 2,
  bestStreak: 3,
}

describe('winRatePercent', () => {
  it('rounds to a whole percent', () => {
    expect(winRatePercent(2, 3)).toBe(67)
    expect(winRatePercent(6, 10)).toBe(60)
  })

  it('has no rate without games', () => {
    expect(winRatePercent(0, 0)).toBeNull()
  })
})

describe('recapHasActivity', () => {
  it('is false without a recap, so the card stays hidden', () => {
    expect(recapHasActivity(null)).toBe(false)
  })

  it('is false for a year with no sessions', () => {
    expect(recapHasActivity({ ...base, sessions: 0, games: 0, wins: 0, losses: 0 })).toBe(false)
  })

  it('is true once the player has a session in the year', () => {
    expect(recapHasActivity(base)).toBe(true)
  })
})

describe('recapHasTournaments', () => {
  it('shows the tournament block only when a tournament was played', () => {
    expect(recapHasTournaments(base)).toBe(false)
    expect(recapHasTournaments({ ...base, tournaments: 1, tournamentWins: 2 })).toBe(true)
  })
})
