import { Suspense } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { safeLazy } from '../safeLazy'

describe('safeLazy with blocked session storage', () => {
  it('renders the page when the browser refuses sessionStorage', async () => {
    const blocked = () => {
      throw new DOMException('storage is blocked', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked)
    try {
      const Page = safeLazy(async () => ({ default: () => <p>Scoreboard</p> }))

      render(
        <Suspense fallback={null}>
          <Page />
        </Suspense>,
      )

      expect(await screen.findByText('Scoreboard')).toBeInTheDocument()
    } finally {
      vi.restoreAllMocks()
    }
  })
})
