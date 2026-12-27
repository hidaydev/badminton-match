// src/components/admin/AdminPageShell.tsx: shared layout for every admin page.
// Auth guard + banner + flash messages + run() helper.
import { useState, useCallback } from 'react'
import { useNavigate } from '../../router'
import { useAdmin } from '../../context/AdminContext'
import { getSaveErrorMessage } from '../../queries/errors'
import { t } from '@/i18n'

interface AdminPageShellProps {
  /** Settings and the rating ledger belong to the community admin alone. */
  adminOnly?: boolean
  children: (ctx: {
    run: (fn: () => Promise<unknown>, okLabel: string, refresh?: () => void) => Promise<void>
    busy: boolean
    error: string | null
    okMsg: string | null
  }) => React.ReactNode
}

// Module-level timer & in-flight lock — safe because only one admin page is mounted at a time.
let flashTimer: ReturnType<typeof setTimeout> | null = null
let runInFlight = false

function clearFlashTimer() {
  if (flashTimer) { clearTimeout(flashTimer); flashTimer = null }
}

export default function AdminPageShell({ adminOnly = false, children }: AdminPageShellProps) {
  const { isAdmin, isAdminRole } = useAdmin()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)

  const flash = useCallback((ok?: string, err?: string) => {
    clearFlashTimer()
    setOkMsg(ok ?? null)
    setError(err ?? null)
    flashTimer = setTimeout(() => { setOkMsg(null); setError(null) }, 4000)
  }, [])

  const run = useCallback(async (fn: () => Promise<unknown>, okLabel: string, refresh?: () => void) => {
    if (runInFlight) return
    runInFlight = true
    setBusy(true)
    setError(null)
    try {
      const result = await fn()
      if (result === false) return
      flash(okLabel)
      refresh?.()
    } catch (e) {
      flash(undefined, getSaveErrorMessage(e))
    } finally {
      runInFlight = false
      setBusy(false)
    }
  }, [flash])

  const allowed = adminOnly ? isAdminRole : isAdmin
  if (!allowed) {
    return (
      <div className="flex flex-col gap-3 py-10">
        <p className="text-fg-dim text-sm">
          {adminOnly ? 'Admin role required.' : 'Admin access required.'}
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex min-h-11 items-center text-accent text-sm text-left focus-ring rounded-lg"
        >
          {t('scoreboard.home')}
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {/* FigCraft 07.2–07.3: Clean inline section header without redundant boxed card */}
      <div className="flex items-center justify-between gap-2 px-1">
        <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl">{t('nav.admin')}</h1>
      </div>

      {error && (
        <p role="alert" className="text-error text-xs bg-error/10 border border-error/30 rounded-xl px-3 py-2 font-medium">
          {error}
        </p>
      )}
      {okMsg && (
        <p role="status" className="text-success text-xs bg-success/10 border border-success/30 rounded-xl px-3 py-2 font-medium">
          {okMsg}
        </p>
      )}

      {children({ run, busy, error, okMsg })}
    </div>
  )
}
