import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { t } from '@/i18n'
import { LegacySlugProvider } from '../../router'
import RatingPlayerPage from '../RatingPlayerPage'

const stats = {
  name: 'Ayah',
  gamesPlayed: 4,
  wins: 3,
  losses: 1,
  pointsFor: 84,
  pointsAgainst: 60,
  sessions: [{ id: 's1', share_code: 'S1', date: '2026-11-01', title: 'Sabtu malam di GOR Utama' }],
  topPartners: [],
  topOpponents: [],
  tournamentStats: {
    gamesPlayed: 2,
    wins: 1,
    losses: 1,
    tournaments: [{ id: 'T1', name: 'Piala Kota', share_code: 'SHARE-T1', date: '2026-10-12', games: 2, wins: 1, losses: 1 }],
    topPartners: [],
    topOpponents: [],
  },
}

const rankPoints = {
  row: {
    player_id: 'p1',
    rank: 2,
    points: 120,
    counted_entries: 2,
    entries_available: 2,
    thin_evidence: false,
    breakdown: [
      { source_id: 'S1', kind: 'session', date: '2026-11-01', games: 4, points: 70 },
      { source_id: 'T1', kind: 'tournament', date: '2026-10-12', games: 2, points: 50 },
    ],
  },
}

// The query doubles are swapped per case: a pending or failed read is the state under test.
const queries = vi.hoisted(() => ({
  rank: {} as Record<string, unknown>,
  achievements: {} as Record<string, unknown>,
}))

vi.mock('../../queries/ratings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../queries/ratings')>()),
  useRatingPlayer: () => ({
    data: { name: 'Ayah', tier: 'B', games: 4, wins: 3, losses: 1, history: [] },
    isLoading: false,
    isError: false,
    refetch: () => undefined,
  }),
  useRatingPlayerAchievements: () => queries.achievements,
  usePlayerRankPoints: () => queries.rank,
  useMyRecap: () => ({ data: null }),
}))

vi.mock('../../queries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../queries')>()),
  useGetPlayerStats: () => ({ data: stats }),
}))

function readyRank(data: unknown) {
  return { data, isPending: false, isError: false, isLoading: false, refetch: vi.fn() }
}

