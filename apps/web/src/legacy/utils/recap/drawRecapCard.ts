// src/legacy/utils/recap/drawRecapCard.ts
// The personal year recap as one 9:16 story card. It is drawn on a canvas so the
// saved image and the sheet preview are the same picture. Every visible word
// comes from `labels`, so the caller owns the translations and this file owns
// only the layout.
import type { PlayerRecap, RecapPairing } from '../../queries/endpoints'
import { CANVAS_COLORS as C, STORY_HEIGHT, STORY_WIDTH } from '../../config/canvas'
import { context2d, truncateToWidth } from '../canvasPost'
import { winRatePercent } from './recapView'

const FONT = '"IBM Plex Sans", system-ui, -apple-system, sans-serif'
const MARGIN = 96
const CONTENT_W = STORY_WIDTH - MARGIN * 2
const BRAND = 'MAJADU'
const SITE = 'majadu.id'

export type RecapLabels = {
  kicker: string
  heading: string
  sessions: string
  games: string
  winRate: string
  bestPartner: string
  topOpponent: string
  badges: string
  bestStreak: string
  streakUnit: string
  tournaments: string
  none: string
  record: (wins: number, losses: number) => string
  partnerMeta: (games: number, rate: number | null) => string
  opponentMeta: (games: number, wins: number) => string
  tournamentMeta: (played: number, wins: number) => string
}

export type RecapCardInput = {
  recap: PlayerRecap
  name: string
  labels: RecapLabels
}

function setFont(ctx: CanvasRenderingContext2D, size: number, weight = 500): void {
  ctx.font = `${weight} ${size}px ${FONT}`
}

/** Largest size from `max` down to `min` at which the text fits the width. */
function fitSize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number,
                 max: number, min: number, weight: number): number {
  for (let size = max; size > min; size -= 4) {
    setFont(ctx, size, weight)
    if (ctx.measureText(text).width <= maxWidth) return size
  }
  return min
}

function paintBackground(ctx: CanvasRenderingContext2D): void {
  const base = ctx.createLinearGradient(0, 0, 0, STORY_HEIGHT)
  base.addColorStop(0, C.bgDark)
  base.addColorStop(1, C.black)
  ctx.fillStyle = base
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT)

  // A soft accent glow in the top corner, the one decorative element.
  const glow = ctx.createRadialGradient(STORY_WIDTH * 0.85, 120, 0,
    STORY_WIDTH * 0.85, 120, 760)
  glow.addColorStop(0, C.accent)
  glow.addColorStop(1, 'transparent')
  ctx.save()
  ctx.globalAlpha = 0.28
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, STORY_WIDTH, 900)
  ctx.restore()
}

function paintText(ctx: CanvasRenderingContext2D, text: string, x: number,
                   y: number, color: string, size: number, weight = 500,
                   align: CanvasTextAlign = 'left'): void {
  setFont(ctx, size, weight)
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.fillText(text, x, y)
}

function paintHero(ctx: CanvasRenderingContext2D, labels: RecapLabels,
                   recap: PlayerRecap): void {
  const rate = winRatePercent(recap.wins, recap.games)
  const cells = [
    { value: String(recap.sessions), label: labels.sessions },
    { value: String(recap.games), label: labels.games },
    { value: rate === null ? '-' : `${rate}%`, label: labels.winRate },
  ]
  const cellW = CONTENT_W / cells.length
  // One size for all three numbers, the largest that fits the narrowest cell,
  // so the row reads as one line even when a rate has three digits.
  const size = Math.min(...cells.map((cell) =>
    fitSize(ctx, cell.value, cellW - 24, 150, 96, 700)))
  cells.forEach((cell, index) => {
    const cx = MARGIN + cellW * index + cellW / 2
    paintText(ctx, cell.value, cx, 770, C.textPrimary, size, 700, 'center')
    paintText(ctx, cell.label, cx, 850, C.textDim, 34, 500, 'center')
  })
  paintText(ctx, labels.record(recap.wins, recap.losses), STORY_WIDTH / 2, 940,
    C.textDim, 40, 500, 'center')
}

