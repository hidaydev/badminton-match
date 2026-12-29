// src/pages/RankingsPage.tsx: public leaderboard based on rolling 12-week points.
import { useContext, useId, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from '../router'
import { useRankings } from '../queries/ratings'
import { CommunityContext } from '../../community/CommunityContext'
import { useMyPlayer } from '../../players/hooks'
import AnnotatedPlayerName from '../components/AnnotatedPlayerName'
import RatingTierBadge from '../components/ratings/RatingTierBadge'
import { ALL_RATING_TIERS } from '../config/ratingTiers'
import { collectAmbiguousBaseNames } from '../utils/nameParser'
import { AmbiguousNamesProvider } from '../context/AmbiguousNamesContext'
import { t } from '../../i18n'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { PAGE_TITLE } from '../../components/PageHeader'
import { Chip } from '../../components/Chip'
import { CollapsiblePanel } from '../../components/CollapsiblePanel'
import { EmptyState } from '../../components/EmptyState'
import { ErrorText } from '../../components/ErrorText'
import { SearchInput } from '../../components/Field'
import { PaginationBar } from '../../components/PaginationBar'
import { StandingsTable } from '../../components/StandingsTable'

const LIMIT = 200
const PAGE_SIZE = 20

/**
 * The movement cell of one ranking row: one glyph and the sentence a screen
 * reader gets instead. Up is a climb, so a positive delta is the green arrow.
 */
function rankDelta(delta: number | null | undefined) {
  if (delta == null || delta === 0) {
    return (
      <>
        <span className="text-fg-dim" aria-hidden="true">·</span>
        <span className="sr-only">{t('rankings.deltaSame')}</span>
      </>
    )
  }
  if (delta > 0) {
    return (
      <>
        <span className="text-success" aria-hidden="true">{`▲${delta}`}</span>
        <span className="sr-only">{t('rankings.deltaUp', { n: delta })}</span>
      </>
    )
  }
  return (
    <>
      <span className="text-error" aria-hidden="true">{`▼${-delta}`}</span>
      <span className="sr-only">{t('rankings.deltaDown', { n: -delta })}</span>
    </>
  )
}

export default function RankingsPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const listTopRef = useRef<HTMLDivElement>(null)
  const community = useContext(CommunityContext)
  const myPlayer = useMyPlayer(community?.current?.slug ?? null)

  const selectedTier = searchParams.get('tier') || 'all'
  // The page lives in the URL (1-based, `?page=2`), so Back from a player's
  // detail returns to the same page instead of the first one.
  const pageParam = Number.parseInt(searchParams.get('page') ?? '', 10)
  const page = Number.isFinite(pageParam) && pageParam > 1 ? pageParam - 1 : 0
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()

  // Replaces the entry in place: paging must not push history entries, or Back
  // from a detail page would step through pages instead of leaving the list.
  const updateParams = (edit: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams)
    edit(next)
    setSearchParams(next, { replace: true })
  }

  const handleTierChange = (tier: string) => {
    updateParams((next) => {
      if (tier === 'all') {
        next.delete('tier')
      } else {
        next.set('tier', tier)
      }
      next.delete('page')
    })
  }

  const handleQueryChange = (value: string) => {
    setQuery(value)
    // A new search starts again on its first page.
    if (searchParams.has('page')) {
      updateParams((next) => {
        next.delete('page')
      })
    }
  }

  // Fetch all active players in 12-week window (min_sessions=0).
  const { data, isLoading, isError, refetch } = useRankings(LIMIT, 0)
  const searchId = useId()
  const rawRows = useMemo(() => data?.rows ?? [], [data])

  // Count players per tier
  const tierCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const r of rawRows) {
      if (r.tier) {
        counts[r.tier] = (counts[r.tier] || 0) + 1
      }
    }
    return counts
  }, [rawRows])

  // Filter tier & calculate intra-tier rank
  const rowsWithRank = useMemo(() => {
    if (selectedTier === 'all') {
      return rawRows.map((r) => ({ ...r, displayRank: r.rank }))
    }
    const filteredByTier = rawRows.filter((r) => r.tier === selectedTier)
    // Tied points share rank (1, 2, 2, 4) within tier
    return filteredByTier.map((r, idx, arr) => {
      let displayRank = idx + 1
      if (idx > 0 && r.points === arr[idx - 1].points) {
        const firstIdx = arr.findIndex((x) => x.points === r.points)
        displayRank = firstIdx + 1
      }
      return { ...r, displayRank }
    })
  }, [selectedTier, rawRows])

  const ambiguousNames = useMemo(
    () => collectAmbiguousBaseNames(rawRows.map((r) => r.name)),
    [rawRows],
  )

  const filtered = q
    ? rowsWithRank.filter((r) => r.name.toLowerCase().includes(q))
    : rowsWithRank

  const myRowIndex = myPlayer
    ? filtered.findIndex((r) => r.player_id === myPlayer.id)
    : -1

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  const goToPage = (nextPage: number) => {
    updateParams((next) => {
      if (nextPage === 0) {
        next.delete('page')
      } else {
        next.set('page', String(nextPage + 1))
      }
    })
    if (typeof listTopRef.current?.scrollIntoView === 'function') {
      listTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }

  const jumpToMe = () => {
    if (myRowIndex < 0) return
    goToPage(Math.floor(myRowIndex / PAGE_SIZE))
  }

  const windowWeeks = data?.window_weeks || 12
  const bestN = data?.best_n || 10

  return (
    <AmbiguousNamesProvider value={ambiguousNames}>
      <div className="flex flex-col gap-4">
        {/* Header Title */}
        <div className="flex items-baseline justify-between gap-2">
          <h1 className={PAGE_TITLE}>{t('rankings.title')}</h1>
          {data?.as_of && (
            <span className="text-2xs font-mono text-fg-dim tabular-nums">
              {t('rankings.asOf', { date: data.as_of.split('-').reverse().join('-') })}
            </span>
          )}
        </div>

        {/* How ranking points work — compact disclosure so calculation rules are 1 tap away */}
        <CollapsiblePanel title={t('rankings.howItWorks.title')}>
          <p className="text-xs leading-relaxed text-fg-dim">
            {t('rankings.howItWorks.body', { bestN, weeks: windowWeeks })}
          </p>
        </CollapsiblePanel>

        {/* Filter Tier Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-1 -my-1 no-scrollbar text-xs">
          <Chip
            variant="pill"
            size="sm"
            selected={selectedTier === 'all'}
            onClick={() => handleTierChange('all')}
            className="shrink-0"
          >
            <span>{t('common.all')}</span>
            <span className="text-2xs font-mono tabular-nums">({rawRows.length})</span>
          </Chip>
          {ALL_RATING_TIERS.map((tier) => {
            const count = tierCounts[tier] || 0
            const isSelected = selectedTier === tier
            return (
              <Chip
                key={tier}
                variant="pill"
                size="sm"
                selected={isSelected}
                onClick={() => handleTierChange(tier)}
                className="shrink-0"
              >
                <span>{tier}</span>
                <span className="text-2xs font-mono tabular-nums">({count})</span>
              </Chip>
            )
          })}
        </div>

        {/* Search Input + Jump to me (FigCraft 04.1) */}
        <div ref={listTopRef} className="flex items-center gap-2 scroll-mt-20">
          <label htmlFor={searchId} className="sr-only">
            {selectedTier === 'all' ? t('rankings.searchAll') : t('rankings.searchTier', { tier: selectedTier })}
          </label>
          <SearchInput
            id={searchId}
            containerClassName="flex-1 min-w-0"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder={selectedTier === 'all' ? t('rankings.searchAll') : t('rankings.searchTier', { tier: selectedTier })}
          />
          {myRowIndex >= 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={jumpToMe}
              className="shrink-0"
            >
              {t('rankings.jumpToMe')}
            </Button>
          )}
        </div>

        {isError && (
          <div className="flex items-center gap-3">
            <ErrorText>{t('rankings.loadFailed')}</ErrorText>
            <Button variant="ghost" size="sm" onClick={() => void refetch()}>
              {t('legacy.retry')}
            </Button>
          </div>
        )}

        {!isError && isLoading && (
          <div role="status" className="bg-surface border border-border-subtle rounded-xl overflow-hidden animate-pulse">
            <span className="sr-only">{t('common.loading')}</span>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3 border-b border-border-subtle last:border-0">
                <div className="w-5 h-3 bg-elevated rounded-lg" />
                <div className="flex-1 h-4 bg-elevated rounded-lg" />
                <div className="w-14 h-4 bg-elevated rounded-lg" />
              </div>
            ))}
          </div>
        )}

        {!isError && !isLoading && rawRows.length === 0 && (
          <Card radius="xl">
            <EmptyState title={t('rankings.noPointsYet')} />
          </Card>
        )}

        {!isError && !isLoading && pageRows.length > 0 && (
          <>
            <Card variant="flush" as="ol" radius="xl" className="divide-y divide-border-subtle">
              <StandingsTable
                layout="rank"
                rows={pageRows.map((r) => {
                  const isMe = myPlayer !== null && r.player_id === myPlayer.id
                  return {
                    key: r.player_id,
                    rank: r.displayRank,
                    rankDetail: selectedTier === 'all' ? undefined : r.rank,
                    highlighted: r.displayRank === 1,
                    name: <AnnotatedPlayerName name={r.name} />,
                    nameExtra:
                      isMe || r.tier ? (
                        <>
                          {isMe && (
                            <span className="shrink-0 rounded-md border border-border bg-elevated px-1.5 py-0.5 text-2xs font-medium text-fg-dim leading-none">
                              {t('rankings.you')}
                            </span>
                          )}
                          {r.tier && <RatingTierBadge tier={r.tier} size="sm" />}
                        </>
                      ) : undefined,
                    delta: selectedTier === 'all' ? rankDelta(r.rank_delta) : undefined,
                    pointsFor: Math.round(r.points),
                    onSelect: () => navigate(`/rankings/${r.player_id}`),
                  }
                })}
              />
            </Card>
            <PaginationBar
              page={safePage}
              totalPages={totalPages}
              totalItems={filtered.length}
              onPrev={() => goToPage(Math.max(0, safePage - 1))}
              onNext={() => goToPage(Math.min(totalPages - 1, safePage + 1))}
            />
          </>
        )}

        {!isError && !isLoading && rawRows.length > 0 && filtered.length === 0 && (
          <Card radius="xl">
            <EmptyState
              title={
                q
                  ? t('rankings.noMatchesQuery', { query: query.trim() })
                  : selectedTier !== 'all'
                    ? t('rankings.noPlayersInTier', { tier: selectedTier })
                    : t('rankings.noPlayers')
              }
              action={
                (q || selectedTier !== 'all') ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setQuery('')
                      updateParams((next) => {
                        next.delete('tier')
                        next.delete('page')
                      })
                    }}
                  >
                    {t('legacy.clear')}
                  </Button>
                ) : undefined
              }
            />
          </Card>
        )}
      </div>
    </AmbiguousNamesProvider>
  )
}
