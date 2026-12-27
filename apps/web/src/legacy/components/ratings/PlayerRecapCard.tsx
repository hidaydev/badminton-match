// The entry point and the sheet for the personal year recap. The API serves the
// recap only to the account that owns this player, so the card needs no owner
// check of its own: no recap means no card.
import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '@/i18n'
import { Button } from '../../../components/Button'
import { Card } from '../../../components/Card'
import { Overlay } from '../../../components/Overlay'
import type { PlayerRecap } from '../../queries/endpoints'
import { useMyRecap } from '../../queries/ratings'
import { drawRecapCard, type RecapLabels } from '../../utils/recap/drawRecapCard'
import { recapHasActivity } from '../../utils/recap/recapView'
import { canvasToBlob } from '../../utils/share'

const RECAP_FONT = '700 128px "IBM Plex Sans"'

type BusyAction = 'download' | 'share'

/** True when this browser can hand a JPEG to the native share sheet. */
function canShareCardFile(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
  if (typeof navigator.canShare !== 'function') return false
  return navigator.canShare({ files: [new File(['card'], 'card.jpg', { type: 'image/jpeg' })] })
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

  return (
    <>
      <Card
        as="button"
        variant="interactive"
        onClick={() => setOpen(true)}
        className="flex items-start gap-3 p-3.5"
      >
        <div className="flex flex-col gap-0.5 min-w-0 text-left">
          <span className="text-sm font-semibold text-fg leading-tight">
            {t('recap.card.title', { year: recap.year })}
          </span>
          <span className="text-2xs text-fg-dim leading-snug">{t('recap.card.hint')}</span>
        </div>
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
    streakUnit: t('recap.canvas.streakUnit'),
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
    try {
      const file = await cardFile()
      if (!file) return
      if (action === 'share') {
        await navigator.share({ files: [file], title: t('recap.card.title', { year: recap.year }) })
      } else {
        downloadFile(file)
      }
    } catch (error) {
      // Cancelling the share sheet is not a failure to report.
      if (!(error instanceof DOMException && error.name === 'AbortError')) throw error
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
            onClick={() => run('download')}
            disabled={!drawn}
            loading={busy === 'download'}
          >
            {t('recap.sheet.download')}
          </Button>
          {canShareFile && (
            <Button
              variant="primary"
              className="flex-1"
              onClick={() => run('share')}
              disabled={!drawn}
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
    </Overlay>
  )
}
