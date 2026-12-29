/** Messages for a refused fullscreen request. Each app passes its own, so the text stays in its label source. */
export interface FullscreenMessages {
  /** Shown when the browser has no Fullscreen API. */
  unsupported: string
  /** Prefix of the error shown when the request is refused; the browser's reason follows a colon. */
  failed: string
}

/**
 * Enters fullscreen, then asks for a landscape lock. The lock is best effort:
 * a browser that refuses it keeps the current orientation. Resolves to the
 * message to show, or null on success.
 */
export async function enterFullscreenLandscape(messages: FullscreenMessages): Promise<string | null> {
  if (!document.fullscreenEnabled) return messages.unsupported
  try {
    await document.documentElement.requestFullscreen()
  } catch (e) {
    return `${messages.failed}: ${e instanceof Error ? e.message : String(e)}`
  }
  try {
    await screen.orientation.lock('landscape')
  } catch (_error) {
    void _error
  }
  return null
}

/** Leaves fullscreen if a fullscreen element is active. A refusal is ignored. */
export async function exitFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
  } catch (_error) {
    void _error
  }
}
