import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ActionButton from './ActionButton'

describe('ActionButton', () => {
  it('runs its action when the row allows it', () => {
    const onClick = vi.fn()
    render(<ActionButton onClick={onClick}>Ingest</ActionButton>)

    fireEvent.click(screen.getByRole('button', { name: 'Ingest' }))

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('stays focusable and describes its visible reason when the row does not allow it', () => {
    const onClick = vi.fn()
    render(
      <>
        <ActionButton onClick={onClick} unavailableId="reason-1">Revert</ActionButton>
        <span id="reason-1">Unlock the session first</span>
      </>,
    )
    const button = screen.getByRole('button', { name: 'Revert' })

    fireEvent.click(button)

    expect(onClick).not.toHaveBeenCalled()
    expect(button).not.toBeDisabled()
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAccessibleDescription('Unlock the session first')
  })

  it('keeps the label undimmed and drops the fill, hover and pointer input when the row does not allow it', () => {
    render(
      <>
        <ActionButton onClick={vi.fn()} unavailableId="reason-1" tone="red">Revert</ActionButton>
        <span id="reason-1">Unlock the session first</span>
      </>,
    )
    const button = screen.getByRole('button', { name: 'Revert' })

    expect(button).not.toHaveClass('opacity-40')
    expect(button).toHaveClass('pointer-events-none', 'text-fg-dim', 'border-border-subtle', 'bg-transparent')
    expect(button).not.toHaveClass('text-error', 'bg-error/10')
    expect(button.className).not.toMatch(/hover:/)
  })

  it('uses the native disabled state for a busy page and no aria-disabled', () => {
    const onClick = vi.fn()
    render(<ActionButton onClick={onClick} disabled>Delete</ActionButton>)
    const button = screen.getByRole('button', { name: 'Delete' })

    fireEvent.click(button)

    expect(button).toBeDisabled()
    expect(button).not.toHaveAttribute('aria-disabled')
    expect(onClick).not.toHaveBeenCalled()
  })
})
