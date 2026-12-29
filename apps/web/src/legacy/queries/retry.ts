// ── Retry policy for request() in endpoints.ts ───────────────────────────
// Pure module: safe to import from a node test without touching fetch or
// import.meta.env. The policy in short:
//   - read (GET/HEAD/OPTIONS): retry 429/503/500 plus network failure (legacy
//     behaviour)
//   - mutation (POST/PUT/PATCH/DELETE): retry only 429 (rate limit, the request
//     was not applied) and a network failure before the request was sent. 5xx
//     is not retried because the server may already have written the data (a
//     double apply).

import { ApiError } from '../../api/errors'

// The class itself lives in `src/api/errors.ts` so the v2 screens and this
// legacy transport throw one type; re-exported here because every legacy
// caller imports it from the retry module.
export { ApiError } from '../../api/errors'

/** HTTP statuses treated as transient and safe to retry (transport level). */
const RETRYABLE_HTTP_STATUS = new Set([429, 500, 503])

/** HTTP methods that are safe to repeat (idempotent reads). */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Maximum Retry-After value (seconds) honoured, so the wait cannot grow too long. */
export const MAX_RETRY_AFTER_SECONDS = 10

/** Whether the error is retryable at transport level (the method is not considered here). */
export function isRetryableError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status !== null && RETRYABLE_HTTP_STATUS.has(error.status)
  }
  // AbortError/timeout: the server may already have processed the request, so
  // do not retry.
  if (error instanceof DOMException && error.name === 'AbortError') return false
  // A TypeError mentioning 'fetch': the connection failed before the request was sent, so a retry is safe.
  if (error instanceof TypeError && error.message.includes('fetch')) return true
  return false
}

/**
 * Kebijakan retry method-aware.
 * - read: retry 429/503/500 + network failure (TypeError fetch).
 * - mutation: retry only 429 and network failure; 5xx is not retried because
 *   the server may already have applied the write.
 * - `attempt` is the try index (0-based); >= `maxRetries` means no retry
 *   chance is left.
 */
export function shouldRetry(method: string, error: unknown, attempt: number, maxRetries: number): boolean {
  if (attempt >= maxRetries) return false
  if (!isRetryableError(error)) return false
  // 5xx (not 429) for a mutation: the server may already have applied it, so no
  // retry.
  if (error instanceof ApiError && error.status !== 429 && !SAFE_METHODS.has(method.toUpperCase())) {
    return false
  }
  return true
}

/**
 * Parses the `Retry-After` header (RFC 9110): a numeric delta in seconds or an HTTP-date.
 * Returns the number of seconds to wait (capped at MAX_RETRY_AFTER_SECONDS),
 * or null when the header is missing or cannot be parsed.
 */
export function parseRetryAfter(value: string | null | undefined): number | null {
  if (value == null) return null
  const trimmed = value.trim()
  if (trimmed === '') return null

  if (/^\d+$/.test(trimmed)) {
    return Math.min(Number(trimmed), MAX_RETRY_AFTER_SECONDS)
  }

  const dateMs = Date.parse(trimmed)
  if (Number.isNaN(dateMs)) return null
  const seconds = Math.max(0, Math.ceil((dateMs - Date.now()) / 1_000))
  return Math.min(seconds, MAX_RETRY_AFTER_SECONDS)
}
