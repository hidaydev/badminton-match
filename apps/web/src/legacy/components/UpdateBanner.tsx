import { useId } from 'react'
import { Button } from '../../components/Button'
import Icon from '../../components/Icon'
import { useEscapeKey } from '../hooks/useEscapeKey'
import { t } from '../../i18n'

interface UpdateBannerProps {
  onReload(): void
  onDismiss(): void
}

export default function UpdateBanner({ onReload, onDismiss }: UpdateBannerProps) {
  useEscapeKey(onDismiss)
  const headingId = useId()

  return (
    // Non-blocking: a bottom sheet without a full-screen scrim, so the live
    // score stays readable until the user acts on it. Nothing is trapped and
    // the page stays usable behind it, so it is a status message, not a dialog.
    <div
      className="fixed inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-overlay flex justify-center pointer-events-none"
      role="status"
      aria-labelledby={headingId}
    >
      <div
        className="relative w-full max-w-lg mx-4 pointer-events-auto bg-surface rounded-2xl border border-border flex flex-col overflow-hidden pb-2
          animate-[slideUp_0.3s_ease-out]"
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1">
          <div className="w-10 h-1 bg-border rounded-full" />
        </div>

        {/* Icon + heading */}
        <div className="flex flex-col items-center gap-2 px-6 pt-4 pb-5">
          <div
            className="w-14 h-14 rounded-xl bg-accent/10 border border-accent/25 flex items-center justify-center text-accent"
            aria-hidden="true"
          >
            <Icon name="refresh" size={24} />
          </div>
          <div className="text-center">
            <p id={headingId} className="text-fg font-bold tracking-tight text-lg leading-tight">
              {t('legacy.update.title')}
            </p>
            <p className="text-fg-dim text-sm mt-0.5">{t('legacy.update.body')}</p>
          </div>
        </div>

        <div className="h-px bg-border-subtle mx-6" />

        {/* What's new hint */}
        <div className="flex items-start gap-4 px-6 py-5">
          <div
            className="shrink-0 w-8 h-8 rounded-lg bg-elevated border border-border-subtle flex items-center justify-center text-accent"
            aria-hidden="true"
          >
            <Icon name="check" size={16} />
          </div>
          <div className="flex flex-col gap-0.5 pt-0.5">
            <span className="text-sm font-semibold text-fg">{t('legacy.update.changesTitle')}</span>
            <span className="text-xs text-fg-dim">{t('legacy.update.changesBody')}</span>
          </div>
        </div>

        <div className="h-px bg-border-subtle mx-6" />

        {/* Actions */}
        <div className="flex flex-col gap-2 px-6 pt-4 pb-2">
          <Button type="button" variant="primary" className="w-full" onClick={onReload}>
            {t('legacy.reloadNow')}
          </Button>
          <Button type="button" variant="ghost" className="w-full" onClick={onDismiss}>
            {t('legacy.later')}
          </Button>
        </div>
      </div>
    </div>
  )
}
