// The entry point and the sheet for the personal year recap. The API serves the
// recap only to the account that owns this player, so the card needs no owner
// check of its own: no recap means no card.
import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '@/i18n'
import { Button } from '../../../components/Button'
import { Card } from '../../../components/Card'
import { ErrorText } from '../../../components/ErrorText'
import Icon from '../../../components/Icon'
import { Overlay } from '../../../components/Overlay'
import type { PlayerRecap } from '../../queries/endpoints'
import { useMyRecap } from '../../queries/ratings'
import { drawRecapCard, type RecapLabels } from '../../utils/recap/drawRecapCard'
import { recapHasActivity, winRatePercent } from '../../utils/recap/recapView'
import { canvasToBlob } from '../../utils/share'

const RECAP_FONT = '700 128px "IBM Plex Sans"'

type BusyAction = 'download' | 'share'

/** True when this browser can hand a JPEG to the native share sheet. */
function canShareCardFile(): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
    if (typeof navigator.canShare !== 'function') return false
    return navigator.canShare({ files: [new File(['card'], 'card.jpg', { type: 'image/jpeg' })] })
  } catch {
    return false
  }
}

/** Saves the file through a temporary link, the same way the poster download does. */
function downloadFile(file: File): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 300)
}

type Props = {
  playerId: string
  name: string
}

export default function PlayerRecapCard({ playerId, name }: Props) {
  const { data: recap } = useMyRecap(playerId)
  const [open, setOpen] = useState(false)
  if (!recapHasActivity(recap)) return null

  const rate = winRatePercent(recap.wins, recap.games)
  const sessionsLabel =
    recap.sessions === 1
      ? t('recap.card.sessionOne', { count: recap.sessions })
      : t('recap.card.sessions', { count: recap.sessions })
  const gamesLabel =
    recap.games === 1
      ? t('recap.card.gameOne', { count: recap.games })
      : t('recap.card.games', { count: recap.games })

  return (
    <>
      <Card
        as="button"
        variant="interactive"
        radius="xl"
        padding="none"
        onClick={() => setOpen(true)}
        className="flex items-center justify-between gap-3 px-4 py-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Icon name="ratings" size={18} className="text-accent shrink-0" />
          <div className="flex flex-col gap-0.5 min-w-0 text-left">
            <span className="text-sm font-semibold text-fg leading-snug">
              {t('recap.card.title', { year: recap.year })}
            </span>
            <span className="text-xs font-mono tabular-nums text-fg-dim leading-tight">
              {sessionsLabel} · {gamesLabel}
              {rate !== null ? ` · ${rate}%` : ''}
            </span>
          </div>
        </div>
        <Icon name="chevron-right" size={16} className="text-fg-dim shrink-0" />
      </Card>
      {open && <RecapSheet recap={recap} name={name} onClose={() => setOpen(false)} />}
    </>
  )
}

function buildLabels(recap: PlayerRecap): RecapLabels {
  return {
    kicker: t('recap.canvas.kicker'),
    heading: t('recap.canvas.heading', { year: recap.year }),
    sessions: t('recap.canvas.sessions'),
    games: t('recap.canvas.games'),
    winRate: t('recap.canvas.winRate'),
    bestPartner: t('recap.canvas.bestPartner'),
    topOpponent: t('recap.canvas.topOpponent'),
    badges: t('recap.canvas.badges'),
    bestStreak: t('recap.canvas.bestStreak'),
    streakUnit: (count) =>
      count === 1 ? t('recap.canvas.streakUnitOne') : t('recap.canvas.streakUnit'),
    tournaments: t('recap.canvas.tournaments'),
    none: t('recap.canvas.none'),
    record: (wins, losses) => t('recap.canvas.record', { wins, losses }),
    partnerMeta: (games, rate) =>
      t('recap.canvas.partnerMeta', { games, rate: rate === null ? '-' : `${rate}%` }),
    opponentMeta: (games, wins) => t('recap.canvas.opponentMeta', { games, wins }),
    tournamentMeta: (count) =>
      count === 1
        ? t('recap.canvas.tournamentMetaOne')
        : t('recap.canvas.tournamentMeta', { count }),
  }
}

function RecapSheet({ recap, name, onClose }: { recap: PlayerRecap; name: string; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [drawn, setDrawn] = useState(false)
  const [busy, setBusy] = useState<BusyAction | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [canShareFile] = useState(canShareCardFile)
  const labels = useMemo(() => buildLabels(recap), [recap])

  useEffect(() => {
    let cancelled = false
    // Wait for the app font, as the poster does, so the card never falls back
    // to a different face in the saved image.
    const fontReady = document.fonts?.load
      ? document.fonts.load(RECAP_FONT).then(() => undefined, () => undefined)
      : Promise.resolve()
    void fontReady.then(() => {
      if (cancelled || !canvasRef.current) return
      drawRecapCard(canvasRef.current, { recap, name, labels })
      setDrawn(true)
    })
    return () => {
      cancelled = true
    }
  }, [recap, name, labels])

  async function cardFile(): Promise<File | null> {
    const canvas = canvasRef.current
    if (!canvas) return null
    const blob = await canvasToBlob(canvas)
    return blob ? new File([blob], `majadu-recap-${recap.year}.jpg`, { type: 'image/jpeg' }) : null
  }

  async function run(action: BusyAction) {
    setBusy(action)
    setActionError(null)
    try {
      const file = await cardFile()
      if (!file) {
        setActionError(t('recap.sheet.error'))
        return
      }
      if (action === 'share') {
        try {
          await navigator.share({ files: [file], title: t('recap.card.title', { year: recap.year }) })
        } catch (error) {
          // Cancelling the share sheet is not a failure to report.
          if (error instanceof DOMException && error.name === 'AbortError') return
          // Fall back to saving the file if native share rejects.
          downloadFile(file)
        }
      } else {
        downloadFile(file)
      }
    } catch {
      setActionError(t('recap.sheet.error'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Overlay
      onClose={onClose}
      title={t('recap.sheet.title', { year: recap.year })}
      description={t('recap.sheet.description')}
      dismissible={busy === null}
      footer={
        <div className="flex w-full gap-2">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => void run('download')}
            disabled={!drawn || busy !== null}
            loading={busy === 'download'}
          >
            {t('recap.sheet.download')}
          </Button>
          {canShareFile && (
            <Button
              variant="primary"
              className="flex-1"
              onClick={() => void run('share')}
              disabled={!drawn || busy !== null}
              loading={busy === 'share'}
            >
              {t('recap.sheet.share')}
            </Button>
          )}
        </div>
      }
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={t('recap.sheet.preview', { year: recap.year, name })}
        className="w-full h-auto rounded-xl border border-border-subtle"
        style={{ aspectRatio: '9 / 16' }}
      />
      {actionError && <ErrorText className="mt-2 text-xs">{actionError}</ErrorText>}
    </Overlay>
  )
}
