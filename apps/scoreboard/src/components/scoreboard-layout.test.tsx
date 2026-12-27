import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ScoreboardControls, ScoreboardSide } from '@majadu/scoreboard-ui'
import type { ScoreboardSideProps } from '@majadu/scoreboard-ui'
import { SCOREBOARD_LABELS } from '../scoreboardLabels'

function props(overrides: Partial<ScoreboardSideProps> = {}): ScoreboardSideProps {
  return {
    side: 'red',
    labels: SCOREBOARD_LABELS.red,
    score: 20,
    displayName: 'Arya',
    editValue: 'Arya',
    isEditing: false,
    isPop: false,
    isOverlay: false,
    onScore: vi.fn(),
    onMinus: vi.fn(),
    onNameChange: vi.fn(),
    onStartEditing: vi.fn(),
    onStopEditing: vi.fn(),
    ...overrides,
  }
}

describe('game point badge', () => {
  it('is absent while the side is not on game point', () => {
    render(<ScoreboardSide {...props()} />)

    expect(screen.queryByText('GP')).toBeNull()
  })

  it('sits in the outer top corner of the red half, outside the name row', () => {
    render(<ScoreboardSide {...props({ isGamePoint: true })} />)

    const badge = screen.getByText('GP')
    expect(badge).toHaveClass('absolute', 'top-2', 'left-[calc(1rem+env(safe-area-inset-left))]')
    const nameRow = screen.getByRole('button', { name: 'Arya' }).parentElement
    expect(nameRow).not.toContainElement(badge)
  })

  it('mirrors to the outer top corner of the blue half', () => {
    render(<ScoreboardSide {...props({ side: 'blue', isGamePoint: true })} />)

    expect(screen.getByText('GP')).toHaveClass('right-[calc(1rem+env(safe-area-inset-right))]')
  })

  it('clears the notch in portrait and follows the safe-area top on the first half', () => {
    render(<ScoreboardSide {...props({ isGamePoint: true, orientation: 'portrait', safeTop: true })} />)

    expect(screen.getByText('GP')).toHaveClass('top-[calc(0.5rem+env(safe-area-inset-top))]', 'right-4')
  })

  it('reserves the badge width in the name row in portrait, and only on game point', () => {
    const { rerender } = render(<ScoreboardSide {...props({ orientation: 'portrait' })} />)
    expect(screen.getByRole('button', { name: 'Arya' }).parentElement).toHaveClass('px-4')

    rerender(<ScoreboardSide {...props({ orientation: 'portrait', isGamePoint: true })} />)
    const nameRow = screen.getByRole('button', { name: 'Arya' }).parentElement
    expect(nameRow).toHaveClass('px-14')
    expect(nameRow).not.toHaveClass('px-4')
  })

  it('reserves clearance on the badge side of each landscape half', () => {
    const { rerender } = render(<ScoreboardSide {...props({ isGamePoint: true })} />)
    expect(screen.getByRole('button', { name: 'Arya' }).parentElement).toHaveClass(
      'pl-[calc(3.5rem+env(safe-area-inset-left))]',
      'pr-14',
    )

    rerender(<ScoreboardSide {...props({ side: 'blue', labels: SCOREBOARD_LABELS.blue, isGamePoint: true })} />)
    expect(screen.getByRole('button', { name: 'Arya' }).parentElement).toHaveClass(
      'pl-14',
      'pr-[calc(3.5rem+env(safe-area-inset-right))]',
    )
  })

  it('names the game point state on the score button, since the badge is hidden from assistive tech', () => {
    render(<ScoreboardSide {...props({ isGamePoint: true })} />)

    expect(screen.getByRole('button', { name: 'Arya, 20, game point, tap to score' })).toBeInTheDocument()
    expect(screen.getByText('GP')).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('reset control', () => {
  it('keeps the footer gap uniform, so reset is spaced like the other controls', () => {
    render(
      <ScoreboardControls
        labels={SCOREBOARD_LABELS}
        isFullscreen={false}
        onReset={vi.fn()}
        onSwap={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Reset scores' })).not.toHaveClass('mr-2')
    expect(screen.getByRole('button', { name: 'Swap sides' })).not.toHaveClass('mr-2')
  })
})
