// src/pages/RatingPlayerPage.tsx: player rating & career detail.
// Reading order: hero (identity and primary stats), points breakdown, career
// history, then the year recap, medals and recent matches.
import { useState } from 'react'
import { useParams, useNavigate, Link } from '../router'
import { useRatingPlayer, useRatingPlayerAchievements, usePlayerRankPoints } from '../queries/ratings'
import { useGetPlayerStats } from '../queries'
import RatingTierBadge from '../components/ratings/RatingTierBadge'
import CareerStats from '../components/ratings/CareerStats'
import PlayerRecapCard from '../components/ratings/PlayerRecapCard'
import AchievementDetailModal from '../components/ratings/AchievementDetailModal'
import AchievementBadge from '../components/ratings/AchievementBadge'
import MedalHoneycomb from '../components/ratings/MedalHoneycomb'
import { isEventKey, medalIcon, seedFromKey } from '../utils/achievementBadge'
import type { AchievementRow } from '../queries/endpoints'

import AnnotatedPlayerName from '../components/AnnotatedPlayerName'
import { collectAmbiguousBaseNames } from '../utils/nameParser'
import { AmbiguousNamesProvider, combineAmbiguous, useAmbiguousNames } from '../context/AmbiguousNamesContext'
import { t } from '../../i18n'
import { initials } from '../../utils/initials'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'
import { ErrorText } from '../../components/ErrorText'
import { LoadingState } from '../../components/LoadingState'
import { PaginationBar } from '../../components/PaginationBar'

const MATCHES_PER_PAGE = 5
const BREAKDOWN_PER_PAGE = 5

/** Human label for a points entry kind: a session, a tournament format, or anything else. */
function pointsKindLabel(kind: string): string {
  if (kind === 'session') return t('player.pointsKind.session')
  if (kind.startsWith('tournament')) return t('player.pointsKind.tournament')
  return t('player.pointsKind.other')
}

