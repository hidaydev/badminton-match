import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '@/i18n'
import type { PlayerRecap } from '../../queries/endpoints'
import PlayerRecapCard from './PlayerRecapCard'

const mocks = vi.hoisted(() => ({
  useMyRecap: vi.fn(),
  drawRecapCard: vi.fn(),
  canvasToBlob: vi.fn(),
}))

vi.mock('../../queries/ratings', () => ({
  useMyRecap: mocks.useMyRecap,
}))

vi.mock('../../utils/recap/drawRecapCard', () => ({
  drawRecapCard: mocks.drawRecapCard,
}))

vi.mock('../../utils/share', () => ({
  canvasToBlob: mocks.canvasToBlob,
}))

const sampleRecap: PlayerRecap = {
  year: 2026,
  sessions: 4,
  games: 12,
  wins: 9,
  losses: 3,
  topPartner: { name: 'Bima', games: 6, wins: 5 },
  topOpponent: { name: 'Cici', games: 4, wins: 2 },
  tournaments: 1,
  badges: 3,
  bestStreak: 4,
}

describe('PlayerRecapCard', () => {
  const originalShare = navigator.share
  const originalCanShare = navigator.canShare

  beforeEach(() => {
    mocks.useMyRecap.mockReset()
    mocks.drawRecapCard.mockReset()
    mocks.canvasToBlob.mockReset()
    mocks.canvasToBlob.mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' }))
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: vi.fn(() => Promise.resolve([])) },
    })
    URL.createObjectURL = vi.fn(() => 'blob:recap')
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: originalShare })
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: originalCanShare })
  })

  it('renders nothing when there is no recap or zero sessions', () => {
    mocks.useMyRecap.mockReturnValue({ data: null })
    const { container, rerender } = render(<PlayerRecapCard playerId="p1" name="Rakha" />)
    expect(container.firstChild).toBeNull()

    mocks.useMyRecap.mockReturnValue({
      data: { ...sampleRecap, sessions: 0, games: 0, wins: 0, losses: 0 },
    })
    rerender(<PlayerRecapCard playerId="p1" name="Rakha" />)
    expect(container.firstChild).toBeNull()
  })

  it('formats singular and plural counts cleanly on the summary card', () => {
    mocks.useMyRecap.mockReturnValue({
      data: { ...sampleRecap, sessions: 1, games: 1, wins: 1, losses: 0 },
    })
    const { rerender } = render(<PlayerRecapCard playerId="p1" name="Rakha" />)
    expect(screen.getByText('Your 2026 recap')).toBeInTheDocument()
    expect(screen.getByText('1 session · 1 game · 100%')).toBeInTheDocument()

    mocks.useMyRecap.mockReturnValue({ data: sampleRecap })
    rerender(<PlayerRecapCard playerId="p1" name="Rakha" />)
    expect(screen.getByText('4 sessions · 12 games · 75%')).toBeInTheDocument()
  })

  it('opens the recap sheet, draws onto the canvas, and hides Share safely if canShare throws', async () => {
    mocks.useMyRecap.mockReturnValue({ data: sampleRecap })
    Object.defineProperty(navigator, 'share', { configurable: true, value: vi.fn() })
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: vi.fn(() => {
        throw new TypeError('unsupported')
      }),
    })

    render(<PlayerRecapCard playerId="p1" name="Rakha" />)
    fireEvent.click(screen.getByRole('button', { name: /Your 2026 recap/i }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await waitFor(() => expect(mocks.drawRecapCard).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('button', { name: t('recap.sheet.download') })).toBeEnabled()
    expect(screen.queryByRole('button', { name: t('recap.sheet.share') })).toBeNull()
  })

  it('handles AbortError silently and falls back to download on non-AbortError share failures', async () => {
    mocks.useMyRecap.mockReturnValue({ data: sampleRecap })
    const shareMock = vi.fn()
    Object.defineProperty(navigator, 'share', { configurable: true, value: shareMock })
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: vi.fn(() => true) })

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    render(<PlayerRecapCard playerId="p1" name="Rakha" />)
    fireEvent.click(screen.getByRole('button', { name: /Your 2026 recap/i }))
    await waitFor(() => expect(mocks.drawRecapCard).toHaveBeenCalledTimes(1))

    const shareButton = screen.getByRole('button', { name: t('recap.sheet.share') })

    // 1. User cancels share sheet -> AbortError is ignored, no download fallback.
    shareMock.mockRejectedValueOnce(new DOMException('User cancelled', 'AbortError'))
    fireEvent.click(shareButton)
    await waitFor(() => expect(shareButton).toBeEnabled())
    expect(clickSpy).not.toHaveBeenCalled()
    expect(screen.queryByText(t('recap.sheet.error'))).toBeNull()

    // 2. Native share fails with NotAllowedError -> falls back to downloadFile without unhandled rejection.
    shareMock.mockRejectedValueOnce(new Error('Share blocked'))
    fireEvent.click(shareButton)
    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1))
    expect(screen.queryByText(t('recap.sheet.error'))).toBeNull()

    // 3. Blob encoding returns null -> shows inline error instead of throwing.
    mocks.canvasToBlob.mockResolvedValueOnce(null)
    fireEvent.click(screen.getByRole('button', { name: t('recap.sheet.download') }))
    expect(await screen.findByText(t('recap.sheet.error'))).toBeInTheDocument()

    clickSpy.mockRestore()
  })
})
