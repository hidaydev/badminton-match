// src/components/tierLadder.ts: the 8-band player tier ladder (D..A+) as data.
// It sits apart from TierBadge.tsx so the component file exports only the
// component (react-refresh).
//
// Each band keeps its own metal tone: graphite (D), bronze (C), gold (B) and
// champagne and platinum at the top (A, A+). Only the medal reads these; the
// text and pill tier labels keep their own palette in legacy/config/tiers.ts.

export const TIER_CODES = ['D', 'D+', 'C', 'C+', 'B', 'B+', 'A', 'A+'] as const
export type TierCode = (typeof TIER_CODES)[number]

export interface TierStyle {
  /** Metal tone. Applied as `color`; the medal gradients read `currentColor`. */
  metal: string
  /** Label ink on the medal face. */
  ink: string
}

// Label ink is `text-fg` on the dark bands and `text-ground` on the bright
// bands. WCAG contrast, base tone and with a 16 % white highlight at the centre:
// D 11.96 / 7.20, D+ 6.27 / 7.77, C 7.61 / 4.98, C+ 5.22 / 6.68,
// B 7.45 / 8.87, B+ 10.12 / 11.27, A 14.11 / 14.90, A+ 16.04 / 16.63.
export const TIER_STYLES: Record<TierCode, TierStyle> = {
  D: { metal: 'text-slate-600', ink: 'text-fg' },
  'D+': { metal: 'text-slate-400', ink: 'text-ground' },
  C: { metal: 'text-amber-800', ink: 'text-fg' },
  'C+': { metal: 'text-amber-600', ink: 'text-ground' },
  B: { metal: 'text-yellow-500', ink: 'text-ground' },
  'B+': { metal: 'text-yellow-400', ink: 'text-ground' },
  A: { metal: 'text-yellow-200', ink: 'text-ground' },
  'A+': { metal: 'text-slate-100', ink: 'text-ground' },
}

/** Medal width in px per size. Height follows the √3 : 2 hexagon ratio. */
export const TIER_BADGE_WIDTH = { sm: 24, md: 40 } as const