function renderRatingPlayer() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/c/acme/rankings/p1']}>
        <LegacySlugProvider slug="acme">
          <Routes>
            <Route path="/c/acme/rankings/:playerId" element={<RatingPlayerPage />} />
          </Routes>
        </LegacySlugProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('RatingPlayerPage layout', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/c/acme/rankings/p1')
    queries.rank = readyRank(rankPoints)
    queries.achievements = { data: [], isLoading: false, isError: false }
  })

  // The breakdown is a disclosure inside the hero card, as in v2.8.0. Its box is
  // the toggle's parent; the rows render only once it is open.
  function openBreakdown(): HTMLElement {
    const toggle = screen.getByRole('button', { name: /^Points breakdown/ })
    fireEvent.click(toggle)
    return toggle.parentElement as HTMLElement
  }

  it('reads hero, then points breakdown, then career history', () => {
    renderRatingPlayer()

    const hero = screen.getByRole('heading', { level: 1 })
    const toggle = screen.getByRole('button', { name: /^Points breakdown/ })
    const career = screen.getByRole('region', { name: t('player.careerHistory') })

    expect(hero.compareDocumentPosition(toggle)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(toggle.compareDocumentPosition(career)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('keeps the points breakdown collapsed until it is opened', () => {
    renderRatingPlayer()

    const toggle = screen.getByRole('button', { name: /^Points breakdown/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(t('legacy.career.rankPoints', { points: '70' }))).toBeNull()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(t('legacy.career.rankPoints', { points: '70' }))).toBeInTheDocument()
  })

  it('shows the points only in the breakdown, never as pills in career history', () => {
    renderRatingPlayer()

    const breakdown = openBreakdown()
    const career = screen.getByRole('region', { name: t('player.careerHistory') })

    expect(within(career).getByText('Sabtu malam di GOR Utama')).toBeInTheDocument()
    expect(within(career).getByText('Piala Kota')).toBeInTheDocument()
    expect(within(career).queryByText(t('legacy.career.rankPoints', { points: '70' }))).toBeNull()
    expect(within(career).queryByText(t('legacy.career.rankPoints', { points: '50' }))).toBeNull()
    expect(within(breakdown).getByText(t('legacy.career.rankPoints', { points: '70' }))).toBeInTheDocument()
    expect(within(breakdown).getByText(t('legacy.career.rankPoints', { points: '50' }))).toBeInTheDocument()
  })

  it('shows neither Unranked nor an empty period while the rank points are pending', () => {
    queries.rank = { data: undefined, isPending: true, isError: false, isLoading: false, refetch: vi.fn() }
    renderRatingPlayer()

    expect(screen.queryByText(t('player.unranked'))).toBeNull()
    expect(screen.queryByText(t('player.noPointsPeriod'))).toBeNull()
    expect(screen.queryByRole('button', { name: /^Points breakdown/ })).toBeNull()
  })

  it('offers a retry, and no Unranked, when the rank points fail to load', () => {
    const refetch = vi.fn()
    queries.rank = { data: undefined, isPending: false, isError: true, isLoading: false, refetch }
    renderRatingPlayer()

    expect(screen.getByText(t('player.rankPointsFailed'))).toBeInTheDocument()
    expect(screen.queryByText(t('player.unranked'))).toBeNull()
    expect(screen.queryByText(t('player.noPointsPeriod'))).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: t('legacy.retry') }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('links a tournament in career history by its id, the key the tournament page loads by', () => {
    renderRatingPlayer()

    const career = screen.getByRole('region', { name: t('player.careerHistory') })
    expect(within(career).getByRole('link', { name: /Piala Kota/ })).toHaveAttribute(
      'href',
      '/c/acme/tournaments/T1',
    )
  })

  it('lists every counted points entry once the breakdown is open, with no pages', () => {
    const breakdown = Array.from({ length: 6 }, (_, index) => ({
      source_id: `X${index + 1}`,
      kind: 'session',
      date: '2026-10-01',
      games: 1,
      points: (index + 1) * 10,
    }))
    queries.rank = readyRank({ row: { ...rankPoints.row, breakdown, counted_entries: 6, entries_available: 6 } })
    renderRatingPlayer()

    const region = openBreakdown()
    for (let points = 10; points <= 60; points += 10) {
      expect(within(region).getByText(t('legacy.career.rankPoints', { points: String(points) }))).toBeInTheDocument()
    }
    expect(within(region).queryByRole('button', { name: t('common.next') })).toBeNull()
  })

  it('names an unresolved points entry by its kind, never by the raw enum', () => {
    queries.rank = readyRank({
      row: {
        ...rankPoints.row,
        breakdown: [{ source_id: 'gone', kind: 'tournament_classic', date: '2026-10-12', games: 2, points: 50 }],
      },
    })
    renderRatingPlayer()

    const region = openBreakdown()
    expect(within(region).getByText(t('player.pointsKind.tournament'))).toBeInTheDocument()
    expect(within(region).queryByText(/tournament_classic/)).toBeNull()
  })

  it('shows every medal in a honeycomb grouped by event and standard', () => {
    queries.achievements = {
      data: [
        { key: 'tournament:champion', kind: 'event', title: 'Champion', detail: '', tierLevel: 1 },
        { key: 'streak_5', kind: 'streak', title: 'Five wins', detail: '', tierLevel: 2 },
      ],
      isLoading: false,
      isError: false,
    }
    renderRatingPlayer()

    const medals = screen.getByRole('region', { name: /^Medals & Achievements/ })
    expect(within(medals).getByRole('heading', { level: 3, name: t('player.eventMedals') })).toBeInTheDocument()
    expect(within(medals).getByRole('heading', { level: 3, name: t('player.standardMedals') })).toBeInTheDocument()
    expect(within(medals).getByRole('button', { name: /Champion/ })).toBeInTheDocument()
    expect(within(medals).getByRole('button', { name: /Five wins/ })).toBeInTheDocument()

    // MedalHoneycomb puts each medal button in a hexagon cell (64px wide, 74px high: 64 x 54 / 46.8)
    // inside a row, and each group is its own grid of rows. Two groups means two grids.
    const championCell = within(medals).getByRole('button', { name: /Champion/ }).parentElement
    const fiveWinsCell = within(medals).getByRole('button', { name: /Five wins/ }).parentElement
    expect(championCell).toHaveStyle({ width: '64px', height: '74px' })
    expect(fiveWinsCell).toHaveStyle({ width: '64px', height: '74px' })
    expect(championCell?.parentElement?.children).toHaveLength(1)
    expect(fiveWinsCell?.parentElement?.children).toHaveLength(1)
    expect(championCell?.parentElement?.parentElement).not.toBe(fiveWinsCell?.parentElement?.parentElement)
  })
})
