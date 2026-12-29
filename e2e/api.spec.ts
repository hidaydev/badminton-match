import { readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { expect, request, test } from 'playwright/test'
import type { APIRequestContext } from 'playwright/test'

/**
 * The anonymous edge of the API, driven over its own socket.
 *
 * QAE-02 to QAE-06 were found by hand against a local build. These checks turn
 * the ones that hold today into a permanent regression, and every one of them
 * talks to the API the e2e harness started (`./task e2e`), never to a mock.
 * The browser projects ignore this file; the `api` project runs it once.
 */
const apiURL = process.env.E2E_API_URL ?? 'http://127.0.0.1:18093'
const flagURL = process.env.E2E_FLAG_API_URL ?? 'http://127.0.0.1:18094'
const apiLog = process.env.E2E_API_LOG ?? '/tmp/e2e-api.log'

/**
 * Every complete line the API has written to stdout. The last fragment is
 * dropped: the process writes through a block buffer, so a line can reach the
 * file half finished and the rest arrives with the next flush.
 */
function apiLogLines(): string[] {
  const lines = readFileSync(apiLog, 'utf8').split('\n')
  lines.pop()
  return lines.filter((line) => line.length > 0)
}

/**
 * Waits for a line the caller expects, flushing the process's 4 KiB stdout
 * buffer with health checks while it waits. A run that reads the file once
 * would pass on a quiet machine and fail on a busy one.
 */
async function waitForApiLog(
  api: APIRequestContext,
  found: (lines: string[]) => boolean,
  timeoutMs = 20_000,
): Promise<string[]> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const lines = apiLogLines()
    if (found(lines)) return lines
    await api.get('/healthz')
  }
  throw new Error(
    `the API log at ${apiLog} did not show the expected line within ${timeoutMs} ms`,
  )
}

/** A JSON log line that answers 413 for the auth-start route. */
function isAuthStart413(line: string): boolean {
  return (
    line.includes('"status":"413"') && line.includes('"route":"/auth/start"')
  )
}

/**
 * The limit this deployment really has, read from the seed the harness applies
 * instead of repeated here. A test with its own copy of 1 MiB would pass a rule
 * the deployment no longer has (the same reasoning as BE-16).
 */
function seededBodyLimit(): number {
  const seed = readFileSync(
    join(__dirname, '..', 'db', 'seeds', 'platform_config.sql'),
    'utf8',
  )
  const value = seed.match(
    /'security\.max_body_bytes'\s*,\s*'int'\s*,\s*'(\d+)'/,
  )
  if (!value) {
    throw new Error(
      'security.max_body_bytes is missing from db/seeds/platform_config.sql',
    )
  }
  return Number(value[1])
}

/** A valid JSON body of exactly `size` bytes; the handler ignores unknown keys. */
function paddedBody(size: number): string {
  const head = '{"name":"Audit Probe","pad":"'
  const tail = '"}'
  const pad = size - head.length - tail.length
  if (pad < 0) throw new Error(`${size} bytes cannot hold the probe body`)
  return head + 'x'.repeat(pad) + tail
}

test('QAE-02: a 2 MB body is answered with 413, not a closed socket', async () => {
  const api = await request.newContext({ baseURL: apiURL })
  const response = await api.post('/c/qae-probe/join-requests', {
    data: paddedBody(2 * 1024 * 1024),
    headers: { 'Content-Type': 'application/json' },
  })

  expect(response.status()).toBe(413)
  expect(response.headers()['content-type']).toContain(
    'application/problem+json',
  )
  const problem = await response.json()
  expect(problem.code).toBe('BODY_TOO_LARGE')
  expect(problem.status).toBe(413)
  expect(problem.detail.length).toBeGreaterThan(0)
  await api.dispose()
})

test('QAE-02: the 413 carries the same envelope as every other rejection', async () => {
  const api = await request.newContext({ baseURL: apiURL })
  const tooLarge = await api.post('/c/qae-probe/join-requests', {
    data: paddedBody(seededBodyLimit() + 1),
    headers: { 'Content-Type': 'application/json' },
  })
  const notFound = await api.get('/qae-probe-no-such-route')

  expect(tooLarge.status()).toBe(413)
  expect(notFound.status()).toBe(404)
  const problemKeys = Object.keys(await tooLarge.json()).sort()
  const notFoundKeys = Object.keys(await notFound.json()).sort()
  expect(problemKeys).toEqual(notFoundKeys)
  await api.dispose()
})