export default function RatingPlayerPage() {
  const { playerId } = useParams<{ playerId: string }>()
  const navigate = useNavigate()
  const { data, isLoading, isError, refetch } = useRatingPlayer(playerId)
  // Pass playerId directly so both hooks share the single `/players/{id}/stats` read with zero waterfall.
  const { data: stats } = useGetPlayerStats(playerId ?? '')
  const { data: achievements, isLoading: achLoading, isError: achError } = useRatingPlayerAchievements(playerId)
  const {
    data: rankPoints,
    isPending: rankPending,
    isError: rankError,
    refetch: refetchRank,
  } = usePlayerRankPoints(playerId)
  const [prevPlayerId, setPrevPlayerId] = useState(playerId)
  const [matchesPage, setMatchesPage] = useState(0)
  const [breakdownPage, setBreakdownPage] = useState(0)
  const [selectedAchievement, setSelectedAchievement] = useState<AchievementRow | null>(null)
  const globalAmbiguous = useAmbiguousNames()

  if (prevPlayerId !== playerId) {
    setPrevPlayerId(playerId)
    setMatchesPage(0)
    setBreakdownPage(0)
    setSelectedAchievement(null)
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 animate-pulse">
        <div className="h-32 bg-surface border border-border-subtle rounded-xl" />
        <div className="h-48 bg-surface border border-border-subtle rounded-xl" />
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
          {/* A deep link has no history to go back to, so it lands on the home screen. */}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => (window.history.length <= 1 ? navigate('/') : navigate(-1))}
          >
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
  const breakdownTotalPages = Math.max(1, Math.ceil(breakdown.length / BREAKDOWN_PER_PAGE))
  const safeBreakdownPage = Math.min(breakdownPage, breakdownTotalPages - 1)
  const pageBreakdown = breakdown.slice(
    safeBreakdownPage * BREAKDOWN_PER_PAGE,
    (safeBreakdownPage + 1) * BREAKDOWN_PER_PAGE,
  )

  // Map source_id -> { title, to } for human-readable clickable points breakdown rows.
  const sourceLabels = new Map<string, { title: string; to: string }>()
  for (const s of stats?.sessions ?? []) {
    const key = s.share_code ?? s.id
    if (key) sourceLabels.set(key, { title: s.title || s.date, to: `/s/${s.id}` })
  }
  // The tournament route and the breakdown both key on the tournament id. The stats
  for (const tr of stats?.tournamentStats.tournaments ?? []) {
    const tournamentId = tr.id
    if (tournamentId) sourceLabels.set(tournamentId, { title: tr.name, to: `/tournaments/${tournamentId}` })
  }

  const medalList = achievements ?? []
  const sortedMedals = [...medalList].sort((a, b) => (b.tierLevel ?? 0) - (a.tierLevel ?? 0))
  // The honeycomb shows every medal, so event and standard are two groups, not a filter.
  const medalSections = [
    { label: t('player.eventMedals'), rows: sortedMedals.filter((a) => isEventKey(a.key)) },
    { label: t('player.standardMedals'), rows: sortedMedals.filter((a) => !isEventKey(a.key)) },
  ]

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
        {/* Hero: identity, rank points and the primary stats, one card */}
        <Card variant="flush" radius="xl" className="border-border">
          {/* Profile Header Row */}
          <div className="flex items-start justify-between gap-3 p-4">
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
                  {/* Neither "Unranked" nor a rank is claimed until the rank read has settled. */}
                  {rankPending ? (
                    <span aria-hidden="true" className="h-5 w-24 rounded-full bg-elevated animate-pulse" />
                  ) : rankRow?.rank ? (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-mono font-bold border tabular-nums ${
                        rankRow.rank === 1
                          ? 'bg-accent/15 text-accent border-accent/30'
                          : 'bg-elevated text-fg-dim border-border-subtle'
                      }`}
                    >
                      #{rankRow.rank} {t('player.leaderboard')}
                    </span>
                  ) : rankError ? null : (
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

          {/* Rank points headline */}
          <div className="flex flex-col gap-2 border-t border-border-subtle px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="text-xs font-medium text-fg-dim block">
                {t('player.rankPointsTitle')}
              </span>
              {rankPending ? (
                <div className="h-7 w-24 bg-elevated rounded-lg animate-pulse mt-1" />
              ) : rankError ? (
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <ErrorText className="text-xs">{t('player.rankPointsFailed')}</ErrorText>
                  <Button variant="ghost" size="sm" onClick={() => void refetchRank()}>
                    {t('legacy.retry')}
                  </Button>
                </div>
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

          {/* Primary stats strip */}
          <div className="grid grid-cols-3 divide-x divide-border-subtle border-t border-border-subtle">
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

        {/* Section: Points breakdown — every counted session and tournament */}
        {rankRow && breakdown.length > 0 && (
          <section aria-labelledby="rating-breakdown-heading" className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-1">
              <h2 id="rating-breakdown-heading" className="text-xs font-sans font-medium text-fg-dim">
                {t('player.pointsBreakdown')}
                <span className="font-mono tabular-nums text-2xs"> · {t('player.pointsBreakdownCount', { counted: breakdown.length })}</span>
              </h2>
            </div>
            <Card variant="flush" radius="xl">
              <div className="divide-y divide-border-subtle">
                {pageBreakdown.map((entry) => {
                  const resolved = sourceLabels.get(entry.source_id)
                  const label = resolved?.title ?? pointsKindLabel(entry.kind)
                  const formattedDate = entry.date ? entry.date.split('-').reverse().join('-') : ''
                  const rowBody = (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-fg line-clamp-2 break-words">{label}</p>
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
                      className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-elevated/70 active:bg-elevated transition-colors focus-ring"
                    >
                      {rowBody}
                    </Link>
                  ) : (
                    <div
                      key={`${entry.source_id}-${entry.date}`}
                      className="flex min-h-11 items-center justify-between gap-3 px-4 py-3"
                    >
                      {rowBody}
                    </div>
                  )
                })}
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-border-subtle bg-elevated/40 px-4 py-3">
                <span className="text-xs font-semibold text-fg-dim">{t('player.pointsBreakdownTotal')}</span>
                <span className="text-xs font-mono font-bold text-accent tabular-nums">
                  {Math.round(rankRow.points).toLocaleString('en-US')} {t('legacy.ratingPlayer.pts')}
                </span>
              </div>
            </Card>
            <PaginationBar
              page={safeBreakdownPage}
              totalPages={breakdownTotalPages}
              totalItems={breakdown.length}
              onPrev={() => setBreakdownPage(Math.max(0, safeBreakdownPage - 1))}
              onNext={() => setBreakdownPage(Math.min(breakdownTotalPages - 1, safeBreakdownPage + 1))}
            />
          </section>
        )}

        {/* Section: Career History — sessions, partners, tournaments */}
        <section aria-labelledby="rating-career-heading" className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <h2 id="rating-career-heading" className="text-xs font-sans font-medium text-fg-dim">
              {t('player.careerHistory')}
            </h2>
          </div>
          {stats ? (
            <CareerStats key={playerId} stats={stats} />
          ) : (
            <Card radius="xl">
              <EmptyState title={t('player.noCareer')} />
            </Card>
          )}
        </section>

        {playerId && <PlayerRecapCard playerId={playerId} name={name} />}

        {/* Medals showcase: every medal as a honeycomb, grouped by event and standard */}
        <section aria-labelledby="rating-medals-heading" className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <h2 id="rating-medals-heading" className="text-xs font-sans font-medium text-fg-dim">
              {t('player.medals')}
              {medalList.length > 0 && (
                <span className="font-mono tabular-nums text-2xs"> · {t('player.medalsEarned', { count: medalList.length })}</span>
              )}
            </h2>
          </div>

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
          {!achLoading && !achError && medalList.length > 0 && (
            <Card padding="md" radius="xl" className="flex flex-col gap-4">
              {medalSections.map(({ label, rows }) =>
                rows.length === 0 ? null : (
                  <div
                    key={label}
                    className="flex flex-col gap-2 border-t border-border-subtle pt-3 first:border-t-0 first:pt-0"
                  >
                    <h3 className="text-xs font-sans font-semibold text-fg-dim">{label}</h3>
                    <MedalHoneycomb
                      items={rows.map((a) => (
                        <AchievementBadge
                          key={a.key}
                          icon={medalIcon(a.key)}
                          title={a.title}
                          tierLevel={a.tierLevel}
                          seed={seedFromKey(a.key)}
                          onSelect={() => setSelectedAchievement(a)}
                        />
                      ))}
                    />
                  </div>
                ),
              )}
            </Card>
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

                        {/* Match participants: names wrap rather than cut off */}
                        <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
                          {teammates.length > 0 && (
                            <p className="text-xs text-fg-dim break-words">
                              <span>{t('player.with')}</span>{' '}
                              {teammates.map((item, tidx) => (
                                <span key={tidx} className="font-medium text-fg">
                                  <AnnotatedPlayerName name={item} />
                                  {tidx < teammates.length - 1 ? ', ' : ''}
                                </span>
                              ))}
                            </p>
                          )}

                          <p className="text-sm font-semibold text-fg break-words">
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
                            <p className="text-2xs font-sans text-fg-dim line-clamp-2 break-words">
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

        <AchievementDetailModal achievement={selectedAchievement} onClose={() => setSelectedAchievement(null)} />
      </div>
    </AmbiguousNamesProvider>
  )
}
