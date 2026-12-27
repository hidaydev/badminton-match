import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TierBadge } from './TierBadge'
import { TIER_BADGE_WIDTH, TIER_CODES, TIER_STYLES } from './tierLadder'

describe('TierBadge', () => {
  it('draws the hexagon medal at 24px by default and 40px for md', () => {
    const { rerender } = render(<TierBadge tier="A+" />)
    const small = screen.getByRole('img', { name: 'Tier A+' })
    expect(small).toHaveStyle({ width: '24px', height: '28px' })
    expect(small).toHaveAttribute('title', 'Tier A+')
    expect(screen.getByText('A+')).toHaveClass('text-2xs')

    rerender(<TierBadge tier="A+" size="md" />)
    const large = screen.getByRole('img', { name: 'Tier A+' })
    expect(large).toHaveStyle({ width: '40px', height: '46px' })
    expect(screen.getByText('A+')).toHaveClass('text-sm')
  })

  it('keeps the sizes used by the list (24px) and the player header (40px)', () => {
    expect(TIER_BADGE_WIDTH).toEqual({ sm: 24, md: 40 })
  })

  it.each([
    ['D', 'text-slate-600', 'text-fg'],
    ['D+', 'text-slate-400', 'text-ground'],
    ['C', 'text-amber-800', 'text-fg'],
    ['C+', 'text-amber-600', 'text-ground'],
    ['B', 'text-yellow-500', 'text-ground'],
    ['B+', 'text-yellow-400', 'text-ground'],
    ['A', 'text-yellow-200', 'text-ground'],
    ['A+', 'text-slate-100', 'text-ground'],
  ])('tier %s uses the %s metal with a %s label', (tier, metal, ink) => {
    render(<TierBadge tier={tier} />)
    const medal = screen.getByRole('img', { name: `Tier ${tier}` })
    expect(medal.querySelector('svg')).toHaveClass(metal)
    expect(screen.getByText(tier)).toHaveClass(ink)
  })

  it('gives every band its own metal tone', () => {
    const metals = TIER_CODES.map((code) => TIER_STYLES[code].metal)
    expect(new Set(metals).size).toBe(8)
  })

  it('ties the rim and face gradients to the tier colour through currentColor', () => {
    const { container } = render(<TierBadge tier="B" />)
    const tied = Array.from(container.querySelectorAll('stop')).filter(
      (stop) => stop.getAttribute('stop-color') === 'currentColor',
    )
    expect(tied).toHaveLength(2)
  })

  it('falls back to the D tone and keeps the raw label for an unknown tier', () => {
    render(<TierBadge tier="Z" />)
    const medal = screen.getByRole('img', { name: 'Tier Z' })
    expect(medal.querySelector('svg')).toHaveClass('text-slate-600')
    expect(screen.getByText('Z')).toHaveClass('text-fg')
  })
})
