import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import AchievementBadge from './AchievementBadge'

describe('AchievementBadge', () => {
  it('draws a 64px hexagon by default and names the tier for a milestone', () => {
    const onSelect = vi.fn()
    render(<AchievementBadge icon="trophy" title="Wins 10" tierLevel={2} onSelect={onSelect} />)

    const button = screen.getByRole('button', { name: 'View Wins 10, Silver details' })
    expect(button).toHaveStyle({ width: '64px', height: '74px' })
    expect(screen.getByRole('img', { name: 'Wins 10, Silver' })).toBeInTheDocument()

    fireEvent.click(button)
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('scales the hexagon to the requested width for the detail hero', () => {
    render(<AchievementBadge icon="trophy" title="Wins 10" tierLevel={3} width={96} />)
    expect(screen.getByRole('img', { name: 'Wins 10, Gold' }).parentElement).toHaveStyle({
      width: '96px',
      height: '111px',
    })
  })

  it('keeps an event medal named by its title alone', () => {
    render(<AchievementBadge icon="flag" seed="club-night" title="Club Night" />)
    expect(screen.getByRole('img', { name: 'Club Night' })).toBeInTheDocument()
  })

  it('marks a locked medal in its accessible name', () => {
    render(<AchievementBadge icon="trophy" title="Wins 10" tierLevel={1} state="locked" />)
    expect(screen.getByRole('img', { name: 'Wins 10 (locked)' })).toBeInTheDocument()
  })
})