test('QAE-02: the boundary is the configured limit, one byte either side', async () => {
  const api = await request.newContext({ baseURL: apiURL })
  const limit = seededBodyLimit()

  // At the limit the body reaches the handler, and the anti-enumeration
  // acknowledgement is the proof it did.
  const atLimit = await api.post('/c/qae-probe/join-requests', {
    data: paddedBody(limit),
    headers: { 'Content-Type': 'application/json' },
  })
  expect(atLimit.status()).toBe(202)

  const overLimit = await api.post('/c/qae-probe/join-requests', {
    data: paddedBody(limit + 1),
    headers: { 'Content-Type': 'application/json' },
  })
  expect(overLimit.status()).toBe(413)
  expect((await overLimit.json()).code).toBe('BODY_TOO_LARGE')
  await api.dispose()
})

/** The response headers the API sends on every answer, without HSTS (plain http). */
const securityHeaderNames = [
  'content-security-policy',
  'permissions-policy',
  'referrer-policy',
  'x-content-type-options',
  'x-frame-options',
]

/**
 * The status line and headers of one POST that claims `contentLength` bytes and
 * sends none of them. A client that sent the body could see a reset while the
 * answer is still unread; the head alone gets the answer deterministically.
 */
function rejectedHead(url: string, path: string, contentLength: number): Promise<string> {
  const target = new URL(url)
  return new Promise((resolve, reject) => {
    const socket = connect({ host: target.hostname, port: Number(target.port || 80) })
    let raw = ''
    socket.setTimeout(10_000, () => socket.destroy(new Error('no answer from the API')))
    socket.on('connect', () => {
      socket.write(
        `POST ${path} HTTP/1.1\r\nHost: ${target.host}\r\n` +
          'Content-Type: application/json\r\n' +
          `Content-Length: ${contentLength}\r\n\r\n`,
      )
    })
    socket.on('data', (chunk: Buffer) => {
      raw += chunk.toString('latin1')
    })
    socket.on('error', reject)
    socket.on('close', () => resolve(raw))
  })
}

test('QAE-02: a body past the transport ceiling is qummy\'s 413 with the security headers', async () => {
  const api = await request.newContext({ baseURL: apiURL })

  // qummy refuses a Content-Length past its own `maxBodyLen` (16 MiB, the
  // registry ceiling) before any handler runs. The answer has no problem
  // document; it carries the same security headers as a normal answer (qummy's
  // rejectHeaders, set in newApiServer), and qummy closes the socket after it.
  const normal = await api.get('/healthz')
  const raw = await rejectedHead(apiURL, '/c/qae-probe/join-requests', 20 * 1024 * 1024)
  const separator = raw.indexOf('\r\n\r\n')
  expect(separator).toBeGreaterThan(0)
  const [statusLine, ...lines] = raw.slice(0, separator).split('\r\n')
  expect(statusLine).toMatch(/^HTTP\/1\.1 413 /)
  const headers = new Map(
    lines.map((line) => {
      const colon = line.indexOf(':')
      return [line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()] as const
    }),
  )
  expect(headers.get('connection')).toBe('close')
  expect(headers.get('content-length')).toBe('0')
  expect(raw.length).toBe(separator + 4)
  for (const name of securityHeaderNames) {
    expect(normal.headers()[name]).toBeDefined()
    expect(headers.get(name)).toBe(normal.headers()[name])
  }

  const health = await api.get('/healthz')
  expect(health.status()).toBe(200)
  expect((await health.json()).status).toBe('ok')
  await api.dispose()
})

test('QAE-03: MAJADU_TEST_ROUTES cannot degrade a release build', async () => {
  // The harness starts this instance from the same binary with the flag set.
  // A release build compiles the flag out, so every answer below belongs to the
  // real application. The stub would answer `{"status":"stub"}` on /healthz,
  // 404 on /readyz and 404 on every data route while /healthz stayed 200, which
  // is the process an orchestrator would keep in service.
  const flag = await request.newContext({ baseURL: flagURL })

  const health = await flag.get('/healthz')
  expect(health.status()).toBe(200)
  expect((await health.json()).status).toBe('ok')

  expect((await flag.get('/readyz')).status()).toBe(200)

  const data = await flag.get('/c/qae-probe/sessions')
  expect(data.status()).toBe(401)
  await flag.dispose()
})

