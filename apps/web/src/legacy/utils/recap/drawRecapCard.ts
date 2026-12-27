// src/legacy/utils/recap/drawRecapCard.ts
// The personal year recap as one 9:16 story card. It is drawn on a canvas so the
// saved image and the sheet preview are the same picture. Every visible word
// comes from `labels`, so the caller owns the translations and this file owns
// only the layout.
import type { PlayerRecap, RecapPairing } from '../../queries/endpoints'
import { CANVAS_COLORS as C, STORY_HEIGHT, STORY_WIDTH } from '../../config/canvas'
import { PALETTE } from '../../../theme/palette'
import { context2d, truncateToWidth } from '../canvasPost'
import { recapHasTournaments, winRatePercent } from './recapView'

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
  streakUnit: (count: number) => string
  tournaments: string
  none: string
  record: (wins: number, losses: number) => string
  partnerMeta: (games: number, rate: number | null) => string
  opponentMeta: (games: number, wins: number) => string
  tournamentMeta: (count: number) => string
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
function fitSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  max: number,
  min: number,
  weight: number,
): number {
  for (let size = max; size > min; size -= 4) {
    setFont(ctx, size, weight)
    if (ctx.measureText(text).width <= maxWidth) return size
  }
  return min
}

function paintBackground(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = PALETTE.ground
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT)
}

function paintHairline(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.fillStyle = C.border
  ctx.fillRect(MARGIN, y, CONTENT_W, 1)
}

function paintText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  size: number,
  weight = 500,
  align: CanvasTextAlign = 'left',
): void {
  setFont(ctx, size, weight)
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.fillText(text, x, y)
}

function paintHero(ctx: CanvasRenderingContext2D, labels: RecapLabels, recap: PlayerRecap): void {
  const rate = winRatePercent(recap.wins, recap.games)
  const cells = [
    { value: String(recap.sessions), label: labels.sessions },
    { value: String(recap.games), label: labels.games },
    { value: rate === null ? '-' : `${rate}%`, label: labels.winRate },
  ]
  const cellW = CONTENT_W / cells.length
  // One size for all three numbers, the largest that fits the narrowest cell,
  // so the row reads as one line even when a rate has three digits.
  const size = Math.min(...cells.map((cell) => fitSize(ctx, cell.value, cellW - 24, 144, 96, 700)))
  cells.forEach((cell, index) => {
    const cx = MARGIN + cellW * index + cellW / 2
    paintText(ctx, cell.value, cx, 645, C.textPrimary, size, 700, 'center')
    paintText(ctx, cell.label, cx, 720, C.textDim, 34, 500, 'center')
  })
  paintText(ctx, labels.record(recap.wins, recap.losses), STORY_WIDTH / 2, 810, C.textDim, 38, 500, 'center')
}

function paintPairing(
  ctx: CanvasRenderingContext2D,
  labelText: string,
  pairing: RecapPairing | null,
  meta: string,
  top: number,
  labels: RecapLabels,
): number {
  paintText(ctx, labelText, MARGIN, top, C.textDim, 32, 600)
  if (pairing === null) {
    paintText(ctx, labels.none, MARGIN, top + 80, C.textDim, 52, 500)
    return top + 80
  }
  const nameSize = fitSize(ctx, pairing.name, CONTENT_W, 72, 44, 600)
  setFont(ctx, nameSize, 600)
  paintText(ctx, truncateToWidth(ctx, pairing.name, CONTENT_W), MARGIN, top + 80, C.textPrimary, nameSize, 600)
  paintText(ctx, meta, MARGIN, top + 140, C.textDim, 38, 500)
  return top + 140
}

function paintBadges(ctx: CanvasRenderingContext2D, labels: RecapLabels, recap: PlayerRecap, top: number): void {
  const half = CONTENT_W / 2
  paintText(ctx, labels.badges, MARGIN, top, C.textDim, 32, 600)
  paintText(ctx, String(recap.badges), MARGIN, top + 125, C.textPrimary, 112, 700)

  const streak = String(recap.bestStreak)
  paintText(ctx, labels.bestStreak, MARGIN + half, top, C.textDim, 32, 600)
  paintText(ctx, streak, MARGIN + half, top + 125, C.textPrimary, 112, 700)
  // Place the unit on its own line below the streak count so multi-digit
  // streaks never collide with the unit or overflow the right margin.
  paintText(ctx, labels.streakUnit(recap.bestStreak), MARGIN + half, top + 175, C.textDim, 34, 500)
}

function paintFooter(ctx: CanvasRenderingContext2D): void {
  paintHairline(ctx, STORY_HEIGHT - 125)
  paintText(ctx, BRAND, MARGIN, STORY_HEIGHT - 58, C.accent, 38, 700)
  paintText(ctx, SITE, STORY_WIDTH - MARGIN, STORY_HEIGHT - 58, C.textDim, 34, 500, 'right')
}

/** Draws the recap card onto `canvas`, sized to the 9:16 story format. */
export function drawRecapCard(canvas: HTMLCanvasElement, input: RecapCardInput): void {
  const { recap, name, labels } = input
  canvas.width = STORY_WIDTH
  canvas.height = STORY_HEIGHT
  const ctx = context2d(canvas)
  ctx.textBaseline = 'alphabetic'

  paintBackground(ctx)

  paintText(ctx, labels.heading, MARGIN, 145, C.textDim, 38, 600)
  paintHairline(ctx, 185)

  paintText(ctx, labels.kicker, MARGIN, 285, C.textDim, 34, 500)
  const nameSize = fitSize(ctx, name, CONTENT_W, 124, 56, 700)
  setFont(ctx, nameSize, 700)
  paintText(ctx, truncateToWidth(ctx, name, CONTENT_W), MARGIN, 410, C.textPrimary, nameSize, 700)

  paintHairline(ctx, 490)
  paintHero(ctx, labels, recap)
  paintHairline(ctx, 870)

  const partnerMeta =
    recap.topPartner === null
      ? ''
      : labels.partnerMeta(recap.topPartner.games, winRatePercent(recap.topPartner.wins, recap.topPartner.games))
  const opponentMeta =
    recap.topOpponent === null ? '' : labels.opponentMeta(recap.topOpponent.games, recap.topOpponent.wins)
  paintPairing(ctx, labels.bestPartner, recap.topPartner, partnerMeta, 945, labels)
  paintPairing(ctx, labels.topOpponent, recap.topOpponent, opponentMeta, 1175, labels)

  paintHairline(ctx, 1385)
  paintBadges(ctx, labels, recap, 1450)

  if (recapHasTournaments(recap)) {
    paintText(ctx, labels.tournaments, MARGIN, 1695, C.textDim, 32, 600)
    paintText(ctx, labels.tournamentMeta(recap.tournaments), MARGIN, 1750, C.textPrimary, 42, 600)
  }

  paintFooter(ctx)
}
