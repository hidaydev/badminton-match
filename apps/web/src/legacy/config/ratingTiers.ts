// src/config/ratingTiers.ts — tier rating 8-band (TIER_8_UNIFICATION.md §3.2).
// Bands: D ≤1199 · D+ 1200-1299 · C 1300-1499 · C+ 1500-1599
//        B 1600-1799 · B+ 1800-1899 · A 1900-2099 · A+ ≥2100
// Palet graphite+gold (tanpa indigo/violet — aturan redesign).

export type RatingTier = 'D' | 'D+' | 'C' | 'C+' | 'B' | 'B+' | 'A' | 'A+'

export const RATING_TIER_BADGE_COLORS: Record<RatingTier, string> = {
  'D': 'bg-elevated text-fg-dim border-border',
  'D+': 'bg-elevated text-fg border-border',
  'C': 'bg-info/15 text-info border-info/30',
  'C+': 'bg-info/20 text-info border-info/45',
  'B': 'bg-warning/15 text-warning border-warning/30',
  'B+': 'bg-warning/20 text-warning border-warning/45',
  'A': 'bg-accent/15 text-accent border-accent/40',
  'A+': 'bg-accent/25 text-accent border-accent/60',
}

export const ALL_RATING_TIERS: RatingTier[] = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D']
