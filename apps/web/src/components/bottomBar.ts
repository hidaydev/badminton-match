/**
 * Surface chrome shared by the web bottom bars: the wizard step action and the
 * summary confirm bar. The safe-area term is max(), so the home-indicator inset
 * replaces the 0.75rem padding instead of stacking on top of it.
 */
export const BOTTOM_BAR_CHROME =
  'border-t border-border-subtle bg-ground/95 backdrop-blur-sm px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