function paintPairing(ctx: CanvasRenderingContext2D, labelText: string,
                      pairing: RecapPairing | null, meta: string,
                      top: number, labels: RecapLabels): number {
  paintText(ctx, labelText.toUpperCase(), MARGIN, top, C.accent, 32, 700)
  if (pairing === null) {
    paintText(ctx, labels.none, MARGIN, top + 90, C.textDim, 56, 500)
    return top + 90
  }
  const nameSize = fitSize(ctx, pairing.name, CONTENT_W, 76, 44, 600)
  setFont(ctx, nameSize, 600)
  paintText(ctx, truncateToWidth(ctx, pairing.name, CONTENT_W), MARGIN,
    top + 90, C.textPrimary, nameSize, 600)
  paintText(ctx, meta, MARGIN, top + 150, C.textDim, 40, 500)
  return top + 150
}

function paintBadges(ctx: CanvasRenderingContext2D, labels: RecapLabels,
                     recap: PlayerRecap, top: number): void {
  const half = CONTENT_W / 2
  paintText(ctx, labels.badges.toUpperCase(), MARGIN, top, C.accent, 32, 700)
  paintText(ctx, String(recap.badges), MARGIN, top + 130, C.textPrimary, 120, 700)

  const streak = String(recap.bestStreak)
  paintText(ctx, labels.bestStreak.toUpperCase(), MARGIN + half, top, C.accent, 32, 700)
  paintText(ctx, streak, MARGIN + half, top + 130, C.textPrimary, 120, 700)
  // The unit sits after the measured number, so a two-digit streak cannot
  // run into the word.
  setFont(ctx, 120, 700)
  const streakWidth = ctx.measureText(streak).width
  paintText(ctx, labels.streakUnit, MARGIN + half + streakWidth + 24, top + 130,
    C.textDim, 40, 500)
}

function paintFooter(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = C.border
  ctx.fillRect(MARGIN, STORY_HEIGHT - 130, CONTENT_W, 2)
  paintText(ctx, BRAND, MARGIN, STORY_HEIGHT - 60, C.accent, 40, 700)
  paintText(ctx, SITE, STORY_WIDTH - MARGIN, STORY_HEIGHT - 60, C.textDim, 36,
    500, 'right')
}

/** Draws the recap card onto `canvas`, sized to the 9:16 story format. */
export function drawRecapCard(canvas: HTMLCanvasElement, input: RecapCardInput): void {
  const { recap, name, labels } = input
  canvas.width = STORY_WIDTH
  canvas.height = STORY_HEIGHT
  const ctx = context2d(canvas)
  ctx.textBaseline = 'alphabetic'

  paintBackground(ctx)

  paintText(ctx, BRAND, MARGIN, 150, C.accent, 40, 700)
  paintText(ctx, labels.heading, STORY_WIDTH - MARGIN, 150, C.textDim, 40, 500, 'right')

  paintText(ctx, labels.kicker.toUpperCase(), MARGIN, 330, C.textDim, 32, 700)
  const nameSize = fitSize(ctx, name, CONTENT_W, 128, 56, 700)
  setFont(ctx, nameSize, 700)
  paintText(ctx, truncateToWidth(ctx, name, CONTENT_W), MARGIN, 450,
    C.textPrimary, nameSize, 700)

  paintHero(ctx, labels, recap)

  ctx.fillStyle = C.border
  ctx.fillRect(MARGIN, 990, CONTENT_W, 2)

  const partnerMeta = recap.topPartner === null ? '' : labels.partnerMeta(
    recap.topPartner.games,
    winRatePercent(recap.topPartner.wins, recap.topPartner.games))
  const opponentMeta = recap.topOpponent === null ? '' : labels.opponentMeta(
    recap.topOpponent.games, recap.topOpponent.wins)
  paintPairing(ctx, labels.bestPartner, recap.topPartner, partnerMeta, 1030, labels)
  paintPairing(ctx, labels.topOpponent, recap.topOpponent, opponentMeta, 1270, labels)

  paintBadges(ctx, labels, recap, 1500)

  if (recap.tournaments > 0) {
    paintText(ctx, labels.tournaments.toUpperCase(), MARGIN, 1700, C.accent, 32, 700)
    paintText(ctx, labels.tournamentMeta(recap.tournaments, recap.tournamentWins),
      MARGIN, 1760, C.textPrimary, 44, 500)
  }

  paintFooter(ctx)
}
