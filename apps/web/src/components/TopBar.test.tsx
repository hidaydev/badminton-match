import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { TopBar } from './TopBar'

describe('TopBar', () => {
  it('renders title, brand, right actions, and custom onBack', () => {
    const onBack = vi.fn()
    render(
      <MemoryRouter>
        <TopBar
          brand={<span>Logo</span>}
          title="Sessions"
          onBack={onBack}
          right={<button type="button">Action</button>}
        >
          <div>Subbar</div>
        </TopBar>
      </MemoryRouter>,
    )
    expect(screen.getByText('Logo')).toBeInTheDocument()
    expect(screen.getByText('Sessions')).toBeInTheDocument()
    expect(screen.getByText('Action')).toBeInTheDocument()
    expect(screen.getByText('Subbar')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('navigates to backTo when history length is 1 and goes back when deeper', () => {
    const orig = Object.getOwnPropertyDescriptor(window.history, 'length')
    Object.defineProperty(window.history, 'length', { value: 1, configurable: true })
    try {
      render(
        <MemoryRouter initialEntries={['/privacy']}>
          <Routes>
            <Route path="/" element={<div>Home</div>} />
            <Route path="/privacy" element={<TopBar title="Privacy" backTo="/" />} />
          </Routes>
        </MemoryRouter>,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByText('Home')).toBeInTheDocument()
    } finally {
      if (orig) Object.defineProperty(window.history, 'length', orig)
    }

    Object.defineProperty(window.history, 'length', { value: 3, configurable: true })
    try {
      render(
        <MemoryRouter initialEntries={['/', '/terms']} initialIndex={1}>
          <Routes>
            <Route path="/" element={<div>Root</div>} />
            <Route path="/terms" element={<TopBar title="Terms" backTo="/" />} />
          </Routes>
        </MemoryRouter>,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByText('Root')).toBeInTheDocument()
    } finally {
      if (orig) Object.defineProperty(window.history, 'length', orig)
    }
  })
})
