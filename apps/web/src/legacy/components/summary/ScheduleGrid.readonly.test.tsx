// The grid used to be a state channel: 38 props, twelve of them setters and
// callbacks, so it could not be rendered without wiring an editor. These tests
// pin the read-only contract: data, mode, locked and saving are enough.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import ScheduleGrid, { type ScheduleGridData } from './ScheduleGrid'
import type { PlayerChipMode } from './PlayerChipRenderer'
import { toPlayerId, type Player, type PlayerId } from '../../types'

const players: Player[] = (
  [
    { id: 'p1', name: 'Ani', gender: 'F', tier: 3 },
    { id: 'p2', name: 'Budi', gender: 'M', tier: 3 },
    { id: 'p3', name: 'Candra', gender: 'M', tier: 3 },
    { id: 'p4', name: 'Dewi', gender: 'F', tier: 3 },
  ] as const
).map((p) => ({ ...p, id: toPlayerId(p.id) }))

function makeData(overrides: Partial<ScheduleGridData> = {}): ScheduleGridData {
  return {
    result: {
      schedule: [{ slot: 0, court: 0, teamA: ['p1', 'p2'].map(toPlayerId), teamB: ['p3', 'p4'].map(toPlayerId) }],
      playCount: {},
      sitCount: {},
      partnerWith: {},
      facedBy: {},
      unplacedFixMatches: [],
    },
    slotsPerCourt: [1],
    courtNames: ['Court 1'],
    sessionStart: '18:00',
    slotMinutes: 20,
    playerMap: new Map(players.map((p) => [p.id, p])),
    playedGames: [],
    gameScores: {},
    effectiveAbsent: new Set<string>(),
    effectiveSkipped: {},
    highlightedPlayerId: null,
    ...overrides,
  } as ScheduleGridData
}

describe('ScheduleGrid read-only render', () => {
  it('draws the schedule from data alone, with no interaction channel', () => {
    render(<ScheduleGrid data={makeData()} mode="idle" locked saving={false} />)

    expect(screen.getByText('Court 1')).toBeInTheDocument()
    expect(screen.getByText('Ani')).toBeInTheDocument()
    expect(screen.getByText('Dewi')).toBeInTheDocument()
  })

  it('offers no score editor and no played toggle in a locked view', () => {
    render(<ScheduleGrid data={makeData()} mode="idle" locked saving={false} />)

    expect(screen.queryByRole('button', { name: '+ score' })).toBeNull()
    expect(screen.getByRole('button', { name: /Played:/ })).toBeDisabled()
  })

  it('renders a saved score as text when there is nothing to edit with', () => {
    render(
      <ScheduleGrid
        data={makeData({ gameScores: { '0-0': { a: 21, b: 15, sets: [{ a: 21, b: 15 }] } } })}
        mode="idle"
        locked
        saving={false}
      />,
    )

    expect(screen.getByRole('button', { name: /Score:.*21–15/ })).toBeInTheDocument()
    expect(screen.queryByRole('spinbutton')).toBeNull()
  })

  it.each<PlayerChipMode>(['swap', 'teamSwap', 'replace', 'skip', 'change', 'slotSwap'])(
    'renders the %s mode without interaction state or handlers',
    (mode) => {
      render(<ScheduleGrid data={makeData()} mode={mode} locked={false} saving={false} />)

      expect(screen.getByText('Ani')).toBeInTheDocument()
      expect(screen.getByText('Candra')).toBeInTheDocument()
    },
  )

  // In the v4.1 2-Line Compact Grid, every player gets their own dedicated line
  // inside their team column (no single-line `&` cramming), so names stay readable
  // at 393px without clipping as "Ca… & De…".
  it('stacks each pair onto two dedicated lines without horizontal ampersand cramming', () => {
    const { container } = render(
      <ScheduleGrid data={makeData()} mode="idle" locked saving={false} />,
    )

    expect(screen.getByText('Ani')).toBeInTheDocument()
    expect(screen.getByText('Budi')).toBeInTheDocument()
    expect(screen.getByText('Candra')).toBeInTheDocument()
    expect(screen.getByText('Dewi')).toBeInTheDocument()
    const ampersands = Array.from(container.querySelectorAll('span')).filter(
      (el) => el.textContent === '&',
    )
    expect(ampersands).toHaveLength(0)
  })

  // The court label sits cleanly above the center score pill so long court names
  // like `Lap. 15` or custom titles never squeeze the player columns.
  it('keeps a long court name centered and truncated, with the full value in its title', () => {
    render(
      <ScheduleGrid
        data={makeData({ courtNames: ['Court One — East Wing Championship Deck'] })}
        mode="idle"
        locked
        saving={false}
      />,
    )

    const label = screen.getByTitle('Court One — East Wing Championship Deck')
    expect(label).toBeInTheDocument()
    expect(label.className).toContain('truncate')
    expect(label.className).toContain('min-w-0')
    expect(screen.getByText('Ani')).toBeInTheDocument()
  })

  // Multi-set (BO3) games show sets won in the center pill and render the set
  // breakdown directly underneath.
  it('renders BO3 sets-won headline and per-set breakdown', () => {
    render(
      <ScheduleGrid
        data={makeData({
          scoring: { preset: 'classic21', label: 'Classic BO3 21', gamesToWin: 2, pointsToWin: 21, deuceAt: 20, winBy: 2, maxPoints: 30, changeEndsAt: 11 },
          gameScores: {
            '0-0': {
              a: 2,
              b: 1,
              sets: [
                { a: 21, b: 18 },
                { a: 17, b: 21 },
                { a: 21, b: 15 },
              ],
            },
          },
        })}
        mode="idle"
        locked
        saving={false}
      />,
    )

    expect(screen.getByRole('button', { name: /Score:.*2–1/ })).toBeInTheDocument()
    expect(screen.getByText('18')).toBeInTheDocument()
    expect(screen.getByText('15')).toBeInTheDocument()
  })

  // A saved session can carry a stale origin: the court hours were edited to
  // 19:00 before the store learned to move `sessionStart` with them, so the
  // generator placed the first game at slot 30. The grid drew ten hours of empty
  // rows above it, which read as a broken schedule rather than a late start.
  it('starts at the first played slot instead of drawing the rows above it', () => {
    render(
      <ScheduleGrid
        data={makeData({
          sessionStart: '09:00',
          slotsPerCourt: [31],
          result: {
            schedule: [
              { slot: 30, court: 0, teamA: ['p1', 'p2'].map(toPlayerId) as [PlayerId, PlayerId], teamB: ['p3', 'p4'].map(toPlayerId) as [PlayerId, PlayerId] },
            ],
            playCount: {},
            sitCount: {},
            partnerWith: {},
            facedBy: {},
            unplacedFixMatches: [],
          },
        })}
        mode="idle"
        locked
        saving={false}
      />,
    )

    // Slot 30 on a 09:00 origin is 19:00; the row number follows the screen.
    expect(screen.getByText('#1')).toBeInTheDocument()
    expect(screen.queryByText('#2')).toBeNull()
    expect(screen.getByText('19:00')).toBeInTheDocument()
    expect(screen.queryByText('09:00')).toBeNull()
    expect(screen.getByText('Ani')).toBeInTheDocument()
  })
})
