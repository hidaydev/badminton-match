import { Overlay } from '@majadu/scoreboard-ui'
import { SCOREBOARD_LABELS } from '../scoreboardLabels'

interface InstallModalProps {
  isIos: boolean
  /** True once the precache controls the page; the offline claim waits for it. */
  offlineReady?: boolean
  onInstall(): void
  onClose(): void
}

// The shared sheet owns the scrim, the focus trap, Escape and the safe area;
// this body only carries the install instructions.
export default function InstallModal({ isIos, offlineReady = false, onInstall, onClose }: InstallModalProps) {
  const labels = SCOREBOARD_LABELS.install
  return (
    <Overlay onClose={onClose} title={labels.title}>
      <div className="flex flex-col items-center gap-2 pt-2 pb-5">
        <img src="/logo-192.png" alt={labels.logoAlt} className="w-16 h-16 rounded-lg object-contain" />
        <div className="text-center">
          <p className="text-fg font-bold text-lg leading-tight">{labels.name}</p>
          <p className="text-fg-dim text-sm mt-0.5">
            {isIos ? labels.iosSubtitle : labels.androidSubtitle}
          </p>
        </div>
      </div>

      <div className="h-px bg-border-subtle" />

      {isIos ? (
        <ol className="flex flex-col gap-0 py-2">
          <li className="flex items-start gap-4 py-3">
            <div className="shrink-0 w-8 h-8 rounded-full bg-elevated border border-border-subtle text-fg flex items-center justify-center">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12M8 7l4-4 4 4" /><path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
              </svg>
            </div>
            <div className="flex flex-col gap-0.5 pt-0.5">
              <span className="text-sm font-semibold text-fg">{labels.shareTitle}</span>
              <span className="text-xs text-fg-dim">{labels.shareHint}</span>
            </div>
          </li>
          <li className="flex flex-col gap-2 py-3">
            <div className="flex items-start gap-4">
              <div className="shrink-0 w-8 h-8 rounded-full bg-elevated border border-border-subtle text-fg flex items-center justify-center">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 8v8M8 12h8" />
                </svg>
              </div>
              <div className="flex flex-col gap-0.5 pt-0.5">
                <span className="text-sm font-semibold text-fg">{labels.addTitle}</span>
                <span className="text-xs text-fg-dim">{labels.addHint}</span>
              </div>
            </div>
            <img
              src="/add-to-home-screen.jpeg"
              alt={labels.addButtonAlt}
              className="w-1/2 rounded-lg object-contain border border-border mt-2 mb-1 ml-12"
            />
          </li>
          <li className="flex items-start gap-4 py-3">
            <div className="shrink-0 w-8 h-8 rounded-full bg-elevated border border-border-subtle text-success flex items-center justify-center">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </div>
            <div className="flex flex-col gap-0.5 pt-0.5">
              <span className="text-sm font-semibold text-fg">{labels.confirmTitle}</span>
              <span className="text-xs text-fg-dim">{labels.confirmHint}</span>
            </div>
          </li>
        </ol>
      ) : (
        <div className="flex items-start gap-4 py-5">
          <div className="shrink-0 w-8 h-8 rounded-full bg-elevated border border-border-subtle flex items-center justify-center text-fg-dim">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 21h16"/>
            </svg>
          </div>
          <div className="flex flex-col gap-1 pt-0.5">
            <span className="text-sm font-semibold text-fg">{labels.oneTapTitle}</span>
            <span className="text-xs text-fg-dim">
              {offlineReady
                ? labels.oneTapOffline
                : labels.oneTapOnline}
            </span>
          </div>
        </div>
      )}

      <div className="h-px bg-border-subtle" />

      <div className="flex flex-col gap-2 pt-4 pb-2">
        {!isIos && (
          <button
            type="button"
            onClick={onInstall}
            className="w-full min-h-11 py-3.5 rounded-lg bg-accent text-ground font-bold text-sm active:scale-98 transition-transform focus-ring"
          >
            {labels.installAction}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-11 py-3 rounded-lg text-fg-dim hover:text-fg font-medium text-sm active:scale-98 transition-transform focus-ring"
        >
          {isIos ? labels.gotIt : labels.notNow}
        </button>
      </div>
    </Overlay>
  )
}
