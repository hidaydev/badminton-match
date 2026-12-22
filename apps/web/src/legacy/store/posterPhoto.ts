/**
 * The photo a host picked on the Instagram poster page, kept in memory so it
 * survives in-app navigation within this tab. Deliberately not persisted: a
 * reload drops it, and so does a logout or an expired session (`endLocalSession`
 * calls `forgetPosterPhoto`), so the next account on a shared tablet never sees
 * the previous host's photo.
 */
export interface PosterPhoto {
  image: HTMLImageElement
  offset: { x: number; y: number }
  zoom: number
}

let remembered: PosterPhoto | null = null

export function rememberPosterPhoto(photo: PosterPhoto): void {
  remembered = photo
}

export function recallPosterPhoto(): PosterPhoto | null {
  return remembered
}

export function forgetPosterPhoto(): void {
  remembered = null
}
