import { describe, expect, it } from 'vitest'
import { hexPath, hexPoints, MEDAL_HEX_RATIO, polylinePath } from './medalHexagon'

describe('medal hexagon', () => {
  it('lists the six corners of a pointy-top hexagon, from the top, clockwise', () => {
    const corners = hexPoints(26.2).map(([x, y]) => [x.toFixed(2), y.toFixed(2)])
    expect(corners).toEqual([
      ['23.40', '0.80'],
      ['46.09', '13.90'],
      ['46.09', '40.10'],
      ['23.40', '53.20'],
      ['0.71', '40.10'],
      ['0.71', '13.90'],
    ])
  })

  it('draws the outer rim as one closed path at two decimals', () => {
    expect(hexPath(26.2)).toBe(
      'M23.40 0.80 L46.09 13.90 L46.09 40.10 L23.40 53.20 L0.71 40.10 L0.71 13.90 Z',
    )
  })

  it('leaves an edge highlight open when asked', () => {
    expect(polylinePath([[0.71, 13.9], [23.4, 0.8], [46.09, 13.9]], false)).toBe(
      'M0.71 13.90 L23.40 0.80 L46.09 13.90',
    )
  })

  it('keeps the medal at the √3 : 2 height to width ratio', () => {
    expect(MEDAL_HEX_RATIO).toBe(54 / 46.8)
  })
})
