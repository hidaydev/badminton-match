import type { ComponentProps, ReactNode } from 'react'
import { CARD_RECIPE } from './Card'
import Icon from './Icon'

type CollapsiblePanelProps = Omit<ComponentProps<'details'>, 'title'> & {
  title: ReactNode
  /** One line under the summary, before the body. */
  hint?: ReactNode
}

/**
 * The disclosure panel used by every settings and admin screen. The container
 * recipe comes from Card, the summary is a full-bleed 44px flex row with a
 * rotating chevron so collapsed disclosures stay compact and vertically centered.
 */
export function CollapsiblePanel({ title, hint, className, children, ...rest }: CollapsiblePanelProps) {
  // The details does not clip its content: overflow-hidden would cut the summary's
  // focus ring. The summary carries the rounded corners instead, so its hover fill
  // stays inside them, and drops the bottom ones while the body is open.
  const classes = [CARD_RECIPE, 'rounded-xl', 'group', className]
    .filter((part) => part !== undefined && part !== '')
    .join(' ')
  return (
    <details className={classes} {...rest}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-fg select-none transition-colors hover:bg-elevated/60 active:bg-elevated focus-ring group-open:rounded-b-none [&::-webkit-details-marker]:hidden">
        {title}
        <Icon
          name="chevron-right"
          size={16}
          className="shrink-0 text-fg-dim transition-transform duration-150 group-open:rotate-90"
        />
      </summary>
      <div className="border-t border-border-subtle px-4 pb-4 pt-3">
        {hint !== undefined && <p className="mb-2 text-xs text-fg-dim">{hint}</p>}
        {children}
      </div>
    </details>
  )
}
