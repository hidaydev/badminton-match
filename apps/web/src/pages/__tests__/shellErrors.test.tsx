import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import App, { queryClient } from '../../App'
import { mockFetch } from '../../test/fetchMock'

// A v2 screen that throws while rendering. Only its own route may fail.
vi.mock('../PlayersPage', () => ({
  default: () => {
    throw new Error('players screen broke')
  },
}))

const sessionUser = { id: 'u1', displayName: 'Ada', platformOwner: false }

describe('a broken v2 screen', () => {
  beforeEach(() => {
    queryClient.clear()
    window.history.replaceState({}, '', '/c/acme/players')
  })

  it('leaves the community shell and its account menu on screen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockFetch({
      'GET /api/auth/me': () => ({ body: sessionUser }),
      'GET /api/communities': () => ({
        body: { items: [{ id: 'c1', slug: 'acme', name: 'Acme', role: 'member' }] },
      }),
    })

    render(<App />)

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Account menu' })).toBeInTheDocument()
  })
})
