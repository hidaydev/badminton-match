import { useCallback, useEffect, useState } from 'react'
import { listAuthSessions, revokeOtherAuthSessions } from '../../auth/api'
import type { AuthSession } from '../../auth/api'
import { Button } from '../../components/Button'
import { LoadingState } from '../../components/LoadingState'
import { Overlay } from '../../components/Overlay'
import { ErrorText } from '../../components/ErrorText'
import { t } from '../../i18n'

type Props = {
  onClose: () => void
}

/** Postgres text timestamps use a space and short offset (+07); normalize to strict ISO-8601. */
function formatWhen(value: string): string {
  const iso = (value.includes('T') ? value : value.replace(' ', 'T')).replace(/([+-]\d{2})$/, '$1:00')
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/**
 * The devices signed in to this account. Revoking only affects the others, so
 * the control cannot lock the person clicking it out of their own screen.
 */
export default function AccountSessions({ onClose }: Props) {
  const [sessions, setSessions] = useState<AuthSession[] | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)

  const load = useCallback(async () => {
    try {
      const items = await listAuthSessions()
      setFailure(null)
      setSessions(items)
    } catch {
      setFailure(t('sessions.failed'))
    }
  }, [])

  // Mounted only while open, so the list loads once per opening and a reopened
  // dialog never shows a half-finished confirmation.
  useEffect(() => {
    let active = true
    listAuthSessions()
      .then((items) => {
        if (!active) return
        setFailure(null)
        setSessions(items)
      })
      .catch(() => {
        if (active) setFailure(t('sessions.failed'))
      })
    return () => {
      active = false
    }
  }, [])

  const revoke = async () => {
    setBusy(true)
    setFailure(null)
    try {
      await revokeOtherAuthSessions()
      setConfirm(false)
      await load()
    } catch {
      setFailure(t('sessions.revokeFailed'))
    } finally {
      setBusy(false)
    }
  }

  const hasOthers = sessions?.some((session) => !session.current) === true

  return (
    <Overlay
      onClose={onClose}
      title={t('sessions.authTitle')}
      description={t('sessions.hint')}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          {hasOthers && (
            confirm ? (
              <>
                <span className="text-sm text-fg">{t('sessions.confirm')}</span>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={busy}
                  onClick={() => { void revoke() }}
                >
                  {t('sessions.confirmAction')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => setConfirm(false)}
                >
                  {t('sessions.cancel')}
                </Button>
              </>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => setConfirm(true)}
              >
                {t('sessions.signOutOthers')}
              </Button>
            )
          )}
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={onClose}
          >
            {t('sessions.close')}
          </Button>
        </div>
      }
    >
      {sessions === null && failure === null && (
        <LoadingState label={t('common.loading')} rows={2} />
      )}
      {failure !== null && (
        <div className="flex items-center gap-3">
          <ErrorText>{failure}</ErrorText>
          <Button variant="ghost" size="sm" onClick={() => { void load() }}>
            {t('legacy.retry')}
          </Button>
        </div>
      )}
      {sessions !== null && (
        <ul className="space-y-2">
          {sessions.map((session) => (
            <li
              key={session.id}
              className="rounded-xl border border-border-subtle bg-elevated px-3 py-2"
            >
              <p className="text-sm text-fg">
                {t('sessions.lastSeen')}{' '}
                <span className="font-mono tabular-nums">{formatWhen(session.lastSeenAt)}</span>
                {session.current && (
                  <span className="ml-2 rounded-lg border border-border-subtle px-2 py-0.5 text-2xs font-medium text-fg-dim">
                    {t('sessions.current')}
                  </span>
                )}
              </p>
              <p className="text-xs text-fg-dim">
                {t('sessions.created')}{' '}
                <span className="font-mono tabular-nums">{formatWhen(session.createdAt)}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </Overlay>
  )
}