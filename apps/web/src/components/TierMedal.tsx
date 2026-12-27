// src/components/TierMedal.tsx: the 8-band tier drawn as the hexagonal metallic
// medal from the v2.7.1 badge art. Player tiers render as text (TierBadge); this
// medal is kept for the achievement badge preview. The per-band tones live in
// ./tierLadder, the hexagon geometry in ./medalHexagon.
//
// Why each decision:
// - Pointy-top regular hexagon with the same √3 : 2 ratio as AchievementBadge,
//   so a tier medal and an achievement medal share one silhouette.
// - One metal tone per tier. The SVG gradients read `currentColor`, so the tier
//   colour is a single `text-*` class and the bevel (white highlight, black
//   shade) is derived from it rather than hand-picked per tier.
// - A light rim sits just outside the bevel. The D and C metals are close to the
//   surface tone, so the rim, not the metal, draws the edge on the dark UI. It is
//   the fg token at 50 % opacity. At 24px it is 1 CSS px wide and its inner edge
//   touches the bevel, so it stays visible at 1x; it reaches about 0.8 CSS px past
//   the box, and that SVG is not clipped. At 40px it is the 0.8-unit hairline,
//   about 0.7 CSS px. The SVG is aria-hidden, so the rim has no contrast target.
// - The label is HTML text on the face, not SVG text, so it uses the same font
//   and tokens as the rest of the app. Each label/face pair clears WCAG 4.5:1,
//   including a 16 % white highlight at the centre (see tierLadder).
// - Sizes: 24px (list rows) and 40px (player header). The honeycomb uses 64px.

import { useId } from 'react'
import { t } from '../i18n'
import {
  hexPath,
  hexPoints,
  MEDAL_CX as CX,
  MEDAL_CY as CY,
  MEDAL_HEX_RATIO,
  MEDAL_VIEW_HEIGHT,
  MEDAL_VIEW_WIDTH,
  polylinePath,
} from './medalHexagon'
import { TIER_BADGE_WIDTH, TIER_CODES, TIER_STYLES, type TierCode } from './tierLadder'

const OUTER_R = 26.2
const GROOVE_R = 22.8
const FACE_R = 21
const RING_R = 18.4
// Outer edge of the bevel: the 0.8-unit stroke on the OUTER_R path is centred on it.
const BEVEL_EDGE_R = OUTER_R + 0.4

function HexMedal({ id, width, height, className, fineRim }: { id: string; width: number; height: number; className: string; fineRim: boolean }) {
  const outer = hexPoints(OUTER_R)
  const face = hexPoints(FACE_R)
  // The viewBox scales with the box, so a unit-width rim shrinks with the medal:
  // the 0.8-unit hairline is 0.41 CSS px at 24px. The fine rim is held at 1 CSS px
  // (non-scaling-stroke) and its radius puts the inner stroke edge on the bevel edge.
  // That rim reaches past the viewBox edge, so the SVG must not clip it.
  const scale = Math.min(width / MEDAL_VIEW_WIDTH, height / MEDAL_VIEW_HEIGHT)
  const fineRimR = BEVEL_EDGE_R + 0.5 / scale
  return (
    <svg
      viewBox={`0 0 ${MEDAL_VIEW_WIDTH} ${MEDAL_VIEW_HEIGHT}`}
      width={width}
      height={height}
      className={`block ${className}`}
      overflow={fineRim ? 'visible' : undefined}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* Rim: light from the top-left, shade to the bottom-right. */}
        <linearGradient id={`${id}-rim`} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.6" />
          <stop offset="50%" stopColor="currentColor" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.45" />
        </linearGradient>
        {/* Face: a soft highlight near the top-left, recessed at the edge. */}
        <radialGradient id={`${id}-face`} cx="42%" cy="36%" r="70%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="60%" stopColor="currentColor" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.35" />
        </radialGradient>
      </defs>

      {/* Outer bevelled rim */}
      <path
        d={hexPath(OUTER_R)}
        fill={`url(#${id}-rim)`}
        stroke="#000000"
        strokeOpacity="0.6"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      {/* Crisp top-edge highlight and bottom-edge shade on the rim */}
      <path
        d={polylinePath([outer[5], outer[0], outer[1]], false)}
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.85"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={polylinePath([outer[2], outer[3], outer[4]], false)}
        fill="none"
        stroke="#000000"
        strokeOpacity="0.4"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Light hairline rim outside the bevel (fg token #f3f5f8) */}
      {fineRim ? (
        <path
          d={hexPath(fineRimR)}
          fill="none"
          stroke="#f3f5f8"
          strokeOpacity="0.5"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      ) : (
        <path d={hexPath(OUTER_R + 0.3)} fill="none" stroke="#f3f5f8" strokeOpacity="0.5" strokeWidth="0.8" />
      )}
      {/* Groove between rim and face */}
      <path d={hexPath(GROOVE_R)} fill="none" stroke="#000000" strokeOpacity="0.4" strokeWidth="0.9" />
      {/* Face plate */}
      <path
        d={hexPath(FACE_R)}
        fill={`url(#${id}-face)`}
        stroke="#000000"
        strokeOpacity="0.45"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
      {/* Hairline inset ring */}
      <path d={hexPath(RING_R)} fill="none" stroke="#ffffff" strokeOpacity="0.16" strokeWidth="0.6" />
      {/* Glare arc over the upper half of the face */}
      <path
        d={`M${face[5][0].toFixed(2)} ${face[5][1].toFixed(2)} Q${CX.toFixed(2)} ${(CY - 9).toFixed(2)} ${face[1][0].toFixed(2)} ${face[1][1].toFixed(2)} L${face[0][0].toFixed(2)} ${face[0][1].toFixed(2)} Z`}
        fill="#ffffff"
        fillOpacity="0.14"
      />
    </svg>
  )
}

export function TierMedal({ tier, size = 'sm' }: { tier: string; size?: 'sm' | 'md' }) {
  const rawId = useId()
  const id = `tier-${rawId.replace(/[^a-zA-Z0-9_-]/g, '_')}`
  const style = (TIER_CODES as readonly string[]).includes(tier) ? TIER_STYLES[tier as TierCode] : TIER_STYLES.D
  const width = TIER_BADGE_WIDTH[size]
  const height = Math.round(width * MEDAL_HEX_RATIO)
  const labelSize = size === 'md' ? 'text-sm' : 'text-2xs'
  const label = t('wizard.constraints.tier', { label: tier })
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="relative inline-flex shrink-0 items-center justify-center align-middle"
      style={{ width, height }}
    >
      <HexMedal id={id} width={width} height={height} className={style.metal} fineRim={size === 'sm'} />
      <span
        aria-hidden="true"
        className={`absolute inset-0 flex items-center justify-center font-mono font-bold leading-none tabular-nums ${labelSize} ${style.ink}`}
      >
        {tier}
      </span>
    </span>
  )
}
