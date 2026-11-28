// A session saved before the court hours moved keeps the old origin: a 19:00
// court on a 09:00 start puts the first game at slot 30. This view used to draw
// the leading empty rows anyway, each one saying every player "sits out" while
// no game was on screen at all. The rows before the first game are not part of
// the schedule, so the view starts where play does.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ScheduleView } from './ScheduleComponents'
import { toPlayerId, type Player } from '../../types'
import type { GeneratorResult } from '../../generator'

const players: Player[] = (
  [
    { id: 'p1', name: 'Ani' },
    { id: 'p2', name: 'Budi' },
    { id: 'p3', name: 'Candra' },
    { id: 'p4', name: 'Dewi' },
  ] as const
).map((p) => ({ ...p, gender: 'M', tier: 3, id: toPlayerId(p.id) }))

const playerMap = new Map(players.map((p) => [p.id, p]))

function resultAt(slots: number[]): GeneratorResult {
  return {
    schedule: slots.map((slot) => ({
      slot,
      court: 0,
      teamA: [toPlayerId('p1'), toPlayerId('p2')] as [typeof players[number]['id'], typeof players[number]['id']],
      teamB: [toPlayerId('p3'), toPlayerId('p4')] as [typeof players[number]['id'], typeof players[number]['id']],
    })),
    playCount: {},
    sitCount: {},
    partnerWith: {},
    facedBy: {},
    unplacedFixMatches: [],
  } as unknown as GeneratorResult
}

describe('ScheduleView slot origin', () => {
  it('starts at the first game instead of drawing empty rows above it', () => {
    render(
      <ScheduleView
        result={resultAt([30, 31])}
        playerMap={playerMap}
        slotsPerCourt={[6]}
        courtNames={['Court 1']}
      />,
    )

    // Two games, two rows, numbered from 1.
    expect(screen.getByText('Slot 1')).toBeInTheDocument()
    expect(screen.getByText('Slot 2')).toBeInTheDocument()
    expect(screen.queryByText('Slot 3')).toBeNull()
    expect(screen.queryByText('Slot 31')).toBeNull()
    // Everyone on court: nobody sits out.
    expect(screen.queryByText('sits out:')).toBeNull()
  })

  it('keeps the leading rows when the origin already starts at the first game', () => {
    render(
      <ScheduleView
        result={resultAt([0, 1, 2])}
        playerMap={playerMap}
        slotsPerCourt={[3]}
        courtNames={['Court 1']}
      />,
    )

    expect(screen.getByText('Slot 1')).toBeInTheDocument()
    expect(screen.getByText('Slot 3')).toBeInTheDocument()
    expect(screen.queryByText('sits out:')).toBeNull()
  })
})
