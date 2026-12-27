// src/pages/RatingPlayerPage.tsx: player rating & career detail.
// Mobile-first athlete scorecard UI with inline points breakdown and hairline lists.
import { useState } from 'react'
import { useParams, useNavigate, Link } from '../router'
import { useRatingPlayer, useRatingPlayerAchievements, usePlayerRankPoints } from '../queries/ratings'
import { useGetPlayerStats } from '../queries'
import RatingTierBadge from '../components/ratings/RatingTierBadge'
import CareerStats from '../components/ratings/CareerStats'
import PlayerRecapCard from '../components/ratings/PlayerRecapCard'
import AchievementDetailModal from '../components/ratings/AchievementDetailModal'
import { isEventKey } from '../utils/achievementBadge'
import type { AchievementRow } from '../queries/endpoints'

import AnnotatedPlayerName from '../components/AnnotatedPlayerName'
import Icon from '../../components/Icon'
import { collectAmbiguousBaseNames } from '../utils/nameParser'
import { AmbiguousNamesProvider, combineAmbiguous, useAmbiguousNames } from '../context/AmbiguousNamesContext'
import { t } from '../../i18n'
import { initials } from '../../utils/initials'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { Chip } from '../../components/Chip'
import { EmptyState } from '../../components/EmptyState'
import { ErrorText } from '../../components/ErrorText'
import { LoadingState } from '../../components/LoadingState'
import { PaginationBar } from '../../components/PaginationBar'

const MATCHES_PER_PAGE = 5

