import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { t } from '@/i18n'
import {
  deleteSessionShareLink,
  ensureSessionShareLink,
  getSessionShareCode,
  rotateSessionShareLink,
} from '../../queries/endpoints'
import { communityQueryKey } from '../../queries/keys'
import { Button } from '@/components/Button'
import { Overlay } from '@/components/Overlay'
import { ErrorText } from '@/components/ErrorText'

/**
 * Host/admin control for the public link of one session. The panel is the shared
 * bottom sheet, so its trigger keeps the toolbar slot it always had; every action
 * is a real button, and a revoked link disappears as soon as the mutation settles.
 */
export default function ShareLinkPanel({ sessionId }: { sessionId: string }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [confirmRevoke, setConfirmRevoke] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const revokeRef = useRef<HTMLButtonElement>(null)
  const returnToRevoke = useRef(false)

  // The Revoke button is replaced by the confirm pair; keep focus on it, and
  // hand focus back when Cancel unmounts the pressed button instead of letting
  // it fall to <body> outside the trap.
  useEffect(() => {
    if (confirmRevoke) {
      confirmRef.current?.focus()
      return
    }
    if (returnToRevoke.current) {
      returnToRevoke.current = false
      revokeRef.current?.focus()
    }
  }, [confirmRevoke])

  function cancelRevoke() {
    returnToRevoke.current = true
    setConfirmRevoke(false)
  }

  const shareKey = communityQueryKey('session-share', sessionId)
  const { data: code = null, isLoading } = useQuery({
    queryKey: shareKey,
    queryFn: () => getSessionShareCode(sessionId),
  })

  const create = useMutation({
    mutationFn: () => ensureSessionShareLink(sessionId),
    onSuccess: (next) => {
      setError(null)
      queryClient.setQueryData(shareKey, next)
      // The click that created the link is the gesture the clipboard needs, so
      // copying here is a best effort: a blocked write leaves the Copy button.
      void navigator.clipboard
        .writeText(shareUrl(next))
        .then(() => setCopied(true))
        .catch(() => {})
    },
    onError: () => setError(t('session.share.error')),
  })

  const rotate = useMutation({
    mutationFn: () => rotateSessionShareLink(sessionId),
    onSuccess: (next) => {
      setError(null)
      setCopied(false)
      queryClient.setQueryData(shareKey, next)
    },
    onError: () => setError(t('session.share.error')),
  })

  const revoke = useMutation({
    mutationFn: () => deleteSessionShareLink(sessionId),
    onSuccess: async () => {
      setConfirmRevoke(false)
      setCopied(false)
      setError(null)
      queryClient.setQueryData(shareKey, null)
      await queryClient.invalidateQueries({ queryKey: shareKey })
    },
    onError: () => {
      setConfirmRevoke(false)
      setError(t('session.share.error'))
    },
  })

  const shareUrl = (value: string) => `${window.location.origin}/s/${value}`
  const url = code === null ? null : shareUrl(code)
  const busy = create.isPending || rotate.isPending || revoke.isPending

  function close() {
    setOpen(false)
    setConfirmRevoke(false)
  }

  async function handleCopy() {
    if (url === null) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setError(null)
    } catch {
      setError(t('session.share.error'))
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="text-xs font-medium px-3 py-1.5 rounded-xl bg-elevated border border-border text-fg hover:border-accent/60 transition-colors hit44 focus-ring"
      >
        {t('session.share')}
      </button>
      {open && (
        <Overlay onClose={close} title={t('session.share')}>
          <div className="flex flex-col gap-3">
            <p className="text-xs text-fg-dim leading-relaxed">{t('share.publicSubtitle')}</p>
            {isLoading ? (
              <span className="text-xs text-fg-dim">{t('common.loading')}</span>
            ) : url === null ? (
              <div className="flex flex-col gap-2.5">
                <span className="text-xs text-fg-dim">{t('session.share.none')}</span>
                <Button
                  onClick={() => create.mutate()}
                  disabled={busy}
                  className="w-full"
                >
                  {create.isPending ? t('session.share.working') : t('session.share.create')}
                </Button>
              </div>
            ) : (
              <>
                {/* FigCraft 05.7: Inline copy URL box */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-ground px-3 py-2">
                  <code className="min-w-0 flex-1 truncate font-mono text-xs text-fg">{url}</code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className={`hit44 shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                      copied ? 'bg-success/15 text-success' : 'text-accent hover:bg-elevated'
                    }`}
                  >
                    {copied ? t('session.share.copied') : t('session.share.copy')}
                  </button>
                </div>

                <div className="flex flex-col gap-2">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(url)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-elevated px-3 text-xs font-semibold text-fg hover:bg-surface transition-colors focus-ring"
                  >
                    {t('share.whatsapp')}
                  </a>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-border-subtle bg-surface px-3 text-xs font-medium text-fg-dim hover:text-fg transition-colors focus-ring"
                    >
                      {t('session.share.open')}
                    </a>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={() => rotate.mutate()}
                      disabled={busy}
                    >
                      {rotate.isPending ? t('session.share.working') : t('session.share.rotate')}
                    </Button>
                    {!confirmRevoke ? (
                      <button
                        ref={revokeRef}
                        type="button"
                        onClick={() => { setConfirmRevoke(true); setError(null) }}
                        disabled={busy}
                        className="min-h-11 flex-1 rounded-xl border border-error/30 bg-error/10 px-3 text-xs font-semibold text-error hover:bg-error/15 disabled-dim transition-colors hit44 focus-ring"
                      >
                        {t('session.share.revoke')}
                      </button>
                    ) : (
                      <div className="flex w-full items-center gap-2 pt-1">
                      <span className="flex-1 text-xs text-error">{t('session.share.revokeConfirm')}</span>
                      <button
                        ref={confirmRef}
                        type="button"
                        onClick={() => revoke.mutate()}
                        disabled={busy}
                        className="min-h-11 rounded-xl bg-error px-3 text-xs font-semibold text-fg disabled-dim transition-colors hit44 focus-ring"
                      >
                        {revoke.isPending ? t('session.share.working') : t('session.share.revokeYes')}
                      </button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={cancelRevoke}
                        disabled={busy}
                      >
                        {t('session.share.cancel')}
                      </Button>
                    </div>
                  )}
                  </div>
                </div>
              </>
            )}
            {error && (
              <ErrorText as="span" inherit className="text-xs text-error">{error}</ErrorText>
            )}
            <span role="status" className="sr-only">{copied ? t('session.share.copied') : ''}</span>
          </div>
        </Overlay>
      )}
    </div>
  )
}