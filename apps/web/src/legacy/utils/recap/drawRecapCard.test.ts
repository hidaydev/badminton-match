import { describe, expect, it, vi } from 'vitest'
import type { PlayerRecap } from '../../queries/endpoints'
import { STORY_HEIGHT, STORY_WIDTH } from '../../config/canvas'
import { PALETTE } from '../../../theme/palette'
import { truncateToWidth } from '../canvasPost'
import { drawRecapCard, type RecapLabels } from './drawRecapCard'

interface DrawnText {
  text: string
  x: number
  y: number
  font: string
  fillStyle: string | CanvasGradient | CanvasPattern
  align: CanvasTextAlign
}

function makeMockCanvas(charWidthFactor = 0.6) {
  const texts: DrawnText[] = []
  const rects: { x: number; y: number; w: number; h: number; fillStyle: unknown }[] = []

  const ctx = {
    font: '500 32px sans-serif',
    fillStyle: '#000000' as string | CanvasGradient | CanvasPattern,
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    measureText: vi.fn((text: string) => {
      const match = /(\d+(?:\.\d+)?)px/.exec(ctx.font)
      const size = match ? Number(match[1]) : 32
      return { width: text.length * size * charWidthFactor } as TextMetrics
    }),
    fillText: vi.fn((text: string, x: number, y: number) => {
      texts.push({
        text,
        x,
        y,
        font: ctx.font,
        fillStyle: ctx.fillStyle,
        align: ctx.textAlign,
      })
    }),
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      rects.push({ x, y, w, h, fillStyle: ctx.fillStyle })
    }),
    createLinearGradient: vi.fn(() => {
      throw new Error('linear gradient should not be used in matte recap card')
    }),
    createRadialGradient: vi.fn(() => {
      throw new Error('radial gradient should not be used in matte recap card')
    }),
  }

  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ctx),
  } as unknown as HTMLCanvasElement

  return { canvas, ctx: ctx as unknown as CanvasRenderingContext2D, texts, rects }
}

const labels: RecapLabels = {
  kicker: 'Your year on the court',
  heading: '2026 recap',
  sessions: 'Sessions',
  games: 'Games',
  winRate: 'Win rate',
  bestPartner: 'Best partner',
  topOpponent: 'Most played against',
  badges: 'Badges earned',
  bestStreak: 'Best streak',
  streakUnit: (count) => (count === 1 ? 'session in a row' : 'sessions in a row'),
  tournaments: 'Tournaments',
  none: 'Not enough games yet',
  record: (wins, losses) => `Wins ${wins} · Losses ${losses}`,
  partnerMeta: (games, rate) => `${games} games together · ${rate === null ? '-' : `${rate}%`} wins`,
  opponentMeta: (games, wins) => `${games} games · you won ${wins}`,
  tournamentMeta: (count) => (count === 1 ? '1 tournament played' : `${count} tournaments played`),
}

const baseRecap: PlayerRecap = {
  year: 2026,
  sessions: 8,
  games: 24,
  wins: 16,
  losses: 8,
  topPartner: { name: 'Bima', games: 10, wins: 7 },
  topOpponent: { name: 'Cici', games: 8, wins: 5 },
  tournaments: 0,
  badges: 5,
  bestStreak: 4,
}

describe('truncateToWidth', () => {
  it('returns fitting text verbatim without falsely appending an ellipsis', () => {
    const { ctx } = makeMockCanvas(1)
    ctx.font = '700 10px sans-serif'
    // Width of 'Rakha' is 5 * 10 = 50, which fits maxWidth=50 even though 'Rakha…' would be 60.
    expect(truncateToWidth(ctx, 'Rakha', 50)).toBe('Rakha')
  })

  it('truncates overflowing text with an ellipsis so it fits within maxWidth', () => {
    const { ctx } = makeMockCanvas(1)
    ctx.font = '700 10px sans-serif'
    // Max width 50 fits 4 chars + '…' (50px).
    expect(truncateToWidth(ctx, 'Alexander', 50)).toBe('Alex…')
  })
})

