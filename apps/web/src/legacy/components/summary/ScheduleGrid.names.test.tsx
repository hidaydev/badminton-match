// A long player name wraps onto a second line on a 360 to 393px phone instead
// of ending in an ellipsis. These tests pin the wrap on every chip mode and the
// 44px height of the interactive chips.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import ScheduleGrid, { type ScheduleGridData } from './ScheduleGrid'
import type { PlayerChipMode } from './PlayerChipRenderer'
import { toPlayerId, type Player } from '../../types'

const LONG_NAME = 'Christopher Limanto'

const players: Player[] = [
  { id: toPlayerId('p1'), name: LONG_NAME, gender: 'M', tier: 3 },
  { id: toPlayerId('p2'), name: 'Budi', gender: 'M', tier: 3 },
  { id: toPlayerId('p3'), name: 'Candra', gender: 'M', tier: 3 },
  { id: toPlayerId('p4'), name: 'Dewi', gender: 'F', tier: 3 },
]

function makeData(): ScheduleGridData {
  return {
    result: {
      schedule: [{ slot: 0, court: 0, teamA: [toPlayerId('p1'), toPlayerId('p2')], teamB: [toPlayerId('p3'), toPlayerId('p4')] }],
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
  } as ScheduleGridData
}

describe('ScheduleGrid player names', () => {
  it.each<PlayerChipMode>(['idle', 'swap', 'teamSwap', 'skip', 'replace', 'change'])(
    'wraps a long name in %s mode instead of truncating it',
    (mode) => {
      render(<ScheduleGrid data={makeData()} mode={mode} locked={false} saving={false} />)

      const name = screen.getByText(LONG_NAME)
      expect(name.className).toContain('break-words')
      expect(name.className).not.toContain('truncate')
    },
  )

  it('gives an interactive chip a 44px minimum height and keeps the wrap', () => {
    render(<ScheduleGrid data={makeData()} mode="swap" locked={false} saving={false} />)

    const chip = screen.getByText(LONG_NAME).closest('button')
    expect(chip).toHaveClass('min-h-11', 'break-words')
    expect(chip).not.toHaveClass('min-h-9')
  })
})
