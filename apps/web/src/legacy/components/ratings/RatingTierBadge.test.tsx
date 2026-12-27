import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import RatingTierBadge from './RatingTierBadge'

describe('RatingTierBadge', () => {
  it('renders the tier as text, with no medal image', () => {
    const { rerender } = render(<RatingTierBadge tier="B" size="sm" />)
    expect(screen.getByText('B')).toHaveClass('text-2xs')
    expect(screen.queryByRole('img', { name: 'Tier B' })).toBeNull()

    rerender(<RatingTierBadge tier="B" size="md" />)
    expect(screen.getByText('B')).toHaveClass('text-xs')
    expect(screen.queryByRole('img', { name: 'Tier B' })).toBeNull()
  })
})
