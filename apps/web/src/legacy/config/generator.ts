// src/config/generator.ts
// Constants for the schedule generator algorithm. The scoring weights are not
// here: they are community settings in platform.config (session.generator_*),
// read through GET /c/{slug}/config and handed to generate() as ScoringWeights.

/** Default tier when player tier is unknown. */
export const DEFAULT_TIER = 5 // 8-tier: 5 = B (upper-middle; TIER_8_UNIFICATION)

/** Number of random shuffles to try when grouping players into courts. */
export const GROUPING_TRIES = 40

/** Maximum number of candidate players to consider when filling empty slots. */
export const FILL_CANDIDATES = 8

/** Maximum generation attempts in the retry loop. */
export const MAX_GENERATION_ATTEMPTS = 30

/** Scoring weights for one generation run. The lowest total score wins. */
export interface ScoringWeights {
  /** Penalty per repeated partner pairing. */
  partnerPenalty: number
  /** Penalty per repeated opponent pairing. */
  opponentPenalty: number
  /** Penalty per tier point of difference between the two teams. */
  tierDiffWeight: number
  /** Bonus for a player's first carry up or first carry down. */
  carryBonus: number
  /** Bonus for a same-tier pair once both players already have their carry roles. */
  sameTierBonus: number
  /** Penalty for a second carry up or carry down for the same player. */
  overCarryPenalty: number
}

/** The registry key behind each weight (modules/platform/config/registry.nim). */
export const SCORING_CONFIG_KEYS: Readonly<Record<keyof ScoringWeights, string>> = {
  partnerPenalty: 'session.generator_partner_penalty',
  opponentPenalty: 'session.generator_opponent_penalty',
  tierDiffWeight: 'session.generator_tier_diff_weight',
  carryBonus: 'session.generator_carry_bonus',
  sameTierBonus: 'session.generator_same_tier_bonus',
  overCarryPenalty: 'session.generator_over_carry_penalty',
}

/**
 * Builds the scoring weights from the community's effective config. It fails
 * closed: a missing or non-numeric weight throws, because a silent fallback
 * would generate schedules with values nobody configured.
 */
export function scoringWeightsFrom(
  effective: Readonly<Record<string, { value: unknown } | undefined>>,
): ScoringWeights {
  const read = (field: keyof ScoringWeights): number => {
    const key = SCORING_CONFIG_KEYS[field]
    const value = effective[key]?.value
    if (typeof value !== 'number') throw new Error(`community config ${key} is missing`)
    return value
  }
  return {
    partnerPenalty: read('partnerPenalty'),
    opponentPenalty: read('opponentPenalty'),
    tierDiffWeight: read('tierDiffWeight'),
    carryBonus: read('carryBonus'),
    sameTierBonus: read('sameTierBonus'),
    overCarryPenalty: read('overCarryPenalty'),
  }
}
