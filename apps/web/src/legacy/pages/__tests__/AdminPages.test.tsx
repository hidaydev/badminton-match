import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { t } from '@/i18n'
import { LegacySlugProvider } from '../../router'
import AdminRatingsPage from '../admin/AdminRatingsPage'
import AdminSessionsPage from '../admin/AdminSessionsPage'
import AdminTournamentsPage from '../admin/AdminTournamentsPage'
import { mockFetch } from '../../../test/fetchMock'

// The page data is swapped per case. Every case runs as the community admin.
const state = vi.hoisted(() => ({
  ratingSources: [] as unknown[],
  sessions: [] as unknown[],
  tournaments: [] as unknown[],
}))

vi.mock('../../context/AdminContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../context/AdminContext')>()),
  useAdmin: () => ({ isAdmin: true, isAdminRole: true }),
}))

vi.mock('../../queries/ratings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../queries/ratings')>()),
  useRatingSources: () => ({
    data: state.ratingSources,
    isLoading: false,
    isError: false,
    refetch: () => undefined,
  }),
}))

vi.mock('../../queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../queries')>()),
  useSessionPage: () => ({
    data: state.sessions,
    total: state.sessions.length,
    isLoading: false,
    isError: false,
    isPlaceholderData: false,
    refetch: () => undefined,
  }),
  useListTournaments: () => ({
    data: state.tournaments,
    isLoading: false,
    isError: false,
    refetch: () => undefined,
  }),
}))

function renderAdmin(page: ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/c/acme/admin']}>
        <LegacySlugProvider slug="acme">{page}</LegacySlugProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  state.ratingSources = [
    {
      source_id: 's1',
      source_name: 'Sabtu malam',
      hasTitle: true,
      source_kind: 'session',
      source_date: '2026-11-01',
      finalized: false,
      ingested_at: '2026-11-01T12:00:00Z',
      event_count: 4,
      event_id: 'e1',
    },
    {
      source_id: 'tn1',
      source_name: 'Piala Kota',
      hasTitle: true,
      source_kind: 'tournament',
      source_date: '2026-10-12',
      finalized: true,
      ingested_at: '2026-10-12T12:00:00Z',
      event_count: 2,
      event_id: 'e2',
    },
  ]
  state.sessions = [
    { id: 's1', title: 'Sabtu malam', date: '2026-11-01', playerCount: 8, totalGames: 12, locked: false, status: 'draft' },
  ]
  state.tournaments = [{ id: 'tn1', name: 'Piala Kota', date: '2026-10-12', format: 'classic' }]
})

describe('AdminRatingsPage unavailable reasons', () => {
  it('links each unavailable action to the visible reason text by id', () => {
    renderAdmin(<AdminRatingsPage />)

    const revert = screen.getByRole('button', { name: t('admin.revert') })
    expect(revert).toHaveAttribute('aria-disabled', 'true')
    expect(revert).toHaveAccessibleDescription(t('admin.revertUnlockFirst'))

    const remove = screen.getByRole('button', { name: t('admin.deleteSource') })
    expect(remove).toHaveAccessibleDescription(t('admin.deleteSourceFinalized'))
  })
})

describe('AdminRatingsPage rebuild message', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('gives a newer rebuild message its own five seconds', async () => {
    // The request reads the community slug from the address bar.
    window.history.replaceState({}, '', '/c/acme/admin')
    mockFetch({ 'POST /api/c/acme/ratings/rebuild': () => ({ body: {} }) })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderAdmin(<AdminRatingsPage />)
    // Each rebuild takes two taps: the first arms the button, the second runs it.
    const rebuild = () => {
      fireEvent.click(screen.getByRole('button', { name: t('admin.rebuild') }))
      fireEvent.click(screen.getByRole('button', { name: t('admin.confirmRebuild') }))
    }
    const message = () => screen.queryByText(t('admin.rebuildDone'))
    // Each step lets React flush the effect that arms the dismiss timer first.
    const advance = async (ms: number) => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
      })
    }

    rebuild()
    await vi.waitFor(() => expect(message()).toBeInTheDocument())
    await advance(4000)

    rebuild()
    await vi.waitFor(() => expect(message()).toBeInTheDocument())

    // The first message would have expired at 5 s; the second must still be shown.
    await advance(1500)
    expect(message()).toBeInTheDocument()

    await advance(3600)
    expect(message()).not.toBeInTheDocument()
  })
})

describe('AdminRatingsPage source delete', () => {
  it('deletes a rating source only on the second tap', async () => {
    // The request reads the community slug from the address bar.
    window.history.replaceState({}, '', '/c/acme/admin')
    state.ratingSources = [
      {
        source_id: 'tn1',
        source_name: 'Piala Kota',
        hasTitle: true,
        source_kind: 'tournament',
        source_date: '2026-10-12',
        finalized: false,
        ingested_at: '2026-10-12T12:00:00Z',
        event_count: 2,
        event_id: 'e2',
      },
    ]
    const fetchMock = mockFetch({ 'DELETE /api/c/acme/rating-sources/e2': () => ({ body: {} }) })
    const deletes = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE')
    renderAdmin(<AdminRatingsPage />)

    fireEvent.click(screen.getByRole('button', { name: t('admin.deleteSource') }))
    expect(deletes()).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: t('admin.deleteConfirm') }))
    await vi.waitFor(() => expect(deletes()).toHaveLength(1))
  })
})

describe('admin delete warnings', () => {
  it('describes the session delete by its rating warning', () => {
    renderAdmin(<AdminSessionsPage />)

    const remove = screen.getByRole('button', { name: t('legacy.delete') })
    expect(remove).toHaveAccessibleDescription(t('admin.sessionDeleteWarning'))
    expect(screen.getByText(t('admin.sessionDeleteWarning'))).toBeInTheDocument()
  })

  it('describes the tournament delete by its rating warning', () => {
    renderAdmin(<AdminTournamentsPage />)

    const remove = screen.getByRole('button', { name: t('legacy.delete') })
    expect(remove).toHaveAccessibleDescription(t('admin.tournamentDeleteWarning'))
    expect(screen.getByText(t('admin.tournamentDeleteWarning'))).toBeInTheDocument()
  })
})
