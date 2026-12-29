import { afterEach, describe, expect, it, vi } from 'vitest'
import { getSharedSession } from './api'

const payload = {
  session: { id: 's1', title: 'Friday', date: '2026-12-29', status: 'locked' },
  community: { slug: 'club', name: 'Club' },
  games: [],
  standings: null,
}

/** Stubs fetch with one response and returns the mock so a test can read the request. */
function stubFetch(respond: () => Response) {
  const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(
    () => Promise.resolve(respond()),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function requestHeaders(init: RequestInit | undefined): Record<string, string> {
  return (init?.headers ?? {}) as Record<string, string>
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('getSharedSession', () => {
  it('sends the held ETag and returns the new one with the payload', async () => {
    const fetchMock = stubFetch(
      () =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: '"3"' },
        }),
    )

    const read = await getSharedSession('code-1', '"2"')

    expect(read).toEqual({ session: payload, etag: '"3"' })
    expect(requestHeaders(fetchMock.mock.calls[0][1])['If-None-Match']).toBe('"2"')
  })

  it('sends no conditional header on the first read', async () => {
    const fetchMock = stubFetch(
      () =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: '"1"' },
        }),
    )

    await getSharedSession('code-1')

    expect(requestHeaders(fetchMock.mock.calls[0][1])['If-None-Match']).toBeUndefined()
  })

  it('maps a 304 to null so the caller keeps what it shows', async () => {
    stubFetch(() => new Response(null, { status: 304, headers: { ETag: '"3"' } }))

    expect(await getSharedSession('code-1', '"3"')).toBeNull()
  })
})
