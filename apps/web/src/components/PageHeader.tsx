import type { ReactNode } from 'react'

/** The title block every V2 page opens with. */
export function PageHeader({ title, subtitle }: { title: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="break-words text-lg font-bold tracking-tight text-fg sm:text-xl">{title}</h1>
      {subtitle !== undefined && <p className="text-sm text-fg-dim">{subtitle}</p>}
    </div>
  )
}
