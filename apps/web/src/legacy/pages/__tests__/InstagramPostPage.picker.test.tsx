import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import InstagramPostPage from '../InstagramPostPage'
import { t } from '../../../i18n'

const mocks = vi.hoisted(() => ({
  loadImage: vi.fn(async () => ({ width: 100, height: 100 })),
  useListSessions: vi.fn(),
}))

const LATEST_SESSIONS = [
  { id: 's1', title: 'Latest session', date: '2026-12-20', playerCount: 8, totalGames: 6, locked: true },
  { id: 's2', title: 'Older session', date: '2026-12-13', playerCount: 6, totalGames: 4, locked: true },
]

vi.mock('../../queries', () => ({
  useListSessions: mocks.useListSessions,
  useFetchSession: () => vi.fn(),
}))

vi.mock('../../utils/canvasPost', () => ({
  loadImage: mocks.loadImage,
  drawStandingsCanvas: vi.fn(),
}))

vi.mock('../../utils/canvas-templates', () => ({
  drawPostCanvas: vi.fn(),
}))

vi.mock('../../utils/overlays', () => ({
  loadOverlayImages: vi.fn(async () => ({})),
}))

describe('InstagramPostPage session picker', () => {
  beforeEach(() => {
    mocks.useListSessions.mockReset()
    mocks.useListSessions.mockReturnValue({ data: LATEST_SESSIONS, isLoading: false })
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: Promise.resolve(), load: vi.fn(() => Promise.resolve([{ family: 'Anton' }])) },
    })
    URL.createObjectURL = vi.fn(() => 'blob:photo')
    URL.revokeObjectURL = vi.fn()
  })

  it('lists the latest sessions as soon as the picker opens, before any search', async () => {
    const { container } = render(<InstagramPostPage />)
    const input = container.querySelector('input[type="file"]')
    if (!(input instanceof HTMLInputElement)) throw new Error('page did not mount')

    // The download button only exists once a photo is uploaded.
    fireEvent.change(input, { target: { files: [new File(['x'], 'photo.png', { type: 'image/png' })] } })
    fireEvent.click(await screen.findByRole('button', { name: t('instagram.download') }))
    fireEvent.click(screen.getByText(t('legacy.instagram.leaderboardPost')))

    expect(await screen.findByText('Latest session')).toBeInTheDocument()
    expect(screen.getByText('Older session')).toBeInTheDocument()

    // The query runs with no search term, so the server returns the newest rows.
    const lastCall = mocks.useListSessions.mock.calls.at(-1)?.[0] as { q?: string; enabled?: boolean }
    expect(lastCall.q).toBeUndefined()
    expect(lastCall.enabled).toBe(true)
  })

  it('shows the loading text, not the empty text, while the first page is in flight', async () => {
    mocks.useListSessions.mockReturnValue({ data: [], isLoading: true })
    const { container } = render(<InstagramPostPage />)
    const input = container.querySelector('input[type="file"]')
    if (!(input instanceof HTMLInputElement)) throw new Error('page did not mount')

    fireEvent.change(input, { target: { files: [new File(['x'], 'photo.png', { type: 'image/png' })] } })
    fireEvent.click(await screen.findByRole('button', { name: t('instagram.download') }))
    fireEvent.click(screen.getByText(t('legacy.instagram.leaderboardPost')))

    await waitFor(() => expect(screen.getByText(t('legacy.instagram.loadingSessions'))).toBeInTheDocument())
    expect(screen.queryByText(t('legacy.instagram.noSessions'))).toBeNull()
  })
})
