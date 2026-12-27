// src/config/ratingTiers.ts — tier rating 8-band (TIER_8_UNIFICATION.md §3.2).
// Bands: D ≤1199 · D+ 1200-1299 · C 1300-1499 · C+ 1500-1599
//        B 1600-1799 · B+ 1800-1899 · A 1900-2099 · A+ ≥2100
// Palette: graphite + gold, with no indigo or violet (redesign rule).
// The tone per band lives in components/tierLadder (TIER_STYLES).
import type { TierCode } from '../../components/tierLadder'

export type RatingTier = TierCode

export const ALL_RATING_TIERS: RatingTier[] = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D']
