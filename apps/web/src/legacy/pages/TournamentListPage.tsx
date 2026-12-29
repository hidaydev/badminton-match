// src/pages/TournamentListPage.tsx: list of all tournaments (classic & team cup).
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from '../router'
import { useListTournaments } from '../queries'
import { useAdmin } from '../context/AdminContext'
import { t } from '../../i18n'
import Icon from '../../components/Icon'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { Chip } from '../../components/Chip'
import { EmptyState } from '../../components/EmptyState'
import { ErrorText } from '../../components/ErrorText'
import { PAGE_SIZE_DEFAULT, PaginationBar } from '../../components/PaginationBar'

const MONTH_NAMES = ['', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const TOURNAMENTS_PER_PAGE = PAGE_SIZE_DEFAULT

export default function TournamentListPage() {
  const navigate = useNavigate()
  // Only a host or admin may create a tournament; members browse the list.
  const { isAdmin } = useAdmin()
  const [selectedFormat, setSelectedFormat] = useState<'all' | 'team' | 'classic'>('all')
  const [page, setPage] = useState(0)
  const listTopRef = useRef<HTMLDivElement>(null)
  const { data: tournaments = [], isLoading, isError, refetch } = useListTournaments()

  const formatCounts = useMemo(() => {
    let team = 0
    let classic = 0
    for (const item of tournaments) {
      if (item.format === 'team') team++
      else classic++
    }
    return { all: tournaments.length, team, classic }
  }, [tournaments])

  const filtered = useMemo(() => {
    if (selectedFormat === 'all') return tournaments
    return tournaments.filter((tItem) => tItem.format === selectedFormat)
  }, [tournaments, selectedFormat])

  const totalPages = Math.max(1, Math.ceil(filtered.length / TOURNAMENTS_PER_PAGE))
  const safePage = Math.min(page, totalPages - 1)
  const pageItems = filtered.slice(safePage * TOURNAMENTS_PER_PAGE, (safePage + 1) * TOURNAMENTS_PER_PAGE)

  const goToPage = (nextPage: number) => {
    setPage(nextPage)
    if (typeof listTopRef.current?.scrollIntoView === 'function') {
      listTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl">{t('tournaments.title')}</h1>
          <span className="text-xs font-mono tabular-nums text-fg-dim font-medium">
            {filtered.length} {t('common.total')}
          </span>
        </div>
        {isAdmin && (
          <Button
            size="sm"
            onClick={() => navigate('/tournaments/new')}
            className="inline-flex items-center gap-1.5 shrink-0"
          >
            <Icon name="plus" size={14} />
            {t('tournaments.newButton').replace(/^\+\s*/, '')}
          </Button>
        )}
      </div>

      {/* Filter Format Chips */}
      <div ref={listTopRef} className="flex items-center gap-1.5 overflow-x-auto py-0.5 -my-0.5 no-scrollbar text-xs scroll-mt-20">
        {(['all', 'team', 'classic'] as const).map((fmt) => {
          const isSelected = selectedFormat === fmt
          const label = fmt === 'all'
            ? t('common.all')
            : fmt === 'team'
              ? t('tournaments.formatTeam')
              : t('tournaments.formatClassic')
          const count = formatCounts[fmt]
          return (
            <Chip
              key={fmt}
              variant="pill"
              size="sm"
              selected={isSelected}
              onClick={() => { setSelectedFormat(fmt); setPage(0) }}
              className="shrink-0"
            >
              <span>{label}</span>
              <span className="font-mono text-2xs opacity-75 tabular-nums">{count}</span>
            </Chip>
          )
        })}
      </div>

      {isError && (
        <Card padding="md" radius="xl" className="flex items-center justify-between gap-3 border-error/30 bg-error/10">
          <ErrorText>{t('tournaments.loadFailed')}</ErrorText>
          <Button variant="secondary" size="sm" onClick={() => void refetch()}>
            {t('legacy.retry')}
          </Button>
        </Card>
      )}

      {!isError && isLoading && (
        <div role="status" className="bg-surface border border-border-subtle rounded-xl overflow-hidden divide-y divide-border-subtle animate-pulse">
          <span className="sr-only">{t('common.loading')}</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3.5 px-4 py-3">
              <div className="w-11 h-11 bg-elevated rounded-lg shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-3/4 bg-elevated rounded-lg" />
                <div className="h-3 w-1/4 bg-elevated rounded-lg" />
              </div>
              <div className="w-16 h-6 bg-elevated rounded-lg shrink-0" />
            </div>
          ))}
        </div>
      )}

      {!isError && !isLoading && filtered.length === 0 && (
        <Card radius="xl">
          {tournaments.length === 0 ? (
            <EmptyState title={t('tournaments.noTournamentsYet')} />
          ) : (
            <EmptyState
              title={t('tournaments.emptyFilter')}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSelectedFormat('all')
                    setPage(0)
                  }}
                >
                  {t('tournaments.clearFilter')}
                </Button>
              }
            />
          )}
        </Card>
      )}

      {!isError && !isLoading && filtered.length > 0 && (
        <>
          <Card variant="flush" radius="xl" className="divide-y divide-border-subtle">
            {pageItems.map((tItem) => {
            const isTeam = tItem.format === 'team'
            const dateParts = tItem.date ? tItem.date.split('-') : []
            const year = dateParts[0]
            const monthNum = parseInt(dateParts[1] || '0', 10)
            const day = dateParts[2] || '—'
            const month = MONTH_NAMES[monthNum] || ''

            return (
              <button
                key={tItem.id}
                type="button"
                onClick={() => navigate(`/tournaments/${tItem.id}`)}
                className="w-full min-h-11 flex items-center gap-3.5 px-4 py-3 hover:bg-elevated text-left transition-colors active:bg-elevated/70 focus-ring"
              >
                {/* Date Badge */}
                <div className="w-11 h-11 rounded-lg bg-elevated border border-border-subtle flex flex-col items-center justify-center shrink-0">
                  <span className="text-sm font-bold font-mono tabular-nums text-fg leading-none">{day}</span>
                  <span className="text-2xs font-mono font-semibold text-fg-dim uppercase leading-none mt-1">
                    {month}
                  </span>
                </div>

                {/* Name, then one metadata line: format and year */}
                <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                  <span className="text-sm font-semibold text-fg line-clamp-2 break-words">
                    {tItem.name || t('tournaments.untitled')}
                  </span>
                  <span className="block truncate text-2xs font-mono tabular-nums text-fg-dim">
                    <span className={isTeam ? 'text-accent font-semibold' : 'text-info font-semibold'}>
                      {isTeam ? t('tournaments.formatTeam') : t('tournaments.formatClassic')}
                    </span>
                    {year ? ` · ${year}` : ''}
                  </span>
                </div>

                {/* Arrow */}
                <div className="shrink-0 flex items-center">
                  <Icon name="chevron-right" size={16} className="text-fg-dim" />
                </div>
              </button>
            )
          })}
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
    </div>
  )
}
