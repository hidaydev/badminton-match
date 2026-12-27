import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import RatingTierBadge from './RatingTierBadge'

describe('RatingTierBadge', () => {
  it('renders the shared hexagon tier medal at 24px for sm and 40px for md', () => {
    const { rerender } = render(<RatingTierBadge tier="B" size="sm" />)
    expect(screen.getByRole('img', { name: 'Tier B' })).toHaveStyle({ width: '24px', height: '28px' })

    rerender(<RatingTierBadge tier="B" size="md" />)
    expect(screen.getByRole('img', { name: 'Tier B' })).toHaveStyle({ width: '40px', height: '46px' })
  })
})
