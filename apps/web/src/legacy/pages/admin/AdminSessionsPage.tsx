// src/pages/admin/AdminSessionsPage.tsx — Admin: unlock & delete sessions.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSessionPage } from '../../queries'
import { communityQueryKey } from '../../queries/keys'
import { adminRequest } from '../../queries/admin'
import { useAdmin } from '../../context/AdminContext'
import { t } from '@/i18n'
import AdminPageShell from '../../components/admin/AdminPageShell'
import ActionButton from '../../components/admin/ActionButton'
import Pager, { ADMIN_PAGE_SIZE } from '../../components/admin/Pager'
import { Button } from '../../../components/Button'
import { Card } from '../../../components/Card'
import { EmptyState } from '../../../components/EmptyState'
import { ErrorText } from '../../../components/ErrorText'
import { LoadingState } from '../../../components/LoadingState'

export default function AdminSessionsPage() {
  const queryClient = useQueryClient()
  const { isAdminRole } = useAdmin()
  const [page, setPage] = useState(0)
  // Unlock withdraws the session's approval, so it takes a second, explicit tap.
  const [unlockConfirmId, setUnlockConfirmId] = useState<string | null>(null)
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
                      <div key={s.id} className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between px-4 py-3 hover:bg-elevated/30 transition-colors">
                        <div className="flex flex-col min-w-0">
                          <span className="text-sm font-medium text-fg truncate">{s.title || 'Untitled'}</span>
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-2xs text-fg-dim font-mono tabular-nums mt-0.5">
                            <span>{s.date}</span>
                            <span>·</span>
                            <span>{t('legacy.home.draftMeta', { players: s.playerCount, games: s.totalGames })}</span>
                            <span>·</span>
                            <span className={s.locked ? 'text-accent font-medium font-sans' : 'text-fg-dim font-sans'}>
                              {s.locked ? t('admin.locked') : t('admin.draft')}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {s.locked && unlockConfirmId !== s.id && (
                            <ActionButton tone="amber" disabled={busy} onClick={() => setUnlockConfirmId(s.id)}>
                              {t('admin.unlock')}
                            </ActionButton>
                          )}
                          {s.locked && unlockConfirmId === s.id && (
                            <>
                              <ActionButton
                                tone="amber"
                                disabled={busy}
                                onClick={() => {
                                  setUnlockConfirmId(null)
                                  void run(
                                    () => adminRequest('POST', `/sessions/${s.id}/unlock`),
                                    t('admin.unlocked'),
                                    refreshSessions,
                                  )
                                }}
                              >
                                {t('admin.unlockConfirm')}
                              </ActionButton>
                              <ActionButton tone="neutral" disabled={busy} onClick={() => setUnlockConfirmId(null)}>
                                {t('admin.cancel')}
                              </ActionButton>
                            </>
                          )}
                          {!isAdminRole && (s.status ?? 'draft') !== 'draft' ? (
                            <span className="text-2xs text-fg-dim max-w-36 md:text-right">
                              {t('admin.lockedDeleteAdminOnly')}
                            </span>
                          ) : (
                            <ActionButton
                              tone="red"
                              disabled={busy}
                              onClick={() => {
                                if (window.confirm(t('admin.sessionDeleteConfirm', { title: s.title || 'Untitled', date: s.date }))) {
                                  void run(
                                    () => adminRequest('POST', `/sessions/${s.id}/delete`),
                                    t('admin.sessionDeleted'),
                                    refreshSessions,
                                  )
                                }
                              }}
                            >
                              {t('legacy.delete')}
                            </ActionButton>
                          )}
                        </div>
                      </div>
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
