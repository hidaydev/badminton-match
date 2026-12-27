import type { CSSProperties, ReactNode } from 'react'
import { ScoreboardControls } from './ScoreboardControls'
import type { OverlayFooterState, ScoreboardLabels } from './types'

export interface ScoreboardFooterProps {
  labels: ScoreboardLabels
  isFullscreen: boolean
  onReset: () => void
  onSwap: () => void
  onToggleFullscreen: () => void
  /** Standalone mode: export the match as text. */
  onExport?: () => void
  /** Provide for overlay mode. Omit for standalone mode. */
  overlay?: OverlayFooterState
  /** Standalone mode only: navigate back. */
  onBack?: () => void
  /** Accent colour for the overlay save button. */
  accentColor?: string
  /** Portrait split renders the dock inline between top and bottom halves. */
  inline?: boolean
}

const FOOTER_STYLE: CSSProperties = {
  paddingTop: '0.5rem',
  paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
}

export function ScoreboardFooter({
  labels,
  isFullscreen,
  onReset,
  onSwap,
  onToggleFullscreen,
  onExport,
  overlay,
  onBack,
  accentColor = 'var(--color-accent)',
  inline = false,
}: ScoreboardFooterProps) {
  const exportControl: ReactNode = onExport ? (
    <button
      type="button"
      onClick={onExport}
      className="hit44 px-3 min-w-11 h-11 flex items-center justify-center rounded-xl text-white/90 cursor-pointer hover:bg-white/10 active:bg-white/15 transition-colors pointer-events-auto"
      style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}
      aria-label={labels.exportMatch}
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
      </svg>
    </button>
  ) : undefined

  const dockInner = (
    <div
      className={
        inline
          ? `flex items-center justify-center gap-2.5 w-full px-3 py-2 bg-ground border-y border-border${overlay?.pendingClose ? ' flex-wrap' : ''}`
          : `flex items-center justify-center gap-2.5 px-2.5 py-1.5 rounded-2xl bg-ground border border-border pointer-events-auto${overlay?.pendingClose ? ' flex-wrap' : ''}`
      }
    >
      {overlay ? (
        overlay.pendingClose ? (
          <>
            <span className="text-white/80 text-xs pointer-events-auto">{labels.discardPrompt}</span>
            <button
              type="button"
              onClick={overlay.onDiscard}
              className="px-4 min-h-11 inline-flex items-center rounded-xl text-white/80 text-sm cursor-pointer active:bg-white/10 transition-colors pointer-events-auto"
              style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)' }}
            >
              {labels.discard}
            </button>
            <button
              type="button"
              onClick={overlay.onKeepScoring}
              className="px-4 min-h-11 inline-flex items-center rounded-xl text-ground font-bold text-sm cursor-pointer active:opacity-80 transition-opacity pointer-events-auto"
              style={{ background: accentColor }}
            >
              {labels.keepScoring}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={overlay.onClose}
              disabled={overlay.isSaving}
              className="px-3 min-w-11 h-11 flex items-center justify-center rounded-xl text-white/90 cursor-pointer hover:bg-white/10 active:bg-white/15 transition-colors pointer-events-auto disabled-dim-ghost disabled:cursor-not-allowed"
              style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}
              aria-label={labels.close}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
            <ScoreboardControls
              labels={labels}
              isFullscreen={isFullscreen}
              onReset={onReset}
              onSwap={onSwap}
              onToggleFullscreen={onToggleFullscreen}
            />
            <button
              type="button"
              onClick={overlay.onSave}
              disabled={overlay.isSaving}
              className="px-4 h-11 flex items-center rounded-xl text-ground font-bold text-sm cursor-pointer active:opacity-80 transition-opacity pointer-events-auto disabled-dim disabled:cursor-not-allowed"
              style={{ background: accentColor }}
            >
              {overlay.isSaving ? (
                <>
                  <svg className="animate-spin w-3.5 h-3.5 mr-1.5 shrink-0" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  {labels.saving}
                </>
              ) : labels.save}
            </button>
          </>
        )
      ) : (
        <>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="px-3 min-w-11 h-11 flex items-center justify-center rounded-xl text-white/90 cursor-pointer hover:bg-white/10 active:bg-white/15 transition-colors pointer-events-auto"
              style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}
              aria-label={labels.home}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
          )}
          <ScoreboardControls
            labels={labels}
            isFullscreen={isFullscreen}
            onReset={onReset}
            onSwap={onSwap}
            onToggleFullscreen={onToggleFullscreen}
            extra={exportControl}
            buttonClassName="px-3 min-w-11 h-11 flex items-center justify-center"
          />
        </>
      )}
    </div>
  )

  if (inline) {
    return <div className="shrink-0 z-20">{dockInner}</div>
  }

  return (
    <div
      className="fixed bottom-0 left-0 right-0 flex items-center justify-center z-20 pointer-events-none"
      style={FOOTER_STYLE}
    >
      {dockInner}
    </div>
  )
}
