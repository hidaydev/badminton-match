import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import App, { queryClient } from '../../App'
import type { Membership } from '../../auth/api'
import { t } from '../../i18n'
import { mockFetch } from '../../test/fetchMock'

// One client serves the whole app, so a case has to start from an empty cache.
beforeEach(() => {
  queryClient.clear()
})

const sessionUser = { id: 'u1', displayName: 'Ada', platformOwner: false }

const ani = {
  id: 'p1',
  name: 'Ani',
  gender: 'F',
  tier: 'C',
  userId: null,
  createdAt: '2026-11-01 10:00:00+07',
  updatedAt: '2026-11-01 10:00:00+07',
  aliases: [],
}

function membership(role: Membership['role']): Membership {
  return { id: 'c1', slug: 'acme', name: 'Acme', role }
}

function renderAt(path: string) {
  window.history.replaceState({}, '', path)
  return render(<App />)
}

function mockPlayer(role: Membership['role']) {
  return mockFetch({
    'GET /api/auth/me': () => ({ body: sessionUser }),
    'GET /api/communities': () => ({ body: { items: [membership(role)] } }),
    'GET /api/c/acme/players?limit=50': () => ({ body: { items: [ani] } }),
    'GET /api/c/acme/players/p1': () => ({ body: ani }),
    'GET /api/c/acme/players/p1/claims': () => ({ body: { items: [] } }),
  })
}

describe('player detail layout', () => {
  it('keeps edit collapsed until a host opens it', async () => {
    mockPlayer('admin')
    renderAt('/c/acme/players/p1')

    const summary = await screen.findByText(t('playerAdmin.edit'), { selector: 'summary' })
    const panel = summary.closest('details')
    if (!(panel instanceof HTMLDetailsElement)) {
      throw new Error('the edit form is not a disclosure element')
    }
    expect(panel.open).toBe(false)

    fireEvent.click(summary)
    expect(panel.open).toBe(true)
  })

  it('shows the tier as text in the subtitle, with no medal in the hero', async () => {
    mockPlayer('member')
    renderAt('/c/acme/players/p1')

    expect(
      await screen.findByText(`C · ${t('player.gender.female')} · ${t('players.unclaimed')}`),
    ).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Tier C' })).toBeNull()
  })

  it('places manage above a danger zone that holds merge and delete, both collapsed', async () => {
    mockPlayer('admin')
    renderAt('/c/acme/players/p1')

    const manage = await screen.findByRole('region', { name: t('playerAdmin.manage') })
    const danger = screen.getByRole('region', { name: t('playerAdmin.dangerZone') })

    expect(manage.compareDocumentPosition(danger)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)

    const merge = within(danger).getByText(t('playerAdmin.merge'), { selector: 'summary' })
    expect(merge.closest('details')).not.toHaveAttribute('open')
    const remove = within(danger).getByText(t('playerAdmin.delete'), { selector: 'summary' })
    expect(remove.closest('details')).not.toHaveAttribute('open')

    expect(within(manage).queryByText(t('playerAdmin.delete'), { selector: 'summary' })).toBeNull()
    expect(within(manage).queryByText(t('playerAdmin.merge'), { selector: 'summary' })).toBeNull()
  })

  it('shows a member the claim history only, with no edit form and no danger zone', async () => {
    mockPlayer('member')
    renderAt('/c/acme/players/p1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Ani' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: t('playerAdmin.claims') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('playerAdmin.edit') })).toBeNull()
    expect(screen.queryByRole('region', { name: t('playerAdmin.dangerZone') })).toBeNull()
  })

  it('says the claim history is loading, not that nobody has claimed the player', async () => {
    const fetchMock = mockPlayer('member')
    const answer = fetchMock.getMockImplementation()
    if (answer === undefined) throw new Error('mockFetch installed no answer')
    fetchMock.mockImplementation((input, init) =>
      String(input).includes('/claims') ? new Promise<Response>(() => undefined) : answer(input, init),
    )
    renderAt('/c/acme/players/p1')

    expect(await screen.findByRole('heading', { level: 1, name: 'Ani' })).toBeInTheDocument()
    expect(screen.getByText(t('app.loading'))).toBeInTheDocument()
    expect(screen.queryByText(t('playerAdmin.claims.empty'))).toBeNull()
  })

  it('says the claim history could not load, with a retry, when the claims read fails', async () => {
    mockFetch({
      'GET /api/auth/me': () => ({ body: sessionUser }),
      'GET /api/communities': () => ({ body: { items: [membership('member')] } }),
      'GET /api/c/acme/players?limit=50': () => ({ body: { items: [ani] } }),
      'GET /api/c/acme/players/p1': () => ({ body: ani }),
      'GET /api/c/acme/players/p1/claims': () => ({ status: 500, body: {} }),
    })
    renderAt('/c/acme/players/p1')

    expect(
      await screen.findByText(t('playerAdmin.claims.error'), {}, { timeout: 4000 }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('legacy.retry') })).toBeInTheDocument()
    expect(screen.queryByText(t('playerAdmin.claims.empty'))).toBeNull()
  })

  it('offers no claim action while the claim history is unavailable', async () => {
    mockFetch({
      'GET /api/auth/me': () => ({ body: sessionUser }),
      'GET /api/communities': () => ({ body: { items: [membership('member')] } }),
      'GET /api/c/acme/players?limit=50': () => ({ body: { items: [ani] } }),
      'GET /api/c/acme/players/p1': () => ({ body: ani }),
      'GET /api/c/acme/players/p1/claims': () => ({ status: 500, body: {} }),
    })
    renderAt('/c/acme/players/p1')

    expect(
      await screen.findByText(t('playerAdmin.claims.error'), {}, { timeout: 4000 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('playerAdmin.claim') })).toBeNull()
  })

  it('offers the claim action once the claim history has loaded', async () => {
    mockPlayer('member')
    renderAt('/c/acme/players/p1')

    expect(await screen.findByRole('button', { name: t('playerAdmin.claim') })).toBeInTheDocument()
  })
})
