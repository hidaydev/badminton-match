import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { t } from '../i18n'
import Icon from './Icon'
import { PAGE_COLUMN } from './Page'

export interface TopBarProps {
  title?: ReactNode
  brand?: ReactNode
  onBack?: () => void
  /** Fallback route used when showing a back button without a custom `onBack` handler. */
  backTo?: string
  backLabel?: string
  right?: ReactNode
  children?: ReactNode
}

export function TopBar({
  title,
  brand,
  onBack,
  backTo,
  backLabel = t('shell.back'),
  right,
  children,
}: TopBarProps) {
  const navigate = useNavigate()
  const handleBack = onBack ?? (backTo !== undefined
    ? () => (window.history.length <= 1 ? navigate(backTo) : navigate(-1))
    : undefined)

  return (
    <header className="sticky top-0 z-30 border-b border-border-subtle bg-ground/95 backdrop-blur-sm pt-[env(safe-area-inset-top)]">
      <div className={`${PAGE_COLUMN} h-14 flex items-center gap-2`}>
        {handleBack !== undefined && (
          <button
            type="button"
            onClick={handleBack}
            className="h-11 w-11 -ml-2.5 shrink-0 flex items-center justify-center rounded-lg text-fg-dim hover:text-fg active:scale-90 transition-[color,transform] focus-ring"
            aria-label={backLabel}
          >
            <Icon name="chevron-left" size={18} />
          </button>
        )}
        {brand}
        {title !== undefined && (
          <span className="text-sm font-semibold text-fg tracking-tight truncate flex-1 min-w-0">
            {title}
          </span>
        )}
        {right !== undefined && (
          <div className="ml-auto flex items-center gap-2 shrink-0">
            {right}
          </div>
        )}
      </div>
      {children}
    </header>
  )
}