describe('drawRecapCard', () => {
  it('paints a flat matte ground background with a single footer MAJADU mark and sentence-case eyebrows', () => {
    const { canvas, texts, rects } = makeMockCanvas()
    drawRecapCard(canvas, { recap: baseRecap, name: 'Rakha Pratama', labels })

    expect(canvas.width).toBe(STORY_WIDTH)
    expect(canvas.height).toBe(STORY_HEIGHT)
    expect(rects[0]).toEqual({
      x: 0,
      y: 0,
      w: STORY_WIDTH,
      h: STORY_HEIGHT,
      fillStyle: PALETTE.ground,
    })

    const brandMarks = texts.filter((t) => t.text === 'MAJADU')
    expect(brandMarks).toHaveLength(1)
    expect(brandMarks[0].y).toBeGreaterThan(STORY_HEIGHT - 125)

    // Section labels stay sentence-case rather than ALL-CAPS.
    expect(texts.some((t) => t.text === 'Best partner')).toBe(true)
    expect(texts.some((t) => t.text === 'BEST PARTNER')).toBe(false)
    expect(texts.some((t) => t.text === 'Your year on the court')).toBe(true)
    expect(texts.some((t) => t.text === 'YOUR YEAR ON THE COURT')).toBe(false)
    // Fitting player name is not chopped with an ellipsis.
    expect(texts.some((t) => t.text === 'Rakha Pratama')).toBe(true)
  })

  it('handles 0 games with a dash win rate and empty pairing placeholders', () => {
    const { canvas, texts } = makeMockCanvas()
    drawRecapCard(canvas, {
      recap: {
        ...baseRecap,
        sessions: 2,
        games: 0,
        wins: 0,
        losses: 0,
        topPartner: null,
        topOpponent: null,
      },
      name: 'Vina',
      labels,
    })

    expect(texts.some((t) => t.text === '-')).toBe(true)
    expect(texts.filter((t) => t.text === 'Not enough games yet')).toHaveLength(2)
  })

  it('places the streak unit on its own line below a 2-digit streak and handles singular vs plural', () => {
    const single = makeMockCanvas()
    drawRecapCard(single.canvas, {
      recap: { ...baseRecap, bestStreak: 1 },
      name: 'Vina',
      labels,
    })
    const singleUnit = single.texts.find((t) => t.text === 'session in a row')
    expect(singleUnit?.text).toBe('session in a row')

    const multi = makeMockCanvas()
    drawRecapCard(multi.canvas, {
      recap: { ...baseRecap, bestStreak: 12 },
      name: 'Vina',
      labels,
    })
    const streakNum = multi.texts.find((t) => t.text === '12')
    const streakUnit = multi.texts.find((t) => t.text === 'sessions in a row')
    expect(streakNum?.text).toBe('12')
    expect(streakUnit?.text).toBe('sessions in a row')
    // Unit sits directly under the number on the same x column, below the number baseline.
    expect(streakUnit!.x).toBe(streakNum!.x)
    expect(streakUnit!.y).toBeGreaterThan(streakNum!.y)
    // Unit stays comfortably inside the right margin.
    expect(streakUnit!.x + streakUnit!.text.length * 34 * 0.6).toBeLessThan(STORY_WIDTH - 96)
  })

  it('renders tournaments only when played, with singular and plural copy', () => {
    const none = makeMockCanvas()
    drawRecapCard(none.canvas, { recap: { ...baseRecap, tournaments: 0 }, name: 'Vina', labels })
    expect(none.texts.some((t) => t.text === 'Tournaments')).toBe(false)

    const one = makeMockCanvas()
    drawRecapCard(one.canvas, { recap: { ...baseRecap, tournaments: 1 }, name: 'Vina', labels })
    expect(one.texts.some((t) => t.text === 'Tournaments')).toBe(true)
    expect(one.texts.some((t) => t.text === '1 tournament played')).toBe(true)

    const many = makeMockCanvas()
    drawRecapCard(many.canvas, { recap: { ...baseRecap, tournaments: 3 }, name: 'Vina', labels })
    expect(many.texts.some((t) => t.text === '3 tournaments played')).toBe(true)
  })
})
