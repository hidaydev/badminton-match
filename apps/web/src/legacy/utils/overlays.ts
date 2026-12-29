// src/utils/overlays.ts
// Shared overlay image loading utility.

import { loadImage } from './canvasPost'

/**
 * Artwork for the tournament posts, one list per format. A screen loads only
 * its own set, so the classic and team posts keep their own logo, sponsor and
 * summary background (both logos are kept on purpose). Change an asset path
 * here, not in each screen.
 */
export const OVERLAY_PATHS = {
  classic: {
    logo: '/instagram-logo.png',
    badge: '/tournament-badge.png',
    chevrons: '/chevrons.png',
    sponsor: '/sponsor-logo.png',
    summaryBg: '/summary-bg.png',
  },
  team: {
    logo: '/majadu-logo.png',
    badge: '/tournament-badge.png',
    chevrons: '/chevrons.png',
    sponsor: '/team-sponsor-logo.png',
    summaryBg: '/summary-bg.jpg',
    cardLogo: '/anniversary-card-logo.png',
  },
} as const

/**
 * Load multiple images by path, skipping any that fail.
 * Returns an object with the loaded images keyed by name.
 *
 * @param paths — Record of key → image path. Undefined paths are skipped.
 * @returns Record of key → HTMLImageElement (only successfully loaded images)
 */
export async function loadOverlayImages<T extends Record<string, string | undefined>>(
  paths: T,
): Promise<{ [K in keyof T]?: HTMLImageElement }> {
  const result: Record<string, HTMLImageElement> = {}
  const entries = Object.entries(paths).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  )

  const results = await Promise.allSettled(
    entries.map(async ([key, path]) => {
      const img = await loadImage(path)
      return { key, img }
    }),
  )

  for (const r of results) {
    if (r.status === 'fulfilled') {
      result[r.value.key] = r.value.img
    }
  }

  return result as { [K in keyof T]?: HTMLImageElement }
}
