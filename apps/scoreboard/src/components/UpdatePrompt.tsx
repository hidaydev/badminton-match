import { SCOREBOARD_LABELS } from '../scoreboardLabels'

export interface UpdatePromptProps {
  onUpdate: () => void
  onDismiss: () => void
}

export default function UpdatePrompt({ onUpdate, onDismiss }: UpdatePromptProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2 rounded-xl text-xs text-white/80"
      style={{ maxWidth: 'calc(100vw - 2rem)', background: 'rgba(0,0,0,0.85)', border: '1px solid rgba(255,255,255,0.15)' }}
    >
      <span>{SCOREBOARD_LABELS.updateAvailable}</span>
      <button
        type="button"
        onClick={onUpdate}
        className="hit44 px-3 py-1 rounded-lg font-semibold text-white cursor-pointer"
        style={{ background: 'rgba(255,255,255,0.16)' }}
      >
        {SCOREBOARD_LABELS.updateReload}
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="hit44 px-2 py-1 text-white/80 cursor-pointer"
      >
        {SCOREBOARD_LABELS.updateLater}
      </button>
    </div>
  )
}
