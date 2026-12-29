// src/pages/SessionListPage.tsx: logbook of past and active match sessions.
import { useEffect, useRef, useState } from 'react'
import { useLegacySlug, useNavigate } from '../router'
import { useListSessions } from '../queries'
import { getSession, publishSession, currentCommunitySlug } from '../queries/endpoints'
import { getSaveErrorMessage } from '../queries/errors'
import { PENDING_OVERWRITE_WINDOW_MS, recordPendingPublish, useStore } from '../store'
import { useAdmin } from '../context/AdminContext'
import { communityHref } from '../../routes.manifest'
import { t } from '../../i18n'
import Icon from '../../components/Icon'
import { Button, ButtonLink } from '../../components/Button'
import { Card } from '../../components/Card'
import { PAGE_TITLE } from '../../components/PageHeader'
import { Chip } from '../../components/Chip'
import { ErrorText } from '../../components/ErrorText'
import { Input, SearchInput } from '../../components/Field'
import { EmptyState } from '../../components/EmptyState'
import { PAGE_SIZE_LIST, PaginationBar } from '../../components/PaginationBar'

const MONTH_NAMES = ['', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const SESSIONS_PER_PAGE = PAGE_SIZE_LIST

export default function SessionListPage() {
  const navigate = useNavigate()
  const slug = useLegacySlug()
  const { isAdmin } = useAdmin()
  const [query, setQuery] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'locked'>('all')
  const [page, setPage] = useState(0)
  const [pendingNext, setPendingNext] = useState(false)
  const [filterKey, setFilterKey] = useState('||all')
  const listTopRef = useRef<HTMLDivElement>(null)
  const currentFilterKey = `${query}|${dateFilter}|${statusFilter}`
  if (filterKey !== currentFilterKey) {
    setFilterKey(currentFilterKey)
    setPage(0)
    setPendingNext(false)
  }
  const pendingPublish = useStore((s) => s.pendingPublish)
  const setPendingPublish = useStore((s) => s.setPendingPublish)
  const [busyPending, setBusyPending] = useState(false)
  // Both flags are keyed by the record's timestamp: a new record cannot
  // inherit a confirmation panel or an expiry from the previous one.
  const [confirmingAt, setConfirmingAt] = useState<number | null>(null)
  const [expiredAt, setExpiredAt] = useState<number | null>(null)
  const failedAt = pendingPublish?.failedAt ?? null
  const confirmingOverwrite = failedAt !== null && confirmingAt === failedAt
  const overwriteExpired = failedAt !== null && expiredAt === failedAt

  // Hide the overwrite action as soon as the record crosses the window; the
  // handler enforces the same limit in case a click races the timer.
  useEffect(() => {
    if (failedAt === null) return
    const remaining = failedAt + PENDING_OVERWRITE_WINDOW_MS - Date.now()
    const timer = setTimeout(() => setExpiredAt(failedAt), Math.max(0, remaining))
    return () => clearTimeout(timer)
  }, [failedAt])

  const hasFilter = Boolean(query.trim() || dateFilter || statusFilter !== 'all')
  // Server-side search and paging: the query covers the whole logbook, and
  // "load more" asks for the next page instead of the list stopping at 100.
  const {
    data: serverSessions = [],
    total,
    isLoading,
    isError,
    hasMore,
    loadMore,
    isLoadingMore,
    refetch,
  } = useListSessions({
    q: query.trim() || undefined,
    date: dateFilter || undefined,
  })
  const activeCount = serverSessions.filter((s) => !s.locked).length
  const lockedCount = serverSessions.filter((s) => s.locked).length
  const filtered = statusFilter === 'all'
    ? serverSessions
    : serverSessions.filter((s) => (statusFilter === 'locked' ? s.locked : !s.locked))

  /** The record may only be touched while it still belongs to this session. */
  function activePendingSessionId(): string | null {
    if (pendingPublish === null) return null
    if (currentCommunitySlug() === '') return null
    if (useStore.getState().cloudSessionId !== pendingPublish.cloudSessionId) return null
    return pendingPublish.cloudSessionId
  }

  /** The safe default: show the server's current state and drop the copy. */
  function reloadPendingSession() {
    if (pendingPublish === null) return
    const cloudSessionId = pendingPublish.cloudSessionId
    if (activePendingSessionId() !== null && !busyPending) {
      setPendingPublish(null)
    }
    void navigate(`/s/${cloudSessionId}`)
  }

  /**
   * Forcing a stale copy over the server replaces the whole schedule, so this
   * only runs from the explicit confirmation and only inside the age window.
   */
  async function overwritePendingPublish() {
    if (pendingPublish === null || busyPending) return
    const cloudSessionId = activePendingSessionId()
    if (cloudSessionId === null) return
    if (Date.now() - pendingPublish.failedAt > PENDING_OVERWRITE_WINDOW_MS) {
      setExpiredAt(pendingPublish.failedAt)
      setConfirmingAt(null)
      return
    }
    setBusyPending(true)
    setConfirmingAt(null)
    try {
      // The stored basis is older than the server. This is an explicit,
      // confirmed overwrite, so read the current version once and publish the
      // copy on top of it.
      const fresh = await getSession(cloudSessionId)
      const snapshot = fresh?.version != null
        ? { ...pendingPublish.snapshot, version: fresh.version }
        : pendingPublish.snapshot
      const updated = await publishSession(cloudSessionId, snapshot)
      if (useStore.getState().cloudSessionId === cloudSessionId) {
        useStore.getState().setCloudVersion(updated?.version ?? null)
        useStore.getState().setPendingPublish(null)
        await refetch()
      }
    } catch (error) {
      // Refuse to write after expiry: the 401 handler may already have cleared
      // the store for the next account on this device.
      recordPendingPublish({ ...pendingPublish, message: getSaveErrorMessage(error) })
    } finally {
      setBusyPending(false)
    }
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / SESSIONS_PER_PAGE))
  const safePage = Math.min(page, totalPages - 1)
  const pageSessions = filtered.slice(safePage * SESSIONS_PER_PAGE, (safePage + 1) * SESSIONS_PER_PAGE)

  const scrollListTop = () => {
    if (typeof listTopRef.current?.scrollIntoView === 'function') {
      listTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }

  // When Next triggered a server page fetch, advance as soon as the new page arrives,
  // or clear the pending flag if the server ran out or errored.
  if (pendingNext) {
    if (isError || (!isLoadingMore && !hasMore)) {
      setPendingNext(false)
    } else if (!isLoadingMore && safePage < totalPages - 1) {
      setPendingNext(false)
      setPage(safePage + 1)
    }
  }

  const goToPage = (nextPage: number) => {
    setPendingNext(false)
    setPage(nextPage)
    scrollListTop()
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header Title */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h1 className={PAGE_TITLE}>{t('sessions.title')}</h1>
          <span className="text-xs font-mono text-fg-dim font-medium tabular-nums">
            {hasFilter ? `${filtered.length} / ${total}` : total} {t('common.total')}
          </span>
        </div>
        {isAdmin && (
          <ButtonLink to={communityHref(slug, '/session/new')} size="sm" className="inline-flex items-center gap-1.5 shrink-0">
            <Icon name="plus" size={14} />
            {t('home.newSession')}
          </ButtonLink>
        )}
      </div>

      {/* A write that did not reach the server is never dropped. Reloading
          the session is the default: it shows the current server state. The
          copy may only be forced over a collaborator after an explicit
          confirmation, and only while the record is fresh. */}
      {pendingPublish && (
        <div className="flex flex-col gap-3 rounded-xl border border-error/60 bg-error/10 p-3 sm:flex-row sm:items-start">
          <div className="flex-1 min-w-0">
            <ErrorText className="font-semibold">{t('sessions.unsaved.title')}</ErrorText>
            <p className="text-xs text-fg-dim">
              {pendingPublish.message ?? t('sessions.unsaved.body')}
            </p>
            {overwriteExpired && (
              <p className="mt-1 text-xs text-fg-dim">{t('sessions.unsaved.tooOld')}</p>
            )}
          </div>

          {confirmingOverwrite ? (
            <div className="flex shrink-0 flex-col gap-2 sm:items-end">
              <p className="text-xs font-semibold text-fg">{t('sessions.unsaved.confirm')}</p>
              <p className="text-xs text-fg-dim">{t('sessions.unsaved.confirmBody')}</p>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfirmingAt(null)}
                  disabled={busyPending}
                >
                  {t('sessions.unsaved.cancel')}
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  loading={busyPending}
                  onClick={() => void overwritePendingPublish()}
                  className="font-bold"
                >
                  {t('sessions.unsaved.confirmYes')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={reloadPendingSession}
                disabled={busyPending}
                className="font-semibold"
              >
                {t('sessions.unsaved.reload')}
              </Button>
              {!overwriteExpired && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmingAt(pendingPublish.failedAt)}
                  disabled={busyPending}
                  className="font-semibold"
                >
                  {t('sessions.unsaved.overwrite')}
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPendingPublish(null)}
                disabled={busyPending}
              >
                {t('sessions.unsaved.dismiss')}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Search & Date Filter Bar */}
      <div ref={listTopRef} className="flex flex-col gap-2.5 scroll-mt-20">
        <div className="flex flex-col sm:flex-row gap-2">
          <SearchInput
            containerClassName="flex-1"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('sessions.searchPlaceholder')}
            aria-label={t('sessions.searchPlaceholder')}
          />
          <div className="flex items-center gap-1.5 sm:shrink-0">
            <Input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label={t('sessions.filterDate')}
              className="w-full sm:w-auto px-2.5 font-mono tabular-nums"
            />
            {dateFilter && (
              <Button variant="secondary" size="sm" onClick={() => setDateFilter('')}>
                {t('sessions.clear')}
              </Button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Chip size="sm" variant="pill" selected={statusFilter === 'all'} onClick={() => setStatusFilter('all')}>
            <span>{t('common.all')}</span>
            {!isLoading && (
              <span className="font-mono text-2xs opacity-75 tabular-nums">{serverSessions.length}</span>
            )}
          </Chip>
          <Chip size="sm" variant="pill" selected={statusFilter === 'active'} onClick={() => setStatusFilter('active')}>
            <span>{t('sessions.active')}</span>
            {!isLoading && (
              <span className="font-mono text-2xs opacity-75 tabular-nums">{activeCount}</span>
            )}
          </Chip>
          <Chip size="sm" variant="pill" selected={statusFilter === 'locked'} onClick={() => setStatusFilter('locked')}>
            <span>{t('sessions.locked')}</span>
            {!isLoading && (
              <span className="font-mono text-2xs opacity-75 tabular-nums">{lockedCount}</span>
            )}
          </Chip>
        </div>
      </div>

      {isError && (
        <div className="flex items-center gap-3">
          <ErrorText>{t('sessions.loadFailed')}</ErrorText>
          <Button variant="ghost" size="sm" onClick={() => void refetch()}>
            {t('legacy.retry')}
          </Button>
        </div>
      )}

      {!isError && isLoading && (
        <div role="status" className="bg-surface border border-border-subtle rounded-xl overflow-hidden divide-y divide-border-subtle animate-pulse">
          <span className="sr-only">{t('common.loading')}</span>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3.5 px-4 py-3">
              <div className="w-11 h-11 bg-elevated rounded-lg shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-3/4 bg-elevated rounded" />
                <div className="h-3 w-1/4 bg-elevated rounded" />
              </div>
              <div className="w-12 h-6 bg-elevated rounded shrink-0" />
            </div>
          ))}
        </div>
      )}

      {!isError && !isLoading && filtered.length === 0 && (
        <Card radius="xl">
          <EmptyState
            title={hasFilter ? t('sessions.noSessionsFound') : t('sessions.noSessionsYet')}
            description={
              hasFilter || isAdmin
                ? hasFilter
                  ? t('sessions.emptyHintFilter')
                  : t('sessions.emptyHint')
                : undefined
            }
            action={
              hasFilter ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setQuery('')
                    setDateFilter('')
                    setStatusFilter('all')
                  }}
                >
                  {t('sessions.clearFilters')}
                </Button>
              ) : isAdmin ? (
                <ButtonLink to={communityHref(slug, '/session/new')} className="inline-flex items-center">
                  {t('home.newSession')}
                </ButtonLink>
              ) : undefined
            }
          />
        </Card>
      )}

      {!isError && !isLoading && pageSessions.length > 0 && (
        <>
          <Card variant="flush" radius="xl">
            <div className="divide-y divide-border-subtle">
              {pageSessions.map((s) => {
              const dateParts = s.date ? s.date.split('-') : []
              const year = dateParts[0]
              const monthNum = parseInt(dateParts[1] || '0', 10)
              const day = dateParts[2] || '—'
              const month = MONTH_NAMES[monthNum] || ''

              return (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => navigate(`/s/${s.id}`)}
                  className="w-full min-h-11 flex items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-elevated/60 active:bg-elevated focus-ring cursor-pointer"
                >
                  {/* Date Badge */}
                  <div className="w-11 h-11 rounded-lg bg-elevated border border-border-subtle flex flex-col items-center justify-center shrink-0">
                    <span className="text-sm font-bold font-mono text-fg leading-none tabular-nums">{day}</span>
                    <span className={`text-2xs font-mono font-semibold uppercase leading-none mt-1 ${s.locked ? 'text-fg-dim' : 'text-accent'}`}>
                      {month}
                    </span>
                  </div>

                  {/* Title & Status */}
                  <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                    <span className="text-sm font-medium text-fg line-clamp-2 break-words">
                      {s.title || t('sessions.untitled')}
                    </span>
                    <div className="flex items-center gap-1.5 text-2xs font-mono min-w-0">
                      {!s.locked && <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" aria-hidden="true" />}
                      <span className="break-words text-fg-dim tabular-nums">
                        <span className={s.locked ? 'text-fg-dim font-medium' : 'text-success font-semibold'}>
                          {s.locked ? t('sessions.locked') : t('sessions.active')}
                        </span>
                        {' · '}
                        {year}
                        {' · '}
                        {t('legacy.home.draftMeta', { players: s.playerCount, games: s.totalGames })}
                      </span>
                    </div>
                  </div>

                  <Icon name="chevron-right" size={16} className="text-fg-dim shrink-0" />
                </button>
              )
            })}
          </div>
        </Card>

          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            hasMore={hasMore}
            loadingMore={isLoadingMore}
            onPrev={() => goToPage(Math.max(0, safePage - 1))}
            onNext={() => {
              if (safePage < totalPages - 1) goToPage(safePage + 1)
              else if (hasMore && !isLoadingMore) {
                setPendingNext(true)
                void loadMore()
              }
            }}
          />
        </>
      )}
    </div>
  )
}
