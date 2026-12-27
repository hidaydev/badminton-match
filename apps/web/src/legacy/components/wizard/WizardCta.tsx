import type { ReactNode } from 'react'
import { BOTTOM_BAR_CHROME } from '../../../components/bottomBar'

/**
 * The one primary action of a wizard step. It stays at the bottom of the
 * viewport while the step scrolls, so the next move is always one thumb tap
 * away. The bar is in normal flow at the end of the step, so it never covers
 * the last row of content; the safe-area inset keeps it clear of the home
 * indicator. Its containing block must end at the document bottom, so the
 * layout above it must not add bottom padding, or the bar stops short.
 */
export function WizardCta({ children }: { children: ReactNode }) {
  return (
    <div className={`sticky bottom-0 z-20 -mx-4 ${BOTTOM_BAR_CHROME}`}>
      {children}
    </div>
  )
}
