import { describe, expect, it } from 'vitest'
import { compressToEncodedURIComponent } from 'lz-string'
import { decodeSnapshot } from '../shareUrl'

const result = {
  schedule: [],
  playCount: {},
  sitCount: {},
  partnerWith: {},
  facedBy: {},
  unplacedFixMatches: [],
}

const valid = {
  sessionId: 's1',
  session: { title: 'Sunday' },
  players: [],
  schedule: [],
  lastResult: result,
}

function link(payload: unknown): string {
  return `#${compressToEncodedURIComponent(JSON.stringify(payload))}`
}

describe('decodeSnapshot', () => {
  it('reads a well-formed payload', () => {
    expect(decodeSnapshot(link(valid))).toEqual(valid)
  })

  it('refuses payloads whose fields have the wrong shape', () => {
    const bad: Array<Record<string, unknown>> = [
      { sessionId: 42 },
      { session: 'Sunday' },
      { players: {} },
      { schedule: 'none' },
      { lastResult: null },
      { lastResult: { ...result, playCount: [] } },
      { lastResult: { ...result, schedule: undefined } },
    ]
    for (const override of bad) {
      expect(decodeSnapshot(link({ ...valid, ...override }))).toBeNull()
    }
  })

  it('refuses JSON that is not an object', () => {
    expect(decodeSnapshot(link([]))).toBeNull()
    expect(decodeSnapshot(link(42))).toBeNull()
    expect(decodeSnapshot(link(null))).toBeNull()
  })

  it('refuses text that is not a compressed payload', () => {
    expect(decodeSnapshot('#not-a-payload!!')).toBeNull()
    expect(decodeSnapshot('#')).toBeNull()
  })
})
