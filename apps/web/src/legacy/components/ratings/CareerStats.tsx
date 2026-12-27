// src/components/ratings/CareerStats.tsx — player career stats.
import { useState } from 'react'
import { Link } from '../../router'
import AnnotatedPlayerName from '../AnnotatedPlayerName'
import Icon from '../../../components/Icon'
import type { PlayerStats } from '../../queries/types'
import { t } from '@/i18n'
import { Card } from '../../../components/Card'
import { PaginationBar } from '../../../components/PaginationBar'

const PAGE_SIZE_COMPACT = 5

function PairRow({ name, wins, losses, count }: { name: string; wins: number; losses: number; count: number }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5 border-b border-border-subtle/50 last:border-0">
      <span className="text-xs text-fg truncate min-w-0 font-medium">
        <AnnotatedPlayerName name={name} />
      </span>
      <div className="flex items-center gap-1.5 font-mono text-2xs shrink-0 tabular-nums">
        <span className="text-success font-semibold">{t('legacy.career.winsShort', { wins: wins })}</span>
        {losses > 0 && <span className="text-error font-semibold">{t('legacy.career.lossesShort', { losses: losses })}</span>}
        <span className="text-fg-dim">{count}×</span>
      </div>
    </div>
  )
}

export default function CareerStats({ stats, countedPoints }: {
  stats: PlayerStats
  // source_id (session share_code) -> points contributed to ranking.
  countedPoints?: Map<string, number>
}) {
  const tWinRate = stats.tournamentStats.gamesPlayed > 0
    ? Math.round((stats.tournamentStats.wins / stats.tournamentStats.gamesPlayed) * 100)
    : 0
  const [sessionsPage, setSessionsPage] = useState(0)
  const [tournamentsPage, setTournamentsPage] = useState(0)
  const sessionsTotal = Math.ceil(stats.sessions.length / PAGE_SIZE_COMPACT)
  const safePage = Math.min(sessionsPage, Math.max(0, sessionsTotal - 1))
  const tournaments = stats.tournamentStats.tournaments
  const tournamentsTotal = Math.ceil(tournaments.length / PAGE_SIZE_COMPACT)
  const safeTournamentsPage = Math.min(tournamentsPage, Math.max(0, tournamentsTotal - 1))

  return (
    <div className="flex flex-col gap-3">
      {/* Sessions History — 2-line clickable hairline rows */}
      {stats.sessions.length > 0 && (
        <div className="flex flex-col gap-2">
          <Card variant="flush" radius="xl">
            <div className="px-4 py-2.5 border-b border-border-subtle flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-fg-dim">
                {t('career.sessions')}{' '}
                <span className="font-mono tabular-nums">({stats.sessions.length})</span>
              </p>
            </div>
            <div className="divide-y divide-border-subtle">
              {stats.sessions.slice(safePage * PAGE_SIZE_COMPACT, (safePage + 1) * PAGE_SIZE_COMPACT).map((s) => {
                const pts = s.share_code ? countedPoints?.get(s.share_code) : undefined
                const counted = pts !== undefined
                return (
                  <Link
                    key={s.id}
                    to={`/s/${s.id}`}
                    className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-elevated/60 active:bg-elevated focus-ring"
                  >
                    <div className="min-w-0 flex-1">
                      <p className={s.absent ? 'text-sm text-fg-dim line-through truncate font-medium' : 'text-sm text-fg truncate font-medium'}>
                        {s.title || s.date}
                      </p>
                      <p className="mt-0.5 text-2xs font-mono text-fg-dim tabular-nums">
                        {s.date.split('-').reverse().join('-')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {counted && (
                        <span
                          className="text-2xs font-mono text-accent bg-accent/10 border border-accent/30 rounded-lg px-1.5 py-0.5 font-bold tabular-nums"
                          title={`Rank points contributed: +${Math.round(pts).toLocaleString('en-US')}`}
                        >
                          {t('legacy.career.rankPoints', { points: Math.round(pts).toLocaleString('en-US') })}
                        </span>
                      )}
                      {s.absent && (
                        <span className="text-2xs font-sans text-fg-dim bg-elevated px-1.5 py-0.5 rounded-lg border border-border-subtle">
                          {t('career.absent')}
                        </span>
                      )}
                      <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
                    </div>
                  </Link>
                )
              })}
            </div>
          </Card>

          <PaginationBar
            page={safePage}
            totalPages={sessionsTotal}
            totalItems={stats.sessions.length}
            onPrev={() => setSessionsPage(Math.max(0, safePage - 1))}
            onNext={() => setSessionsPage(Math.min(sessionsTotal - 1, safePage + 1))}
          />
        </div>
      )}

      {/* Top partners & opponents — stacks cleanly on 393px phones, 2 cols on sm+ */}
      {(stats.topPartners.length > 0 || stats.topOpponents.length > 0) && (
        <div
          className={
            stats.topPartners.length > 0 && stats.topOpponents.length > 0
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
              : 'flex flex-col gap-3'
          }
        >
          {stats.topPartners.length > 0 && (
            <Card padding="md" radius="xl" className="flex flex-col gap-1">
              <p className="text-xs font-medium text-fg-dim pb-1">
                {t('career.topPartners')}
              </p>
              {stats.topPartners.map((p) => (
                <PairRow key={p.name} name={p.name} wins={p.wins} losses={p.losses} count={p.count} />
              ))}
            </Card>
          )}

          {stats.topOpponents.length > 0 && (
            <Card padding="md" radius="xl" className="flex flex-col gap-1">
              <p className="text-xs font-medium text-fg-dim pb-1">
                {t('career.topOpponents')}
              </p>
              {stats.topOpponents.map((p) => (
                <PairRow key={p.name} name={p.name} wins={p.wins} losses={p.losses} count={p.count} />
              ))}
            </Card>
          )}
        </div>
      )}

      {/* Tournament career */}
      {stats.tournamentStats.gamesPlayed > 0 && (
        <div className="flex flex-col gap-3">
          <Card variant="flush" radius="xl">
            <div className="grid grid-cols-3 divide-x divide-border-subtle">
              <div className="py-3 px-2 text-center flex flex-col justify-center">
                <span className="text-lg sm:text-xl font-bold font-mono text-fg leading-none tabular-nums">
                  {stats.tournamentStats.gamesPlayed}
                </span>
                <span className="text-2xs font-sans text-fg-dim mt-1.5 font-medium">
                  {t('career.tournGames')}
                </span>
              </div>

              <div className="py-3 px-2 text-center flex flex-col justify-center">
                <div className="text-lg sm:text-xl font-bold font-mono leading-none flex items-center justify-center gap-1 tabular-nums">
                  <span className="text-success">{t('legacy.career.winsShort', { wins: stats.tournamentStats.wins })}</span>
                  <span className="text-fg-dim text-xs font-light">–</span>
                  <span className="text-error">{t('legacy.career.lossesShort', { losses: stats.tournamentStats.losses })}</span>
                </div>
                <span className="text-2xs font-sans text-fg-dim mt-1.5 font-medium">
                  {t('career.tournWl')}
                </span>
              </div>

              <div className="py-3 px-2 text-center flex flex-col justify-center">
                <span className="text-lg sm:text-xl font-bold font-mono text-fg leading-none tabular-nums">
                  {tWinRate}%
                </span>
                <span className="text-2xs font-sans text-fg-dim mt-1.5 font-medium">
                  {t('career.tournWinRate')}
                </span>
              </div>
            </div>
          </Card>

          {tournaments.length > 0 && (
            <div className="flex flex-col gap-2">
              <Card variant="flush" radius="xl">
                <div className="px-4 py-2.5 border-b border-border-subtle">
                  <p className="text-xs font-medium text-fg-dim">
                    {t('career.tournaments')}{' '}
                    <span className="font-mono tabular-nums">({tournaments.length})</span>
                  </p>
                </div>
                <div className="divide-y divide-border-subtle">
                  {tournaments
                    .slice(safeTournamentsPage * PAGE_SIZE_COMPACT, (safeTournamentsPage + 1) * PAGE_SIZE_COMPACT)
                    .map((tItem) => {
                      const tPts = tItem.share_code ? countedPoints?.get(tItem.share_code) : undefined
                      const rowContent = (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-fg font-medium truncate">{tItem.name}</p>
                            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-2xs text-fg-dim tabular-nums">
                              <span>{tItem.date.split('-').reverse().join('-')}</span>
                              <span aria-hidden="true">·</span>
                              <span className="text-success font-semibold">{t('legacy.career.winsShort', { wins: tItem.wins })}</span>
                              <span className="text-error font-semibold">{t('legacy.career.lossesShort', { losses: tItem.losses })}</span>
                              <span aria-hidden="true">·</span>
                              <span>{tItem.games} {t('career.games')}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {tPts !== undefined && (
                              <span
                                className="text-2xs font-mono text-accent bg-accent/10 border border-accent/30 rounded-lg px-1.5 py-0.5 font-bold tabular-nums"
                                title={`Rank points contributed: +${Math.round(tPts).toLocaleString('en-US')}`}
                              >
                                {t('legacy.career.rankPoints', { points: Math.round(tPts).toLocaleString('en-US') })}
                              </span>
                            )}
                            {tItem.share_code && <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />}
                          </div>
                        </>
                      )
                      return tItem.share_code ? (
                        <Link
                          key={tItem.share_code}
                          to={`/tournaments/${tItem.share_code}`}
                          className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-elevated/60 active:bg-elevated focus-ring"
                        >
                          {rowContent}
                        </Link>
                      ) : (
                        <div
                          key={tItem.name}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          {rowContent}
                        </div>
                      )
                    })}
                </div>
              </Card>

              <PaginationBar
                page={safeTournamentsPage}
                totalPages={tournamentsTotal}
                totalItems={tournaments.length}
                onPrev={() => setTournamentsPage(Math.max(0, safeTournamentsPage - 1))}
                onNext={() => setTournamentsPage(Math.min(tournamentsTotal - 1, safeTournamentsPage + 1))}
              />
            </div>
          )}

          {(stats.tournamentStats.topPartners.length > 0 || stats.tournamentStats.topOpponents.length > 0) && (
            <div
              className={
                stats.tournamentStats.topPartners.length > 0 && stats.tournamentStats.topOpponents.length > 0
                  ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
                  : 'flex flex-col gap-2.5'
              }
            >
              {stats.tournamentStats.topPartners.length > 0 && (
                <Card padding="md" radius="xl" className="flex flex-col gap-1">
                  <p className="text-xs font-medium text-fg-dim pb-1">
                    {t('career.tournamentPartners')}
                  </p>
                  {stats.tournamentStats.topPartners.map((p) => (
                    <PairRow key={p.name} name={p.name} wins={p.wins} losses={0} count={p.count} />
                  ))}
                </Card>
              )}

              {stats.tournamentStats.topOpponents.length > 0 && (
                <Card padding="md" radius="xl" className="flex flex-col gap-1">
                  <p className="text-xs font-medium text-fg-dim pb-1">
                    {t('career.tournamentOpponents')}
                  </p>
                  {stats.tournamentStats.topOpponents.map((p) => (
                    <PairRow key={p.name} name={p.name} wins={p.wins} losses={0} count={p.count} />
                  ))}
                </Card>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
