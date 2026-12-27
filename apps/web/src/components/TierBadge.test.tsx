import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TierBadge } from './TierBadge'

describe('TierBadge', () => {
  it('renders known tiers in both sizes and falls back for unknown tier', () => {
    const { rerender } = render(<TierBadge tier="A+" />)
    expect(screen.getByTitle('Tier A+')).toHaveTextContent('A+')

    rerender(<TierBadge tier="B" size="md" />)
    expect(screen.getByTitle('Tier B').className).toContain('text-xs')

    rerender(<TierBadge tier="Z" />)
    expect(screen.getByTitle('Tier Z').className).toContain('bg-elevated')
  })
})