test('QAE-04: the join request answers 202 to every anonymous caller', async () => {
  // The 202 is an acknowledgement, not a receipt: an anonymous caller cannot
  // tell a stored request from a malformed one, from a community that does not
  // exist, or from a community that is not accepting. The check pins that
  // indistinguishability, so making the answer truthful later forces this test
  // and `docs/qa/sessions/QAE-04-join-202.md` to change together.
  const api = await request.newContext({ baseURL: apiURL })

  const wellFormed = await api.post('/c/qae-probe/join-requests', {
    data: { name: 'Audit Probe', phone: '0812' },
  })
  const malformed = await api.post('/c/qae-probe/join-requests', {
    data: '{bad',
    headers: { 'Content-Type': 'application/json' },
  })
  const unknown = await api.post('/c/qae-probe-no-such-community/join-requests', {
    data: { name: 'Audit Probe', phone: '0812' },
  })

  for (const response of [wellFormed, malformed, unknown]) {
    expect(response.status()).toBe(202)
    expect(await response.json()).toEqual({ status: 'accepted' })
  }
  await api.dispose()
})

test('QAE-06: the 413 is logged with route, status and a request id', async () => {
  // The rejection must look like every other answer in the journal, not only in
  // the response. The route is `/auth/start` because no other check sends an
  // oversized body there, so the line counted after the request can only be
  // this one.
  const api = await request.newContext({ baseURL: apiURL })
  const before = apiLogLines().filter(isAuthStart413).length

  const response = await api.post('/auth/start', {
    data: paddedBody(seededBodyLimit() + 1),
    headers: { 'Content-Type': 'application/json' },
  })
  expect(response.status()).toBe(413)

  const lines = await waitForApiLog(
    api,
    (all) => all.filter(isAuthStart413).length > before,
  )
  const line = lines.filter(isAuthStart413).pop()
  if (!line) throw new Error('no 413 line for the auth-start route')
  const entry = JSON.parse(line)
  expect(entry.level).toBe('info')
  expect(entry.msg).toBe('request')
  expect(entry.method).toBe('POST')
  expect(entry.status).toBe('413')
  expect(entry.request_id).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  )
  await api.dispose()
})

test('QAE-06: no line the API writes is plain text', async () => {
  // The audit saw `Dropped connection, body too long` as an unstructured line.
  // Every line must parse as one JSON object with a timestamp, a level and a
  // message, whatever path produced it.
  const api = await request.newContext({ baseURL: apiURL })
  const lines = await waitForApiLog(api, (all) => all.length > 0)

  for (const line of lines) {
    let entry: Record<string, unknown>
    try {
      entry = JSON.parse(line) as Record<string, unknown>
    } catch {
      throw new Error(`the API wrote a plain text line: ${line}`)
    }
    expect(typeof entry.ts).toBe('string')
    expect(typeof entry.level).toBe('string')
    expect(typeof entry.msg).toBe('string')
  }
  await api.dispose()
})

test('QAE-06: the transport drop is a JSON line, not a bare sentence', async () => {
  // Past the 16 MiB transport ceiling qummy rejects the body itself. No route
  // or problem document exists for that request, which is the half of the
  // finding still open, but the line it writes must still be the same JSON
  // object.
  const api = await request.newContext({ baseURL: apiURL })
  const before = apiLogLines().filter((line) => line.includes('body too long'))
    .length
  try {
    await api.post('/c/qae-probe/join-requests', {
      data: paddedBody(20 * 1024 * 1024),
      headers: { 'Content-Type': 'application/json' },
    })
  } catch {
    // The socket is closed before an answer is possible.
  }

  const lines = await waitForApiLog(
    api,
    (all) => all.filter((line) => line.includes('body too long')).length > before,
  )
  const line = lines.filter((entry) => entry.includes('body too long')).pop()
  if (!line) throw new Error('no body-too-long line in the API log')
  const entry = JSON.parse(line)
  expect(typeof entry.ts).toBe('string')
  expect(entry.msg).toBe('server')
  expect(entry.detail).toContain('body too long')
  // The key is present even when no request id was started; an empty value is
  // the gap the session note records.
  expect(entry).toHaveProperty('request_id')
  await api.dispose()
})
