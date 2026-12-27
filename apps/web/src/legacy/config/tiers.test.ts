import { describe, expect, it } from 'vitest'
import { TIER_ACTIVE, TIER_BADGE_COLORS, TIER_COLORS } from './tiers'
import { ALL_RATING_TIERS } from './ratingTiers'

describe('tier pill maps', () => {
  it('maps numeric tiers 1..8 to the D..A+ pill classes', () => {
    expect(TIER_BADGE_COLORS[1]).toBe('bg-slate-600/40 text-slate-300 border-slate-500')
    expect(TIER_BADGE_COLORS[3]).toBe('bg-amber-800/40 text-amber-400 border-amber-700')
    expect(TIER_BADGE_COLORS[5]).toBe('bg-yellow-500/25 text-yellow-300 border-yellow-500/60')
    expect(TIER_BADGE_COLORS[8]).toBe('bg-slate-100/15 text-slate-50 border-slate-100/50')
  })

  it('gives every band its own pill colour', () => {
    expect(new Set(Object.values(TIER_BADGE_COLORS)).size).toBe(8)
  })

  it('keeps the selected pill ink that clears contrast on each tone', () => {
    expect(TIER_ACTIVE[1]).toBe('bg-elevated text-fg border border-border')
    expect(TIER_ACTIVE[3]).toBe('bg-amber-800 text-fg')
    expect(TIER_ACTIVE[8]).toBe('bg-slate-100 text-ground')
  })

  it('lists the eight rating tiers from the top band down', () => {
    expect(ALL_RATING_TIERS).toEqual(['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D'])
  })
})

describe('tier plain text colours', () => {
  it('uses the bronze and gold text for C and B, not the info or warning tones', () => {
    expect(TIER_COLORS[3]).toBe('text-amber-400')
    expect(TIER_COLORS[5]).toBe('text-yellow-300')
    expect(TIER_COLORS[8]).toBe('text-slate-50')
  })

  it('takes every band text tone from its own pill', () => {
    for (let tier = 1; tier <= 8; tier++) {
      expect(TIER_BADGE_COLORS[tier].split(' ')).toContain(TIER_COLORS[tier])
    }
  })
})
