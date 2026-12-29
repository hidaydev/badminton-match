import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { t } from '../../i18n'
import { mockFetch } from '../../test/fetchMock'
import { useStore } from '../store'
import ShareButton from './ShareButton'

function renderShare() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ShareButton />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ShareButton copy feedback', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    useStore.setState({ cloudSessionId: null })
  })

  it('gives a second copy its own two seconds', async () => {
    // The share request reads the community slug from the address bar.
    window.history.replaceState({}, '', '/c/acme/session')
    mockFetch({ 'GET /api/c/acme/sessions/s1/share': () => ({ body: { code: 'abc' } }) })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => undefined) },
      configurable: true,
    })
    useStore.setState({ cloudSessionId: 's1' })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderShare()

    const copy = () => screen.queryByRole('button', { name: t('legacy.share.copy') })
    const copied = () => screen.queryByRole('button', { name: t('legacy.share.copied') })

    await vi.waitFor(() => expect(copy()).not.toBeNull())
    await act(async () => fireEvent.click(copy() as HTMLElement))
    expect(copied()).not.toBeNull()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    await act(async () => fireEvent.click(copied() as HTMLElement))

    // The first window would have ended at 2 s; the second runs to 3.5 s.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(copied()).not.toBeNull()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(copy()).not.toBeNull()
  })

  it('cancels the copy window when the pill unmounts', async () => {
    window.history.replaceState({}, '', '/c/acme/session')
    mockFetch({ 'GET /api/c/acme/sessions/s1/share': () => ({ body: { code: 'abc' } }) })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => undefined) },
      configurable: true,
    })
    useStore.setState({ cloudSessionId: 's1' })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { unmount } = renderShare()
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: t('legacy.share.copy') })).not.toBeNull())
    await act(async () => fireEvent.click(screen.getByRole('button', { name: t('legacy.share.copy') })))

    const clear = vi.spyOn(globalThis, 'clearTimeout')
    unmount()

    expect(clear).toHaveBeenCalled()
  })
})
