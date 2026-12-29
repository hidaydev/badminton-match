// src/legacy/components/admin/ActionButton.tsx: the small action button used by the
// admin pages.
import type { ReactNode } from 'react'

interface ActionButtonProps {
  onClick: () => void
  children: ReactNode
  tone?: 'neutral' | 'amber' | 'red' | 'green'
  /** Busy or pending: the native disabled state. */
  disabled?: boolean
  /**
   * Set when this row does not allow the action. The button stays focusable and
   * reports aria-disabled, so touch and keyboard users can reach the reason. The
   * value is the id of the visible reason text, which the caller renders in the row.
   */
  unavailableId?: string
}

const tones = {
  neutral: 'border-border-subtle bg-elevated/40 text-fg-dim hover:text-fg hover:border-border',
  amber: 'border-accent/30 bg-accent/10 text-accent hover:bg-accent/20',
  red: 'border-error/30 bg-error/10 text-error hover:bg-elevated',
  green: 'border-success/30 bg-success/10 text-success hover:bg-success/20',
}

// An unavailable button keeps its label at full contrast: a muted text token and a
// dimmer border, with no fill and no hover state. It takes no pointer input, so the
// visible reason in the row is what a touch user reads.
const unavailableTone = 'border-border-subtle bg-transparent text-fg-dim pointer-events-none'

export default function ActionButton({ onClick, children, tone = 'neutral', disabled, unavailableId }: ActionButtonProps) {
  const unavailable = unavailableId !== undefined
  return (
    <button
      type="button"
      onClick={() => {
        if (!unavailable) onClick()
      }}
      disabled={disabled}
      aria-disabled={unavailable || undefined}
      aria-describedby={unavailableId}
      className={`text-xs font-medium px-3 min-h-11 rounded-lg border transition-colors focus-ring disabled-dim-faint disabled:pointer-events-none shrink-0 ${unavailable ? unavailableTone : tones[tone]}`}
    >
      {children}
    </button>
  )
}
