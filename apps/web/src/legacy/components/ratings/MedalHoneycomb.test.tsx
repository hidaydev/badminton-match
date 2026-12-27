import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import MedalHoneycomb from './MedalHoneycomb'

// jsdom has no layout and no ResizeObserver. A 200px container at 64px per
// medal gives three columns, the same case a phone shows.
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 200 })
})

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
})

const items = ['1', '2', '3', '4', '5', '6', '7'].map((n) => <span key={n}>{n}</span>)

describe('MedalHoneycomb', () => {
  it('packs three per row and offsets odd rows by half a medal', () => {
    render(<MedalHoneycomb width={64} items={items} />)
    const rowOf = (text: string) => screen.getByText(text).parentElement?.parentElement

    expect(rowOf('1')?.children).toHaveLength(3)
    expect(rowOf('4')?.children).toHaveLength(2)
    expect(rowOf('6')?.children).toHaveLength(2)

    // Odd row: shifted right by half a width (32px) and pulled up by a quarter of the 74px height.
    expect(rowOf('4')).toHaveStyle({ paddingLeft: '32px', marginTop: '-19px' })
    expect(rowOf('6')).toHaveStyle({ paddingLeft: '0px', marginTop: '-19px' })
  })

  it('sizes every cell to the medal width and the 74px hexagon height', () => {
    render(<MedalHoneycomb width={64} items={items} />)
    const cell = screen.getByText('1').parentElement
    expect(cell).toHaveStyle({ width: '64px', height: '74px' })
    expect(rowOfGrid()).toHaveStyle({ width: '192px' })
  })
})

function rowOfGrid() {
  return screen.getByText('1').parentElement?.parentElement?.parentElement
}
