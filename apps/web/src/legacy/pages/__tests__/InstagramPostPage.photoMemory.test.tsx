import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InstagramPostPage from '../InstagramPostPage'
import { drawPostCanvas } from '../../utils/canvas-templates'
import { forgetPosterPhoto, rememberPosterPhoto } from '../../store/posterPhoto'

const photo = vi.hoisted(() => ({ image: { width: 100, height: 100 } as unknown as HTMLImageElement }))

vi.mock('../../queries', () => ({
  useListSessions: () => ({ data: [] }),
  useFetchSession: () => vi.fn(),
}))

vi.mock('../../utils/canvasPost', () => ({
  loadImage: vi.fn(async () => photo.image),
  drawStandingsCanvas: vi.fn(),
}))

vi.mock('../../utils/canvas-templates', () => ({
  drawPostCanvas: vi.fn(),
}))

vi.mock('../../utils/overlays', () => ({
  loadOverlayImages: vi.fn(async () => ({})),
}))

// The poster draw call the page made last, i.e. what the canvas shows now.
function lastDraw() {
  const calls = vi.mocked(drawPostCanvas).mock.calls
  return calls[calls.length - 1]?.[0]
}

describe('InstagramPostPage photo memory', () => {
  beforeEach(() => {
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: Promise.resolve(), load: vi.fn(() => Promise.resolve([{ family: 'Anton' }])) },
    })
    URL.createObjectURL = vi.fn(() => 'blob:photo')
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    forgetPosterPhoto()
    vi.mocked(drawPostCanvas).mockClear()
  })

  it('shows the uploaded photo again after leaving and returning in this tab', async () => {
    const first = render(<InstagramPostPage />)
    const input = first.container.querySelector('input[type="file"]')
    if (input === null) throw new Error('page did not mount')
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(['x'], 'photo.png', { type: 'image/png' })] } })
    })
    await waitFor(() => expect(lastDraw()?.userPhoto).toBe(photo.image))
    first.unmount()

    render(<InstagramPostPage />)

    expect(lastDraw()?.userPhoto).toBe(photo.image)
  })

  it('restores the position and zoom the photo was left at', () => {
    rememberPosterPhoto({ image: photo.image, offset: { x: 12, y: -4 }, zoom: 1.5 })

    render(<InstagramPostPage />)

    expect(lastDraw()).toMatchObject({ userPhoto: photo.image, photoOffset: { x: 12, y: -4 }, photoZoom: 1.5 })
  })

  it('starts empty once the remembered photo has been forgotten', () => {
    rememberPosterPhoto({ image: photo.image, offset: { x: 0, y: 0 }, zoom: 1 })
    forgetPosterPhoto()

    render(<InstagramPostPage />)

    expect(lastDraw()?.userPhoto).toBeNull()
  })
})
