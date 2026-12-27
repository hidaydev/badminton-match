// src/components/medalHexagon.ts: the pointy-top hexagon every medal is drawn on,
// shared by the tier medal (TierBadge) and the achievement medal
// (AchievementBadge). One viewBox and one set of corner coordinates keep the two
// kinds on the same silhouette, and let MedalHoneycomb pack them without gaps.

/** Viewbox width of one medal: the bounding box of a pointy-top regular hexagon. */
export const MEDAL_VIEW_WIDTH = 46.8
/** Viewbox height of one medal (√3 : 2 against the width). */
export const MEDAL_VIEW_HEIGHT = 54
/** Height over width of a medal. */
export const MEDAL_HEX_RATIO = MEDAL_VIEW_HEIGHT / MEDAL_VIEW_WIDTH
/** Centre of the medal viewbox. */
export const MEDAL_CX = 23.4
export const MEDAL_CY = 27

const COS30 = Math.sqrt(3) / 2

export type HexPoint = [number, number]

/** Corners of a pointy-top hexagon of radius r, from the top, clockwise. */
export function hexPoints(r: number, cx = MEDAL_CX, cy = MEDAL_CY): HexPoint[] {
  return [
    [cx, cy - r],
    [cx + r * COS30, cy - r / 2],
    [cx + r * COS30, cy + r / 2],
    [cx, cy + r],
    [cx - r * COS30, cy + r / 2],
    [cx - r * COS30, cy - r / 2],
  ]
}

/** SVG path through the points, with coordinates at two decimals. `closed` adds Z. */
export function polylinePath(points: HexPoint[], closed: boolean): string {
  const d = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ')
  return closed ? `${d} Z` : d
}

/** Closed SVG path of a hexagon of radius r. */
export function hexPath(r: number, cx = MEDAL_CX, cy = MEDAL_CY): string {
  return polylinePath(hexPoints(r, cx, cy), true)
}
