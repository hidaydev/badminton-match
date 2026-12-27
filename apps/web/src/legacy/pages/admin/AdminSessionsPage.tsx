// src/pages/admin/AdminSessionsPage.tsx — Admin: unlock & delete sessions.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSessionPage } from '../../queries'
import { communityQueryKey } from '../../queries/keys'
import { adminRequest } from '../../queries/admin'
import { useAdmin } from '../../context/AdminContext'
import { t } from '@/i18n'
import AdminPageShell from '../../components/admin/AdminPageShell'
import AdminRow from '../../components/admin/AdminRow'
import Pager, { ADMIN_PAGE_SIZE } from '../../components/admin/Pager'
import { Button } from '../../../components/Button'
import { Card } from '../../../components/Card'
import { ConfirmButton } from '../../../components/ConfirmButton'
import { EmptyState } from '../../../components/EmptyState'
import { ErrorText } from '../../../components/ErrorText'
import { LoadingState } from '../../../components/LoadingState'

export default function AdminSessionsPage() {
  const queryClient = useQueryClient()
  const { isAdminRole } = useAdmin()
  const [page, setPage] = useState(0)
  // One server page per table page, so the table can reach sessions older
  // than the server's 500-row cap instead of silently stopping there.
  const { data: sessions, total, isLoading, isError, refetch, isPlaceholderData } =
    useSessionPage(page, ADMIN_PAGE_SIZE)

  const refreshSessions = () => {
    void refetch()
    void queryClient.invalidateQueries({ queryKey: communityQueryKey('sessions') })
    void queryClient.invalidateQueries({ queryKey: communityQueryKey('ratings') })
  }

  const slice = sessions

  // Delete is open to the admin role on any status, and to every admin on a draft.
  const canDelete = (status: string | null | undefined) =>
    isAdminRole || (status ?? 'draft') === 'draft'

  return (
    <AdminPageShell>
      {({ run, busy }) => (
        <>
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-medium text-fg-dim">{t('admin.sectionSession')}</h2>
              <span className="text-xs font-mono text-fg-dim tabular-nums">
                {t(total === 1 ? 'admin.sessionCountOne' : 'admin.sessionCount', { count: total })}
              </span>
            </div>

            {isError ? (
              <Card padding="md" radius="xl" className="flex items-center justify-between gap-3">
                <ErrorText>{t('sessions.loadFailed')}</ErrorText>
                <Button variant="ghost" size="sm" onClick={() => void refetch()}>
                  {t('legacy.retry')}
                </Button>
              </Card>
            ) : isLoading || isPlaceholderData ? (
              <LoadingState label={t('common.loading')} rows={4} />
            ) : (
              <>
                {slice.length === 0 ? (
                  <Card radius="xl">
                    <EmptyState title={t('admin.noSessions')} />
                  </Card>
                ) : (
                  <Card variant="flush" radius="xl" className="divide-y divide-border-subtle">
                    {slice.map((s) => (
                      <AdminRow
                        key={s.id}
                        name={
                          <>
                            <span className="text-sm font-medium text-fg truncate">{s.title || t('admin.untitled')}</span>
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-2xs text-fg-dim font-mono tabular-nums mt-0.5">
                              <span>{s.date}</span>
                              <span>·</span>
                              <span>{t('legacy.home.draftMeta', { players: s.playerCount, games: s.totalGames })}</span>
                              <span>·</span>
                              <span className={s.locked ? 'text-accent font-medium font-sans' : 'text-fg-dim font-sans'}>
                                {s.locked ? t('admin.locked') : t('admin.draft')}
                              </span>
                            </div>
                            {canDelete(s.status) && (
                              <span id={`admin-session-delete-warning-${s.id}`} className="text-2xs text-fg-dim mt-0.5">
                                {t('admin.sessionDeleteWarning')}
                              </span>
                            )}
                          </>
                        }
                        actions={
                          <>
                            {/* Unlock withdraws the session's approval, so it takes a second, explicit tap. */}
                            {s.locked && (
                              <ConfirmButton
                                variant="secondary"
                                confirmLabel={t('admin.unlockConfirm')}
                                disabled={busy}
                                onConfirm={() => void run(
                                  () => adminRequest('POST', `/sessions/${s.id}/unlock`),
                                  t('admin.unlocked'),
                                  refreshSessions,
                                )}
                              >
                                {t('admin.unlock')}
                              </ConfirmButton>
                            )}
                            {!canDelete(s.status) ? (
                              <span className="max-w-36 text-right text-2xs text-fg-dim">
                                {t('admin.lockedDeleteAdminOnly')}
                              </span>
                            ) : (
                              <ConfirmButton
                                variant="danger"
                                aria-describedby={`admin-session-delete-warning-${s.id}`}
                                confirmLabel={t('admin.deleteConfirm')}
                                disabled={busy}
                                onConfirm={() => void run(
                                  () => adminRequest('POST', `/sessions/${s.id}/delete`),
                                  t('admin.sessionDeleted'),
                                  refreshSessions,
                                )}
                              >
                                {t('legacy.delete')}
                              </ConfirmButton>
                            )}
                          </>
                        }
                      />
                    ))}
                  </Card>
                )}

                <Pager page={page} total={total} onPage={setPage} />
              </>
            )}
          </section>
        </>
      )}
    </AdminPageShell>
  )
}
