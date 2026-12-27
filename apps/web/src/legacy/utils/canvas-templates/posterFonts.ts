/**
 * The faces an exported poster draws with, as CSS font shorthands. Each one must
 * also be declared with @font-face in apps/web/index.html.
 *
 * `document.fonts.ready` does not wait for these: nothing in the DOM uses them,
 * only the canvas does, so the browser never downloads them on its own. Asking
 * for each face by its shorthand is what starts and awaits the download.
 */
// Follows ACTIVE_TEMPLATE (config.ts); inactive template 1 draws Road Rage and Edosz and is not guarded here.
export const POSTER_FONT_SPECS = ['400 190px Anton'] as const

/**
 * Resolves once every poster face is loaded and rejects when one fails, so a
 * caller can refuse to encode an image that would carry a fallback face.
 * FontFaceSet.load resolves to an empty list, not a rejection, when no
 * @font-face matches the shorthand, so an empty list is a failure too.
 */
export async function loadPosterFonts(fonts: Pick<FontFaceSet, 'load'> = document.fonts): Promise<void> {
  const loaded = await Promise.all(
    POSTER_FONT_SPECS.map(async (spec) => ({ spec, faces: await fonts.load(spec) })),
  )
  const missing = loaded.filter(({ faces }) => faces.length === 0).map(({ spec }) => spec)
  if (missing.length > 0) {
    throw new Error(`Poster font did not load: ${missing.join(', ')}`)
  }
}