export default function RatingPlayerPage() {
  const { playerId } = useParams<{ playerId: string }>()
  const navigate = useNavigate()
  const { data, isLoading, isError, refetch } = useRatingPlayer(playerId)
  // Pass playerId directly so both hooks share the single `/players/{id}/stats` read with zero waterfall.
  const { data: stats } = useGetPlayerStats(playerId ?? '')
  const { data: achievements, isLoading: achLoading, isError: achError } = useRatingPlayerAchievements(playerId)
  const { data: rankPoints, isLoading: rankLoading } = usePlayerRankPoints(playerId)
  const [prevPlayerId, setPrevPlayerId] = useState(playerId)
  const [matchesPage, setMatchesPage] = useState(0)
  const [breakdownOpen, setBreakdownOpen] = useState(false)
  const [medalCategory, setMedalCategory] = useState<'all' | 'event' | 'standard'>('all')
  const [showAllMedals, setShowAllMedals] = useState(false)
  const [selectedAchievement, setSelectedAchievement] = useState<AchievementRow | null>(null)
  const globalAmbiguous = useAmbiguousNames()

  if (prevPlayerId !== playerId) {
    setPrevPlayerId(playerId)
    setMatchesPage(0)
    setBreakdownOpen(false)
    setMedalCategory('all')
    setShowAllMedals(false)
    setSelectedAchievement(null)
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 animate-pulse">
        <div className="h-32 bg-surface border border-border-subtle rounded-xl" />
        <div className="grid grid-cols-3 gap-2">
          <div className="h-18 bg-surface border border-border-subtle rounded-xl" />
          <div className="h-18 bg-surface border border-border-subtle rounded-xl" />
          <div className="h-18 bg-surface border border-border-subtle rounded-xl" />
        </div>
        <div className="h-48 bg-surface border border-border-subtle rounded-xl" />
      </div>
    )
  }

  if (isError) {
    return (
      <Card padding="lg" radius="xl" className="text-center flex flex-col items-center gap-4">
        <ErrorText>{t('player.loadFailed')}</ErrorText>
        <div className="flex items-center gap-2">
          <Button variant="primary" size="sm" onClick={() => void refetch()}>
            {t('legacy.retry')}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => navigate(-1)}>
            {t('shell.back')}
          </Button>
        </div>
      </Card>
    )
  }

  if (!data) return null

  const { name, tier, games, wins, losses, history } = data
  const safeHistory = history ?? []
  const rankRow = rankPoints?.row
  const winRate = games > 0 ? Math.round((wins / games) * 100) : 0

  const breakdown = rankRow?.breakdown ?? []
  const countedPoints = new Map(
    breakdown.map((e) => [e.source_id, e.points] as const),
  )

  // Map source_id -> { title, to } for human-readable clickable points breakdown rows.
  const sourceLabels = new Map<string, { title: string; to: string }>()
  for (const s of stats?.sessions ?? []) {
    const key = s.share_code ?? s.id
    if (key) sourceLabels.set(key, { title: s.title || s.date, to: `/s/${s.id}` })
  }
  for (const tr of stats?.tournamentStats.tournaments ?? []) {
    if (tr.share_code) sourceLabels.set(tr.share_code, { title: tr.name, to: `/tournaments/${tr.share_code}` })
  }

  const medalList = achievements ?? []
  const sortedMedals = [...medalList].sort((a, b) => (b.tierLevel ?? 0) - (a.tierLevel ?? 0))
  const eventMedals = sortedMedals.filter((a) => isEventKey(a.key))
  const standardMedals = sortedMedals.filter((a) => !isEventKey(a.key))
  const categoryMedals =
    medalCategory === 'event'
      ? eventMedals
      : medalCategory === 'standard'
        ? standardMedals
        : sortedMedals
  const canExpandMedals = categoryMedals.length > 4
  const visibleMedals =
    canExpandMedals && !showAllMedals ? categoryMedals.slice(0, 4) : categoryMedals

  const ambiguousNames = combineAmbiguous(
    globalAmbiguous,
    collectAmbiguousBaseNames([
      name,
      ...safeHistory.flatMap((h) => [...(h.teammates ?? []), ...(h.opponents ?? [])]),
      ...(stats?.topPartners ?? []).map((p) => p.name),
      ...(stats?.topOpponents ?? []).map((p) => p.name),
      ...(stats?.tournamentStats?.topPartners ?? []).map((p) => p.name),
      ...(stats?.tournamentStats?.topOpponents ?? []).map((p) => p.name),
    ]),
  )

  const totalMatchPages = Math.ceil(safeHistory.length / MATCHES_PER_PAGE)
  const safePage = Math.min(matchesPage, Math.max(0, totalMatchPages - 1))

  return (
    <AmbiguousNamesProvider value={ambiguousNames}>
      <div className="flex flex-col gap-4">
        {/* Athlete Hero Card — v4.1 Apple Sports minimalist scorecard */}
        <Card padding="md" radius="xl" className="relative overflow-hidden border-border">
          {/* Profile Header Row */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              {/* Initials Avatar */}
              <div
                className={`w-12 h-12 rounded-xl bg-elevated border border-border flex items-center justify-center font-bold text-sm font-mono shrink-0 tracking-wider ${
                  rankRow?.rank === 1 ? 'text-accent' : 'text-fg'
                }`}
              >
                {initials(name)}
              </div>

              {/* Name & Badges */}
              <div className="flex-1 min-w-0">
                <h1 className="text-lg sm:text-xl font-bold text-fg tracking-tight leading-snug break-words">
                  <AnnotatedPlayerName name={name} />
                </h1>
                <div className="flex items-center flex-wrap gap-2 mt-1.5">
                  {tier && <RatingTierBadge tier={tier} size="md" />}
                  {rankRow?.rank ? (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-mono font-bold border tabular-nums ${
                        rankRow.rank === 1
                          ? 'bg-accent/15 text-accent border-accent/30'
                          : 'bg-elevated text-fg-dim border-border-subtle'
                      }`}
                    >
                      #{rankRow.rank} {t('player.leaderboard')}
                    </span>
                  ) : (
                    <span className="text-xs font-mono text-fg-dim">{t('player.unranked')}</span>
                  )}
                </div>
              </div>
            </div>

            {playerId && (
              <Link
                to={`/players/${playerId}`}
                className="shrink-0 -mr-2 inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-medium text-fg-dim hover:text-fg transition-colors focus-ring"
              >
                {t('player.rosterLink')}
              </Link>
            )}
          </div>

          {/* Points Highlight Bar */}
          <div className="mt-4 pt-3.5 border-t border-border-subtle flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-xs font-medium text-fg-dim block">
                  {t('player.rankPointsTitle')}
                </span>
                {rankLoading ? (
                  <div className="h-7 w-24 bg-elevated rounded-lg animate-pulse mt-1" />
                ) : rankRow ? (
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="text-2xl sm:text-3xl font-extrabold font-mono text-accent leading-none tabular-nums">
                      {Math.round(rankRow.points).toLocaleString('en-US')}
                    </span>
                    <span className="text-xs font-sans text-fg-dim">{t('legacy.ratingPlayer.pts')}</span>
                  </div>
                ) : (
                  <p className="text-xs font-sans text-fg-dim mt-0.5">
                    {t('player.noPointsPeriod')}
                  </p>
                )}
              </div>

              {rankRow && (
                <div className="text-left sm:text-right">
                  <p className="text-xs font-mono tabular-nums text-fg-dim">
                    {t(rankRow.entries_available > rankRow.counted_entries ? 'player.countedSessionsOf' : 'player.countedSessions', { counted: rankRow.counted_entries, total: rankRow.entries_available })}
                  </p>
                  {rankRow.thin_evidence && (
                    <span className="inline-block mt-1 text-2xs font-sans text-warning bg-warning/10 px-2 py-0.5 rounded-lg border border-warning/25 font-medium">
                      {t('player.thinEvidence')}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Inline Points Breakdown Disclosure — makes every counted session/tournament immediately transparent */}
            {rankRow && breakdown.length > 0 && (
              <div className="rounded-xl border border-border-subtle bg-elevated/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setBreakdownOpen((open) => !open)}
                  aria-expanded={breakdownOpen}
                  className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-fg transition-colors hover:bg-elevated/80 focus-ring"
                >
                  <span className="flex items-center gap-2">
                    <span>{t('player.pointsBreakdown')}</span>
                    <span className="text-2xs font-mono text-fg-dim tabular-nums">
                      ({t('player.pointsBreakdownCount', { counted: breakdown.length })})
                    </span>
                  </span>
                  <Icon
                    name="chevron-right"
                    size={14}
                    className={`text-fg-dim transition-transform duration-150 ${breakdownOpen ? 'rotate-90' : ''}`}
                  />
                </button>

                {breakdownOpen && (
                  <div className="border-t border-border-subtle divide-y divide-border-subtle">
                    {breakdown.map((entry) => {
                      const resolved = sourceLabels.get(entry.source_id)
                      const label = resolved?.title ?? `${entry.kind.replace('_', ' ')} · ${entry.date}`
                      const formattedDate = entry.date ? entry.date.split('-').reverse().join('-') : ''
                      const rowBody = (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-fg truncate">{label}</p>
                            <p className="text-2xs font-mono text-fg-dim tabular-nums mt-0.5">
                              {formattedDate}
                              {entry.games > 0 ? ` · ${t('player.pointsBreakdownGames', { games: entry.games })}` : ''}
                            </p>
                          </div>
                          <span className="shrink-0 text-xs font-mono font-bold text-accent tabular-nums">
                            {t('legacy.career.rankPoints', { points: Math.round(entry.points).toLocaleString('en-US') })}
                          </span>
                        </>
                      )
                      return resolved ? (
                        <Link
                          key={`${entry.source_id}-${entry.date}`}
                          to={resolved.to}
                          className="flex min-h-11 items-center justify-between gap-3 px-3 py-2 hover:bg-elevated/70 transition-colors focus-ring"
                        >
                          {rowBody}
                        </Link>
                      ) : (
                        <div
                          key={`${entry.source_id}-${entry.date}`}
                          className="flex items-center justify-between gap-3 px-3 py-2"
                        >
                          {rowBody}
                        </div>
                      )
                    })}
                    <div className="flex items-center justify-between gap-3 px-3 py-2 bg-surface/60">
                      <span className="text-xs font-semibold text-fg-dim">{t('player.pointsBreakdownTotal')}</span>
                      <span className="text-xs font-mono font-bold text-accent tabular-nums">
                        {Math.round(rankRow.points).toLocaleString('en-US')} {t('legacy.ratingPlayer.pts')}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </Card>

        {/* Unified 3-Column Core Stats Bar (Hairline divided) */}
        <Card variant="flush" radius="xl">
          <div className="grid grid-cols-3 divide-x divide-border-subtle">
            {/* Matches */}
            <div className="py-3 px-2 text-center flex flex-col justify-center">
              <span className="text-lg sm:text-xl font-bold font-mono text-fg leading-none tabular-nums">{games}</span>
              <span className="text-2xs font-sans text-fg-dim mt-1.5 font-medium">
                {t('player.matches')}
              </span>
            </div>

            {/* W - L */}
            <div className="py-3 px-2 text-center flex flex-col justify-center">
              <div className="text-lg sm:text-xl font-bold font-mono leading-none flex items-center justify-center gap-1 tabular-nums">
                <span className="text-success">{t('legacy.ratingPlayer.wins', { wins: wins })}</span>
                <span className="text-fg-dim text-xs font-light">–</span>
                <span className="text-error">{t('legacy.ratingPlayer.losses', { losses: losses })}</span>
              </div>
              <span className="text-2xs font-sans text-fg-dim mt-1.5 font-medium">
                {t('player.record')}
              </span>
            </div>

            {/* Win Rate */}
            <div className="py-3 px-2 text-center flex flex-col justify-center">
              <span className="text-lg sm:text-xl font-bold font-mono text-fg leading-none tabular-nums">
                {games > 0 ? `${winRate}%` : '—'}
              </span>
              <span className="text-2xs font-sans text-fg-dim mt-1.5 font-medium">
                {t('player.winRate')}
              </span>
            </div>
          </div>
        </Card>

        {playerId && <PlayerRecapCard playerId={playerId} name={name} />}

        {/* FigCraft 04.2: Medals Showcase placed directly under StatsStrip */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-sans font-medium text-fg-dim">
              {t('player.medals')}
              {medalList.length > 0 && (
                <span className="font-mono tabular-nums text-2xs"> · {t('player.medalsEarned', { count: medalList.length })}</span>
              )}
            </h2>
            {canExpandMedals && (
              <button
                type="button"
                aria-expanded={showAllMedals}
                onClick={() => setShowAllMedals((v) => !v)}
                className="text-xs font-medium text-accent hover:underline hit44"
              >
                {showAllMedals ? t('player.medalsShowLess') : t('player.medalsViewAll')}
              </button>
            )}
          </div>

          {medalList.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 -my-0.5 no-scrollbar text-xs">
              <Chip
                variant="pill"
                size="sm"
                selected={medalCategory === 'all'}
                onClick={() => { setMedalCategory('all'); setShowAllMedals(false) }}
                className="shrink-0"
              >
                <span>{t('common.all')}</span>
                <span className="text-2xs font-mono tabular-nums">({sortedMedals.length})</span>
              </Chip>
              {eventMedals.length > 0 && (
                <Chip
                  variant="pill"
                  size="sm"
                  selected={medalCategory === 'event'}
                  onClick={() => { setMedalCategory('event'); setShowAllMedals(false) }}
                  className="shrink-0"
                >
                  <span>{t('player.eventMedals')}</span>
                  <span className="text-2xs font-mono tabular-nums">({eventMedals.length})</span>
                </Chip>
              )}
              {standardMedals.length > 0 && (
                <Chip
                  variant="pill"
                  size="sm"
                  selected={medalCategory === 'standard'}
                  onClick={() => { setMedalCategory('standard'); setShowAllMedals(false) }}
                  className="shrink-0"
                >
                  <span>{t('player.standardMedals')}</span>
                  <span className="text-2xs font-mono tabular-nums">({standardMedals.length})</span>
                </Chip>
              )}
            </div>
          )}

          {achLoading && (
            <LoadingState label={t('player.loadingMedals')} rows={2} />
          )}
          {achError && (
            <Card padding="md" radius="xl" className="text-center">
              <ErrorText className="text-xs">{t('player.medalsFailed')}</ErrorText>
            </Card>
          )}
          {!achLoading && !achError && medalList.length === 0 && (
            <Card radius="xl">
              <EmptyState title={t('player.noMedals')} />
            </Card>
          )}
          {!achLoading && !achError && visibleMedals.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {visibleMedals.map((a) => {
                const isEv = isEventKey(a.key)
                const isTopTier = (a.tierLevel ?? 0) >= 4 || isEv
                return (
                  <Card
                    key={a.key}
                    as="button"
                    variant="interactive"
                    radius="xl"
                    padding="sm"
                    onClick={() => setSelectedAchievement(a)}
                    className="flex flex-col items-start gap-2 min-h-11"
                  >
                    <div className={`flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-elevated ${
                      isTopTier ? 'text-accent' : 'text-fg-dim'
                    }`}>
                      <Icon name={isEv ? 'tournament' : 'ratings'} size={15} />
                    </div>
                    <div className="min-w-0 w-full">
                      <p className="text-xs font-semibold text-fg truncate">{a.title}</p>
                      <p className="mt-0.5 text-2xs font-mono text-fg-dim truncate tabular-nums">
                        {a.detail || (a.tierLevel ? `T${a.tierLevel}` : t('player.eventMedals'))}
                      </p>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </section>

        {/* Section: Recent Matches — single hairline grouped Card */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-sans font-medium text-fg-dim">
              {t('player.recentMatches')}
            </h2>
            {safeHistory.length > 0 && (
              <span className="text-2xs font-mono text-fg-dim tabular-nums">
                {safeHistory.length} {t('common.total')}
              </span>
            )}
          </div>

          {safeHistory.length === 0 ? (
            <Card radius="xl">
              <EmptyState title={t('player.noMatches')} />
            </Card>
          ) : (
            <>
              <Card variant="flush" radius="xl">
                <div className="divide-y divide-border-subtle">
                  {safeHistory.slice(safePage * MATCHES_PER_PAGE, (safePage + 1) * MATCHES_PER_PAGE).map((h, i) => {
                    const won = h.outcome === 'W'
                    const teammates = h.teammates ?? []
                    const opponents = h.opponents ?? []
                    return (
                      <div className="flex items-center gap-3 px-4 py-3" key={`${h.date}-${h.game_ref}-${i}`}>
                        {/* W/L Badge */}
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono font-bold text-xs shrink-0 ${
                            won
                              ? 'bg-success/15 text-success'
                              : 'bg-error/15 text-error'
                          }`}
                        >
                          {won ? 'W' : 'L'}
                        </div>

                        {/* Match participants */}
                        <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
                          {teammates.length > 0 && (
                            <p className="text-xs text-fg-dim truncate">
                              <span>{t('player.with')}</span>{' '}
                              {teammates.map((item, tidx) => (
                                <span key={tidx} className="font-medium text-fg">
                                  <AnnotatedPlayerName name={item} />
                                  {tidx < teammates.length - 1 ? ', ' : ''}
                                </span>
                              ))}
                            </p>
                          )}

                          <p className="text-sm font-semibold text-fg truncate">
                            <span className="text-xs font-normal text-fg-dim">{t('player.vs')}</span>{' '}
                            {opponents.length > 0 ? (
                              opponents.map((o, oidx) => (
                                <span key={oidx}>
                                  <AnnotatedPlayerName name={o} />
                                  {oidx < opponents.length - 1 ? ', ' : ''}
                                </span>
                              ))
                            ) : (
                              <span className="text-fg-dim font-normal italic">{t('player.opponentsUnrecorded')}</span>
                            )}
                          </p>

                          {h.title && (
                            <p className="text-2xs font-sans text-fg-dim truncate">
                              {h.title}
                            </p>
                          )}
                        </div>

                        {/* Score & Date */}
                        <div className="shrink-0 flex flex-col items-end justify-center gap-1">
                          <div className="bg-elevated border border-border-subtle px-2 py-0.5 rounded-lg text-xs font-mono font-bold tracking-tight text-fg tabular-nums">
                            {h.score_a}–{h.score_b}
                          </div>
                          <span className="text-2xs font-mono text-fg-dim tabular-nums">
                            {h.date ? h.date.split('-').reverse().join('-') : ''}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </Card>

              <PaginationBar
                page={safePage}
                totalPages={totalMatchPages}
                totalItems={safeHistory.length}
                onPrev={() => setMatchesPage(Math.max(0, safePage - 1))}
                onNext={() => setMatchesPage(Math.min(totalMatchPages - 1, safePage + 1))}
              />
            </>
          )}
        </section>

        {/* Section: Career History */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-sans font-medium text-fg-dim">
              {t('player.careerHistory')}
            </h2>
          </div>
          {stats ? (
            <CareerStats key={playerId} stats={stats} countedPoints={countedPoints} />
          ) : (
            <Card radius="xl">
              <EmptyState title={t('player.noCareer')} />
            </Card>
          )}
        </section>

        <AchievementDetailModal achievement={selectedAchievement} onClose={() => setSelectedAchievement(null)} />
      </div>
    </AmbiguousNamesProvider>
  )
}
