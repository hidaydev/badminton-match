// src/pages/admin/AdminRatingsPage.tsx — Admin: ingest, revert, rebuild ratings.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRatingSources } from '../../queries/ratings'
import { communityQueryKey } from '../../queries/keys'
import { adminRequest } from '../../queries/admin'
import { getSaveErrorMessage } from '../../queries/errors'
import { t } from '@/i18n'
import AdminPageShell from '../../components/admin/AdminPageShell'
import ActionButton from '../../components/admin/ActionButton'
import Pager, { ADMIN_PAGE_SIZE } from '../../components/admin/Pager'
import { Button } from '../../../components/Button'
import { EmptyState } from '../../../components/EmptyState'
import { ErrorText } from '../../../components/ErrorText'
import { LoadingState } from '../../../components/LoadingState'
import { Spinner } from '../../../components/Spinner'
import Icon from '../../../components/Icon'
import { Card } from '../../../components/Card'

export default function AdminRatingsPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(0)
  const { data: sources, isLoading, isError, refetch } = useRatingSources()
  const [rebuildMsg, setRebuildMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [rebuilding, setRebuilding] = useState(false)

  const refreshRatingData = () => {
    void refetch()
    void queryClient.invalidateQueries({ queryKey: communityQueryKey('ratings') })
    void queryClient.invalidateQueries({ queryKey: communityQueryKey('sessions') })
    void queryClient.invalidateQueries({ queryKey: communityQueryKey('tournaments') })
  }

  const allSources = sources ?? []
  const totalPages = Math.max(1, Math.ceil(allSources.length / ADMIN_PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const slice = allSources.slice(safePage * ADMIN_PAGE_SIZE, (safePage + 1) * ADMIN_PAGE_SIZE)

  const runRebuild = async () => {
    if (rebuilding) return
    if (!window.confirm(t('admin.rebuildConfirm'))) return
    setRebuilding(true)
    setRebuildMsg(null)
    try {
      await adminRequest('POST', '/ratings/rebuild-all')
      setRebuildMsg({ kind: 'ok', text: t('admin.rebuildDone') })
      refreshRatingData()
    } catch (e) {
      setRebuildMsg({ kind: 'err', text: getSaveErrorMessage(e) })
    } finally {
      setRebuilding(false)
      setTimeout(() => setRebuildMsg(null), 5000)
    }
  }

  return (
    <AdminPageShell adminOnly>
      {({ run, busy }) => (
        <>
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 className="text-xs font-medium text-fg-dim">{t('admin.sectionRating')}</h2>
                <span className="text-2xs font-mono text-fg-dim tabular-nums">
                  {t('legacy.adminRatings.sources', { count: (sources ?? []).length })}
                </span>
              </div>
              <button
                type="button"
                onClick={() => runRebuild()}
                disabled={rebuilding || busy}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-elevated px-3 text-xs font-semibold text-fg hover:border-accent/60 hover:text-accent disabled-dim-faint transition-colors cursor-pointer shrink-0 focus-ring"
              >
                {rebuilding ? (
                  <Spinner size={13} className="text-accent" />
                ) : (
                  <Icon name="sync" size={13} className="text-accent" />
                )}
                <span>{rebuilding ? t('admin.rebuilding') : t('admin.rebuild')}</span>
              </button>
            </div>
            {rebuildMsg && (
              <p
                role={rebuildMsg.kind === 'ok' ? 'status' : 'alert'}
                className={`text-xs px-3 py-2 rounded-xl font-medium border ${rebuildMsg.kind === 'ok' ? 'bg-success/10 border-success/30 text-success' : 'bg-error/10 border-error/30 text-error'}`}
              >
                {rebuildMsg.text}
              </p>
            )}

            {isError ? (
              <Card padding="md" radius="xl" className="flex items-center justify-between gap-3">
                <ErrorText>{t('admin.section.failed')}</ErrorText>
                <Button variant="ghost" size="sm" onClick={() => void refetch()}>
                  {t('legacy.retry')}
                </Button>
              </Card>
            ) : isLoading ? (
              <LoadingState label={t('common.loading')} rows={4} />
            ) : (
              <>
                {slice.length === 0 ? (
                  <Card radius="xl">
                    <EmptyState title={t('admin.noSources')} />
                  </Card>
                ) : (
                  <Card variant="flush" radius="xl" className="divide-y divide-border-subtle">
                    {slice.map((src) => {
                      const isT = src.source_kind.startsWith('tournament')
                      const isManual = src.source_kind === 'manual'
                      const kindText = isT ? 'Tournament' : isManual ? 'Manual' : 'Session'
                      // The delete endpoint names the rating event, not the source.
                      const eventId = src.event_id
                      const countText = t(
                        src.event_count === 1 ? 'admin.pointEntry' : 'admin.pointEntries',
                        { count: src.event_count },
                      )
                      return (
                        <div key={src.source_id} className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between px-4 py-3 hover:bg-elevated/30 transition-colors">
                          <div className="flex flex-col min-w-0">
                            <span className="text-sm font-medium text-fg truncate">{src.source_name}</span>
                            <span className="text-2xs text-fg-dim font-mono tabular-nums mt-0.5">
                              {src.hasTitle ? (
                                <>
                                  {kindText}
                                  {src.source_date ? ` · ${src.source_date}` : ''}
                                  {' · '}
                                  {countText}
                                </>
                              ) : (
                                countText
                              )}
                            </span>
                            {isT && !src.finalized && (
                              <span className="text-2xs text-fg-dim mt-0.5">{t('admin.ingestNeedsFinalize')}</span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {isT && (
                              <ActionButton
                                tone={src.finalized ? 'green' : 'neutral'}
                                disabled={busy || rebuilding}
                                onClick={() => run(
                                  () => adminRequest('POST', `/ratings/sources/${src.source_id}/finalize`, { finalized: !src.finalized }),
                                  src.finalized ? t('admin.unfinalizeDone') : t('admin.finalizeDone'),
                                  refreshRatingData,
                                )}
                              >
                                {src.finalized ? t('admin.finalized') : t('admin.finalize')}
                              </ActionButton>
                            )}
                            {/* The API rejects ingest until the source is signed off,
                                so the sign-off is the only action a fresh tournament
                                row offers. Ingest appears once it is signed off.
                                Manual sources have no ingest endpoint. */}
                            {!isManual && (!isT || src.finalized) && (
                              <ActionButton
                                disabled={busy || rebuilding}
                                onClick={() => run(
                                  () => adminRequest('POST', isT ? '/ratings/ingest-tournament' : '/ratings/ingest-session',
                                    isT ? { tournamentId: src.source_id } : { sessionId: src.source_id }),
                                  t('admin.ingestDone'),
                                  refreshRatingData,
                                )}>
                                {t('admin.ingest')}
                              </ActionButton>
                            )}
                            {/* Revert is refused for a signed-off source, and a row
                                with no event has nothing to revert. A session is only
                                revertible after it is unlocked, which the API also
                                enforces. Manual sources are not revertible via session revert. */}
                            {!isManual && (isT ? !src.finalized && eventId !== null : true) && (
                              <ActionButton tone="red" disabled={!isT || busy || rebuilding}
                                title={isT ? undefined : t('admin.revertUnlockFirst')}
                                onClick={() => {
                                  if (window.confirm(t('admin.revertConfirm', { name: src.source_name, kind: t(isT ? 'admin.revertKind.tournament' : 'admin.revertKind.session') }))) {
                                    void run(
                                      () => adminRequest('POST', isT ? '/ratings/revert-tournament' : '/ratings/revert-session',
                                        isT ? { tournamentId: src.source_id } : { sessionId: src.source_id }),
                                      t('admin.revertDone'),
                                      refreshRatingData,
                                    )
                                  }
                                }}>
                                {t('admin.revert')}
                              </ActionButton>
                            )}
                            {/* A session event only exists while the session is
                                approved, and the API refuses that state; unlocking
                                removes the row, so there is nothing to delete. */}
                            {isT && <ActionButton tone="red"
                              disabled={src.finalized || eventId === null || busy || rebuilding}
                              title={src.finalized
                                ? t('admin.deleteSourceFinalized')
                                : eventId === null ? t('admin.deleteSourceNoEvent') : undefined}
                              onClick={() => {
                                if (eventId === null) return
                                if (window.confirm(t('admin.deleteSourceConfirm', { name: src.source_name }))) {
                                  void run(
                                    () => adminRequest('DELETE', `/rating-sources/${encodeURIComponent(eventId)}`),
                                    t('admin.deleteSourceDone'),
                                    refreshRatingData,
                                  )
                                }
                              }}>
                              {t('admin.deleteSource')}
                            </ActionButton>}
                          </div>
                        </div>
                      )
                    })}
                  </Card>
                )}

                <Pager page={safePage} total={allSources.length} onPage={setPage} />
              </>
            )}

            <p className="text-xs text-fg-dim px-1">{t('admin.rebuildHelp')}</p>
          </section>
        </>
      )}
    </AdminPageShell>
  )
}
