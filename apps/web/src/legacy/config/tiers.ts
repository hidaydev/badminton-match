import type { Tier } from '../types'

// 8-tier (TIER_8_UNIFICATION.md): 1=D, 2=D+, 3=C, 4=C+, 5=B, 6=B+, 7=A, 8=A+

/** Semua tier numerik, urut dari terendah ke tertinggi. */
export const TIERS: Tier[] = [1, 2, 3, 4, 5, 6, 7, 8]

export const TIER_LABELS: Record<number, string> = {
  1: 'D', 2: 'D+', 3: 'C', 4: 'C+', 5: 'B', 6: 'B+', 7: 'A', 8: 'A+',
}

export const TIER_COLORS: Record<number, string> = {
  1: 'text-fg-dim',
  2: 'text-fg',
  3: 'text-info/85',
  4: 'text-info',
  5: 'text-warning/85',
  6: 'text-warning',
  7: 'text-accent/85',
  8: 'text-accent',
}

export const TIER_BADGE_COLORS: Record<number, string> = {
  1: 'bg-elevated text-fg-dim border-border-subtle',
  2: 'bg-elevated text-fg border-border',
  3: 'bg-info/15 text-info border-info/30',
  4: 'bg-info/20 text-info border-info/45',
  5: 'bg-warning/15 text-warning border-warning/30',
  6: 'bg-warning/20 text-warning border-warning/45',
  7: 'bg-accent/15 text-accent border-accent/40',
  8: 'bg-accent/25 text-accent border-accent/60',
}

// Selected/active pill: dark `text-ground` ink on bright semantic bands clears
// WCAG AA contrast; D uses elevated graphite surface with `text-fg`.
export const TIER_ACTIVE: Record<number, string> = {
  1: 'bg-elevated text-fg border border-border',
  2: 'bg-fg-dim text-ground',
  3: 'bg-info/85 text-ground',
  4: 'bg-info text-ground',
  5: 'bg-warning/85 text-ground',
  6: 'bg-warning text-ground',
  7: 'bg-accent/85 text-ground',
  8: 'bg-accent text-ground',
}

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
