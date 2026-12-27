import { describe, expect, it } from 'vitest'
import { TIER_ACTIVE, TIER_BADGE_COLORS, TIER_COLORS } from './tiers'
import { ALL_RATING_TIERS } from './ratingTiers'

describe('tier label palette', () => {
  it('keeps the v2.8.0 pill classes for each numeric tier', () => {
    expect(TIER_BADGE_COLORS[1]).toBe('bg-elevated text-fg-dim border-border-subtle')
    expect(TIER_BADGE_COLORS[3]).toBe('bg-info/15 text-info border-info/30')
    expect(TIER_BADGE_COLORS[8]).toBe('bg-accent/25 text-accent border-accent/60')
  })

  it('keeps the v2.8.0 plain text and selected classes', () => {
    expect(TIER_COLORS[3]).toBe('text-info/85')
    expect(TIER_COLORS[8]).toBe('text-accent')
    expect(TIER_ACTIVE[1]).toBe('bg-elevated text-fg border border-border')
    expect(TIER_ACTIVE[8]).toBe('bg-accent text-ground')
  })

  it('gives every tier its own pill class', () => {
    expect(new Set(Object.values(TIER_BADGE_COLORS)).size).toBe(8)
  })

  it('lists the eight rating tiers from the top band down', () => {
    expect(ALL_RATING_TIERS).toEqual(['A+', 'A', 'B+', 'B', 'C+', 'C', 'D+', 'D'])
  })
})
