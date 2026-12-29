import type { ReactNode } from 'react'

/** The page title recipe, without wrapping. Screens with their own heading use it too. */
export const PAGE_TITLE = 'text-lg font-bold tracking-tight text-fg sm:text-xl'

/** The title block every V2 page opens with. */
export function PageHeader({ title, subtitle }: { title: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className={`break-words ${PAGE_TITLE}`}>{title}</h1>
      {subtitle !== undefined && <p className="text-sm text-fg-dim">{subtitle}</p>}
    </div>
  )
}
