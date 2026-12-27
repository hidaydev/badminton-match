import type { Tier } from '../types'
import { TIER_CODES, TIER_STYLES, type TierStyle } from '../../components/tierLadder'

// 8-tier (TIER_8_UNIFICATION.md): 1=D, 2=D+, 3=C, 4=C+, 5=B, 6=B+, 7=A, 8=A+

/** All numeric tiers, ordered from lowest to highest. */
export const TIERS: Tier[] = [1, 2, 3, 4, 5, 6, 7, 8]

export const TIER_LABELS: Record<number, string> = {
  1: 'D', 2: 'D+', 3: 'C', 4: 'C+', 5: 'B', 6: 'B+', 7: 'A', 8: 'A+',
}

// Every per-tier class is derived from the shared tier ladder, so a plain label,
// a chip and the medal carry the same tone per tier.
const byTier = (pick: (style: TierStyle) => string): Record<number, string> =>
  Object.fromEntries(TIER_CODES.map((code, i) => [i + 1, pick(TIER_STYLES[code])]))

// Plain text tone on the surface (list letters, the slot picker).
export const TIER_COLORS: Record<number, string> = byTier((style) => style.text)

export const TIER_BADGE_COLORS: Record<number, string> = byTier((style) => style.pill)

// Selected pill: the tone as a solid fill with its ink. Contrast is checked in
// components/tierLadder.ts.
export const TIER_ACTIVE: Record<number, string> = byTier((style) => style.active)

export const TIER_NAMES: Record<number, string> = {
  1: 'Beginner',
  2: 'Novice',
  3: 'Recreational',
  4: 'Improving',
  5: 'Intermediate',
  6: 'Advanced',
  7: 'Expert',
  8: 'Elite',
}
