// src/legacy/components/admin/AdminRow.tsx: one row of an admin list. The name block
// and the action group sit side by side while both fit. The name keeps at least
// 7.5rem; when the actions would squeeze it below that, the group wraps onto its
// own line under the name and stays right-aligned.
import type { ReactNode } from 'react'

interface AdminRowProps {
  /** Title and meta lines. Takes the free width and truncates. */
  name: ReactNode
  /** Buttons for this row. Right-aligned; wraps onto its own line when there is no room. */
  actions?: ReactNode
}

export default function AdminRow({ name, actions }: AdminRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 hover:bg-elevated/30 transition-colors">
      <div className="flex min-w-30 flex-1 flex-col">{name}</div>
      <div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1.5">
        {actions}
      </div>
    </div>
  )
}
