import { describe, expect, it } from 'vitest'
import { initState, recordScheduledGame, teamAdjustment } from './index'
import { scoringWeightsFrom, SCORING_CONFIG_KEYS, type ScoringWeights } from '../config/generator'

const WEIGHTS: ScoringWeights = {
  partnerPenalty: 3,
  opponentPenalty: 1,
  tierDiffWeight: 2,
  carryBonus: 4,
  sameTierBonus: 2,
  overCarryPenalty: 2,
}

describe('carry rules in the team score', () => {
  const tiers: Record<string, number> = { zed: 8, ana: 7, ana2: 7, budi: 3, lo: 3 }

  it('pays the carry bonus for the first carry up and the first carry down', () => {
    const state = initState(Object.keys(tiers))
    // ana (7) is the higher player and budi (3) the lower one: both roles are new.
    expect(teamAdjustment(['ana', 'budi'], state, tiers, WEIGHTS)).toBe(-8)
  })

  it('charges the over-carry penalty for a second carry of the same kind', () => {
    const state = initState(Object.keys(tiers))
    recordScheduledGame('ana', 'budi', 'ana2', 'lo', tiers, state)
    // ana already carried once and budi was already carried once.
    expect(teamAdjustment(['ana', 'budi'], state, tiers, WEIGHTS)).toBe(4)
  })

  it('leaves a repeat carry free when the over-carry penalty is zero', () => {
    const state = initState(Object.keys(tiers))
    recordScheduledGame('ana', 'budi', 'ana2', 'lo', tiers, state)
    const free = { ...WEIGHTS, overCarryPenalty: 0 }
    expect(teamAdjustment(['ana', 'budi'], state, tiers, free)).toBe(0)
  })

  it('rewards a same-tier pair only after both players have had both carry roles', () => {
    const state = initState(Object.keys(tiers))

    // Game 1: ana carries budi up; ana2 carries lo up.
    recordScheduledGame('ana', 'budi', 'ana2', 'lo', tiers, state)
    expect(teamAdjustment(['ana', 'ana2'], state, tiers, WEIGHTS)).toBe(0)

    // Game 2: zed carries ana down; ana2 is carried down by zed in game 3.
    recordScheduledGame('zed', 'ana', 'ana2', 'lo', tiers, state)
    expect(teamAdjustment(['ana', 'ana2'], state, tiers, WEIGHTS)).toBe(0)

    // Game 3: zed carries ana2 down, so both ana and ana2 have had both roles.
    recordScheduledGame('zed', 'ana2', 'ana', 'lo', tiers, state)
    expect(teamAdjustment(['ana', 'ana2'], state, tiers, WEIGHTS)).toBe(-2)
  })
})

describe('scoringWeightsFrom', () => {
  const effective = Object.fromEntries(
    Object.values(SCORING_CONFIG_KEYS).map((key, index) => [key, { value: index + 1 }]),
  )

  it('reads every weight from its registry key', () => {
    expect(scoringWeightsFrom(effective)).toEqual({
      partnerPenalty: 1,
      opponentPenalty: 2,
      tierDiffWeight: 3,
      carryBonus: 4,
      sameTierBonus: 5,
      overCarryPenalty: 6,
    })
  })

  it('fails closed when a weight is missing instead of using a value from code', () => {
    const partial = { ...effective }
    delete partial[SCORING_CONFIG_KEYS.carryBonus]
    expect(() => scoringWeightsFrom(partial)).toThrow(SCORING_CONFIG_KEYS.carryBonus)
  })
})
