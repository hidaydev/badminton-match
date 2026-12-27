import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TierBadge } from './TierBadge'

describe('TierBadge', () => {
  it('shows the tier as a text pill, small by default and larger for md', () => {
    const { rerender } = render(<TierBadge tier="A+" />)
    const small = screen.getByText('A+')
    expect(small).toHaveClass('text-2xs', 'rounded', 'border', 'font-mono')
    expect(small).toHaveAttribute('title', 'Tier A+')
    expect(screen.queryByRole('img')).toBeNull()

    rerender(<TierBadge tier="A+" size="md" />)
    expect(screen.getByText('A+')).toHaveClass('text-xs')
    expect(screen.getByText('A+').querySelector('svg')).toBeNull()
  })

  it.each([
    ['D', 'bg-elevated', 'text-fg-dim'],
    ['D+', 'bg-elevated', 'text-fg'],
    ['C', 'bg-info/15', 'text-info'],
    ['C+', 'bg-info/20', 'text-info'],
    ['B', 'bg-warning/15', 'text-warning'],
    ['B+', 'bg-warning/20', 'text-warning'],
    ['A', 'bg-accent/15', 'text-accent'],
    ['A+', 'bg-accent/25', 'text-accent'],
  ])('tier %s uses the %s surface and %s ink', (tier, surface, ink) => {
    render(<TierBadge tier={tier} />)
    const pill = screen.getByText(tier)
    expect(pill).toHaveClass(surface, ink)
  })

  it('falls back to the D colours for an unknown tier and keeps its label', () => {
    render(<TierBadge tier="Z" />)
    const pill = screen.getByText('Z')
    expect(pill).toHaveClass('bg-elevated', 'text-fg-dim')
  })
})
