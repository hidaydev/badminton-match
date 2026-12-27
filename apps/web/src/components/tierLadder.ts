// src/components/tierLadder.ts: the 8-band player tier ladder (D..A+) as data.
// It sits apart from TierBadge.tsx so the component file exports only the
// component (react-refresh), and so legacy config can derive its classes from
// the same ladder without importing a component file's internals.
//
// Each band keeps its own metal tone: graphite (D), bronze (C), gold (B) and
// champagne and platinum at the top (A, A+). Only tokens from index.css @theme
// are used, so the palette guard stays green.

export const TIER_CODES = ['D', 'D+', 'C', 'C+', 'B', 'B+', 'A', 'A+'] as const
export type TierCode = (typeof TIER_CODES)[number]

export interface TierStyle {
  /** Metal tone. Applied as `color`; the medal gradients read `currentColor`. */
  metal: string
  /** Label ink on the medal face. */
  ink: string
  /** Plain text tone on the page surface (lists, pickers). Same hue as `pill`. */
  text: string
  /** Compact pill: background, text and border for chip-sized tier labels. */
  pill: string
  /** Selected pill: solid tone with its ink. */
  active: string
}

// Label ink is `text-fg` on the dark bands and `text-ground` on the bright
// bands. WCAG contrast, base tone and with a 16 % white highlight at the centre:
// D 11.96 / 7.20, D+ 6.27 / 7.77, C 7.61 / 4.98, C+ 5.22 / 6.68,
// B 7.45 / 8.87, B+ 10.12 / 11.27, A 14.11 / 14.90, A+ 16.04 / 16.63.
// Pill text clears 6.4:1 over its own tinted background; selected ink clears 5.2:1.
// Plain `text` clears 6.7:1 on both surface and elevated.
export const TIER_STYLES: Record<TierCode, TierStyle> = {
  D: {
    metal: 'text-slate-600',
    ink: 'text-fg',
    text: 'text-slate-300',
    pill: 'bg-slate-600/40 text-slate-300 border-slate-500',
    active: 'bg-elevated text-fg border border-border',
  },
  'D+': {
    metal: 'text-slate-400',
    ink: 'text-ground',
    text: 'text-slate-200',
    pill: 'bg-slate-400/25 text-slate-200 border-slate-400/60',
    active: 'bg-fg-dim text-ground',
  },
  C: {
    metal: 'text-amber-800',
    ink: 'text-fg',
    text: 'text-amber-400',
    pill: 'bg-amber-800/40 text-amber-400 border-amber-700',
    active: 'bg-amber-800 text-fg',
  },
  'C+': {
    metal: 'text-amber-600',
    ink: 'text-ground',
    text: 'text-amber-300',
    pill: 'bg-amber-600/30 text-amber-300 border-amber-600',
    active: 'bg-amber-600 text-ground',
  },
  B: {
    metal: 'text-yellow-500',
    ink: 'text-ground',
    text: 'text-yellow-300',
    pill: 'bg-yellow-500/25 text-yellow-300 border-yellow-500/60',
    active: 'bg-yellow-500 text-ground',
  },
  'B+': {
    metal: 'text-yellow-400',
    ink: 'text-ground',
    text: 'text-yellow-200',
    pill: 'bg-yellow-400/20 text-yellow-200 border-yellow-400/50',
    active: 'bg-yellow-400 text-ground',
  },
  A: {
    metal: 'text-yellow-200',
    ink: 'text-ground',
    text: 'text-yellow-100',
    pill: 'bg-yellow-200/15 text-yellow-100 border-yellow-200/40',
    active: 'bg-yellow-200 text-ground',
  },
  'A+': {
    metal: 'text-slate-100',
    ink: 'text-ground',
    text: 'text-slate-50',
    pill: 'bg-slate-100/15 text-slate-50 border-slate-100/50',
    active: 'bg-slate-100 text-ground',
  },
}

/** Medal width in px per size. Height follows the √3 : 2 hexagon ratio. */
export const TIER_BADGE_WIDTH = { sm: 24, md: 40 } as const
