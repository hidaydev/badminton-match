import { t } from '../i18n'

/** Compact lists such as admin approval queues and claim histories. */
export const PAGE_SIZE_COMPACT = 5
/** Standard tables and medium lists such as members, tournaments, and admin consoles. */
export const PAGE_SIZE_DEFAULT = 10
/** Long browse lists such as sessions and player rosters. */
export const PAGE_SIZE_LIST = 20

const NAV_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center rounded-xl border border-border-subtle bg-surface px-3.5 text-xs font-medium text-fg-dim transition-[color,border-color,transform] hover:border-border hover:text-fg active:scale-95 disabled-dim-ghost disabled:pointer-events-none focus-ring'

export interface PaginationBarProps {
  /** Zero-based current page index. */
  page: number
  /** Total number of loaded pages (at least 1). */
  totalPages: number
  /** Optional total item count to display alongside the page indicator. */
  totalItems?: number
  /** When true, Next stays enabled on the last loaded page and triggers `onNext` to fetch more. */
  hasMore?: boolean
  loadingMore?: boolean
  onPrev: () => void
  onNext: () => void
  className?: string
}

/**
 * Shared mobile-first hairline pagination bar used across long lists
 * (Players, Rankings, Sessions, Player Profile matches & sessions).
 * Keeps every list compact without endless scrolling.
 */
export function PaginationBar({
  page,
  totalPages,
  totalItems,
  hasMore = false,
  loadingMore = false,
  onPrev,
  onNext,
  className = '',
}: PaginationBarProps) {
  const safeTotal = Math.max(1, totalPages)
  if (safeTotal <= 1 && !hasMore) return null

  const canPrev = page > 0
  const canNext = page < safeTotal - 1 || hasMore

  return (
    <nav
      aria-label={t('pagination.label')}
      className={`flex items-center justify-between gap-2 ${className}`.trim()}
    >
      <button
        type="button"
        onClick={onPrev}
        disabled={!canPrev}
        className={NAV_BUTTON_CLASS}
      >
        {t('common.prev')}
      </button>

      <span className="text-xs font-mono text-fg-dim tabular-nums">
        {hasMore ? `${page + 1} / ${safeTotal}+` : `${page + 1} / ${safeTotal}`}
        {totalItems !== undefined && !hasMore && (
          <span className="text-fg-dim/70"> · {totalItems}</span>
        )}
      </span>

      <button
        type="button"
        onClick={onNext}
        disabled={!canNext || loadingMore}
        className={NAV_BUTTON_CLASS}
      >
        {loadingMore ? t('common.loading') : t('common.next')}
      </button>
    </nav>
  )
}
