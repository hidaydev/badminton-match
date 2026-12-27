import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '../../router'
import { useListTournaments } from '../../queries'
import { communityQueryKey } from '../../queries/keys'
import { adminRequest } from '../../queries/admin'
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

export default function AdminTournamentsPage() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(0)
  const navigate = useNavigate()
  const { data: tournaments, isLoading, isError, refetch } = useListTournaments()

  const refreshTournaments = () => {
    void refetch()
    void queryClient.invalidateQueries({ queryKey: communityQueryKey('tournaments') })
    void queryClient.invalidateQueries({ queryKey: communityQueryKey('ratings') })
  }

  const allTournaments = tournaments ?? []
  const totalPages = Math.max(1, Math.ceil(allTournaments.length / ADMIN_PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const slice = allTournaments.slice(
    safePage * ADMIN_PAGE_SIZE,
    (safePage + 1) * ADMIN_PAGE_SIZE,
  )

  return (
    <AdminPageShell>
      {({ run, busy }) => (
        <>
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-medium text-fg-dim">{t('admin.sectionTournament')}</h2>
              <span className="text-xs font-mono text-fg-dim tabular-nums">{t('legacy.adminTournaments.count', { count: allTournaments.length })}</span>
            </div>

            {isError ? (
              <Card padding="md" radius="xl" className="flex items-center justify-between gap-3">
                <ErrorText>{t('tournaments.error.load')}</ErrorText>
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
                    <EmptyState
                      title={t('admin.noTournaments')}
                      description={t('admin.noTournamentsHint')}
                      action={
                        <Button variant="secondary" size="sm" onClick={() => navigate('/tournaments')}>
                          {t('tournaments.backToList')}
                        </Button>
                      }
                    />
                  </Card>
                ) : (
                  <Card variant="flush" radius="xl" className="divide-y divide-border-subtle">
                    {slice.map((t2) => (
                      <AdminRow
                        key={t2.id}
                        name={
                          <>
                            <span className="text-sm font-medium text-fg truncate">{t2.name || t('admin.untitledTournament')}</span>
                            <div className="flex items-center gap-2 text-2xs text-fg-dim font-mono tabular-nums mt-0.5">
                              <span>{t2.date}</span>
                              <span>·</span>
                              <span className={t2.format === 'team' ? 'text-accent font-medium font-sans' : 'text-fg-dim font-sans'}>
                                {t2.format === 'team' ? t('tournaments.formatTeam') : t('tournaments.formatClassic')}
                              </span>
                            </div>
                            <span id={`admin-tournament-delete-warning-${t2.id}`} className="text-2xs text-fg-dim mt-0.5">
                              {t('admin.tournamentDeleteWarning')}
                            </span>
                          </>
                        }
                        actions={
                          <ConfirmButton
                            variant="danger"
                            aria-describedby={`admin-tournament-delete-warning-${t2.id}`}
                            confirmLabel={t('admin.deleteConfirm')}
                            disabled={busy}
                            onConfirm={() => void run(
                              () => adminRequest('POST', `/tournaments/${t2.id}/delete`),
                              t('admin.tournamentDeleted'),
                              refreshTournaments,
                            )}
                          >
                            {t('legacy.delete')}
                          </ConfirmButton>
                        }
                      />
                    ))}
                  </Card>
                )}

                <Pager page={safePage} total={allTournaments.length} onPage={setPage} />
              </>
            )}
          </section>
        </>
      )}
    </AdminPageShell>
  )
}
