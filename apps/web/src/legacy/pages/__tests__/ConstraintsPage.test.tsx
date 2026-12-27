import { beforeEach, describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LegacySlugProvider } from '../../router'
import { useStore } from '../../store'
import { toPlayerId } from '../../types'
import ConstraintsPage from '../ConstraintsPage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/c/acme/session/constraints']}>
      <LegacySlugProvider slug="acme">
        <ConstraintsPage />
      </LegacySlugProvider>
    </MemoryRouter>,
  )
}

/** Seeds four players and one flexible match. `picks` maps each slot to a player index, or null for an empty slot. */
function seedFixMatch(picks: [number | null, number | null, number | null, number | null]) {
  act(() => {
    const store = useStore.getState()
    store.resetSession()
    for (const name of ['Ani', 'Budi', 'Candra', 'Dewi']) {
      store.addPlayer({ name, gender: 'F', tier: 3 })
    }
  })
  act(() => {
    const ids = useStore.getState().players.map((p) => p.id)
    const slot = (index: number | null) => (index === null ? toPlayerId('') : ids[index])
    const [a1, a2, b1, b2] = picks
    useStore.getState().addFixMatch({ slots: [slot(a1), slot(a2), slot(b1), slot(b2)], mode: 'flexible' })
  })
}

describe('ConstraintsPage layout', () => {
  beforeEach(() => {
    seedFixMatch([0, 1, 2, 3])
  })

  it('renders Match #1 before the checks panel so the checks never push it down', () => {
    renderPage()

    const matchOne = screen.getByText('Match #1')
    const checks = screen.getByText(/Needs attention|All checks pass/).closest('details')
    if (checks === null) throw new Error('checks panel is missing')

    expect(matchOne.compareDocumentPosition(checks) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('opens the checks panel on its own while a check fails', () => {
    // A side with one filled slot is a single-player pair, which the checks flag.
    seedFixMatch([0, null, 2, 3])
    renderPage()

    const summary = screen.getByText(/Needs attention \(\d+\)/)
    const checks = summary.closest('details')
    expect(checks).toHaveAttribute('open')
  })

  it('pins the next step to the bottom of the viewport', () => {
    renderPage()

    const cta = screen.getByRole('button', { name: /Next: Generate →|Fix errors above to continue/ })
    expect(cta.parentElement).toHaveClass('sticky', 'bottom-0')
  })
})
