import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useStore } from '../store'
import { communityQueryKey } from '../queries/keys'
import {
  activeCommunitySlug,
  createSession,
  ensureSessionShareLink,
  getSession,
  getSessionShareCode,
  publishSession,
  listPlayers,
  registerPlayer,
} from '../queries/endpoints'
import type { CloudSnapshot, PlayerSummary } from '../queries'
import { getSaveErrorMessage } from '../queries/errors'
import { buildPublishableSessionSnapshot } from '../utils/sessionSnapshot'
import { communityHref } from '../../routes.manifest'
import { t } from '../../i18n'
import ResolvePlayersModal from './ResolvePlayersModal'
import { ErrorText } from '../../components/ErrorText'
import { Overlay } from '../../components/Overlay'
import { findUnresolvedPlayers } from '../utils/resolvePlayers'
import Icon from '../../components/Icon'

export default function ShareButton() {
  const session = useStore((s) => s.session)
  const players = useStore((s) => s.players)
  const fixMatches = useStore((s) => s.fixMatches)
  const schedule = useStore((s) => s.schedule)
  const playedGames = useStore((s) => s.playedGames)
  const gameScores = useStore((s) => s.gameScores)
  const cloudSessionId = useStore((s) => s.cloudSessionId)
  const setCloudSessionId = useStore((s) => s.setCloudSessionId)
  const setCloudVersion = useStore((s) => s.setCloudVersion)
  const updatePlayer = useStore((s) => s.updatePlayer)

  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [publishedId, setPublishedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [resolveOpen, setResolveOpen] = useState(false)
  const [knownPlayers, setKnownPlayers] = useState<PlayerSummary[]>([])
  const copyResetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // The copy window must not outlive the pill it belongs to.
  useEffect(() => () => clearTimeout(copyResetTimer.current), [])

  // One cache entry for the live code, shared with the summary panel: rotating
  // or revoking there must not leave this pill handing out the old link.
  const shareKey = communityQueryKey('session-share', cloudSessionId ?? '')
  const { data: shareCode = null } = useQuery({
    queryKey: shareKey,
    queryFn: () => getSessionShareCode(cloudSessionId as string),
    enabled: cloudSessionId !== null && cloudSessionId !== undefined,
  })
  const shareUrl = shareCode === null ? null : `${window.location.origin}/s/${shareCode}`

  // A session published earlier already has a live link; show it again. The
  // cached code is the signal, so this is derived instead of synced in an
  // effect. `publishedId` still covers the flow that just published: the way
  // back must not depend on the share link call succeeding.
  const publishedSessionId =
    publishedId ?? (shareCode !== null ? cloudSessionId ?? null : null)

  async function handleConfirm() {
    setConfirming(false)
    setPublishing(true)
    setError(null)
    try {
      let id = cloudSessionId
      if (!id) {
        const created = await createSession({
          title: session.title,
          date: session.date,
          startTime: session.sessionStart,
          slotMinutes: session.slotMinutes,
          ...(session.scoringPreset ? { scoringPreset: session.scoringPreset } : {}),
        })
        id = created.id
        setCloudSessionId(id)
      }
      const existingSnapshot = await getSession(id)
      const snapshot: CloudSnapshot = buildPublishableSessionSnapshot({
        version: existingSnapshot?.version,
        existingAbsentPlayers: existingSnapshot?.absentPlayers,
        session,
        players,
        fixMatches,
        schedule,
        playedGames,
        gameScores,
      })
      // Don't lock on publish — host needs to input scores after publishing
      snapshot.session = { ...snapshot.session, locked: false }
      const published = await publishSession(id, snapshot)
      setCloudVersion(published.version ?? null)
      // The session is live now, so the way back to it must not depend on the
      // share link succeeding.
      setPublishedId(id)
      const code = await ensureSessionShareLink(id)
      queryClient.setQueryData(communityQueryKey('session-share', id), code)
    } catch (err) {
      setError(getSaveErrorMessage(err))
    } finally {
      setPublishing(false)
    }
  }

  async function handleShareClick() {
    setConfirming(false)
    setError(null)
    setPublishing(true)
    try {
      const known = await listPlayers()
      setKnownPlayers(known)
      const unresolved = findUnresolvedPlayers(players, known)
      if (unresolved.length > 0) {
        setResolveOpen(true)
        setPublishing(false)
        return
      }
      await handleConfirm()
    } catch (err) {
      setError(getSaveErrorMessage(err))
      setPublishing(false)
    }
  }

  async function handleResolve(result: {
    registerNew: { name: string }[]
    registerAlias: { alias: string; canonical: string }[]
    renameMap: Map<string, string>
  }) {
    setResolveOpen(false)
    setPublishing(true)
    setError(null)
    try {
      for (const { name } of result.registerNew) {
        await registerPlayer(name)
      }
      for (const { alias, canonical } of result.registerAlias) {
        await registerPlayer(alias, canonical)
      }
      for (const [playerId, newName] of result.renameMap) {
        updatePlayer(playerId, { name: newName })
      }
      await handleConfirm()
    } catch (err) {
      setError(getSaveErrorMessage(err))
    } finally {
      setPublishing(false)
    }
  }

  async function handleCopy() {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      // A second copy restarts the 2 s window instead of inheriting the first one.
      clearTimeout(copyResetTimer.current)
      copyResetTimer.current = setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Clipboard write failed', err)
      setError('Failed to copy link. Please copy it manually.')
    }
  }

  // Native share sheet (WhatsApp, Messages, …) where the browser offers it.
  async function handleNativeShare() {
    if (!shareUrl) return
    try {
      await navigator.share({ title: session.title || 'MAJADU session', url: shareUrl })
    } catch {
      // Dismissing the sheet is not an error.
    }
  }

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <>
      {error && (
        <ErrorText
          as="div"
          inherit
          className="max-w-sm rounded-xl border border-error/40 bg-error/10 px-3 py-2 text-xs text-error"
        >
          {error}
        </ErrorText>
      )}
      <ResolvePlayersModal
        open={resolveOpen}
        localPlayers={players}
        knownPlayers={knownPlayers}
        onResolve={handleResolve}
        onCancel={() => { setResolveOpen(false); setPublishing(false) }}
      />
      {/* Confirmation modal */}
      {confirming && (
        <Overlay
          onClose={() => setConfirming(false)}
          title={t('legacy.title.publishSession')}
          description={t('legacy.publishSessionHint')}
          footer={
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="min-h-11 rounded-xl border border-border bg-elevated text-sm font-medium text-fg hover:bg-surface transition-colors hit44 focus-ring"
              >
                {t('legacy.cancel')}
              </button>
              <button
                type="button"
                onClick={handleShareClick}
                className="min-h-11 rounded-xl text-sm font-semibold bg-accent hover:brightness-105 text-ground transition-[filter] hit44 focus-ring"
              >
                {t('legacy.publishShare')}
              </button>
            </div>
          }
        >
          <div className="flex flex-col gap-2 text-sm">
            <div className="flex items-center gap-2 text-fg-dim">
              <Icon name="check" size={14} className="text-success shrink-0" />
              <span>{t('legacy.share.playedBullet')}</span>
            </div>
            <div className="flex items-center gap-2 text-fg-dim">
              <Icon name="check" size={14} className="text-success shrink-0" />
              <span>{t('legacy.share.scoresBullet')}</span>
            </div>
            <div className="flex items-center gap-2 text-fg-dim">
              <Icon name="close" size={14} className="text-error shrink-0" />
              <span>{t('legacy.share.regenerateBullet')}</span>
            </div>
          </div>
        </Overlay>
      )}

      {/* Inline share URL (after publish) */}
      {shareUrl ? (
        <div className="flex w-full sm:w-auto items-center gap-1 px-3 rounded-xl bg-elevated border border-border">
          <span className="text-xs font-mono text-fg-dim truncate min-w-0 flex-1 sm:max-w-50">{shareUrl}</span>
          {canNativeShare && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex min-h-11 items-center px-2.5 text-xs font-semibold shrink-0 text-accent hover:underline transition-colors focus-ring rounded-lg"
            >
              {t('legacy.share.shareCta')}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className={`inline-flex min-h-11 items-center px-2.5 text-xs font-semibold shrink-0 transition-colors focus-ring rounded-lg ${copied ? 'text-success' : 'text-accent hover:underline'}`}
          >
            {copied ? t('legacy.share.copied') : t('legacy.share.copy')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={publishing}
          className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-xl text-xs font-semibold bg-accent hover:brightness-105 text-ground transition-[filter] disabled-dim hit44 focus-ring"
        >
          {publishing ? t('common.loading') : error ? t('legacy.share.retry') : (
            <>
              <Icon name="share" size={14} />
              {t('legacy.share')}
            </>
          )}
        </button>
      )}
      {publishedSessionId && (
        <a
          href={communityHref(
            activeCommunitySlug(),
            `/s/${encodeURIComponent(publishedSessionId)}`,
          )}
          className="inline-flex items-center justify-center min-h-11 text-xs font-semibold shrink-0 rounded-xl bg-success hover:brightness-105 px-3.5 text-ground transition-[filter]"
        >
          {t('wizard.generate.play')}
        </a>
      )}
    </>
  )
}
