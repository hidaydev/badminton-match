import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { WizardCta } from './WizardCta'

describe('WizardCta', () => {
  it('pins the step action to the bottom of the viewport above the home indicator', () => {
    render(
      <WizardCta>
        <button type="button">Next: Players →</button>
      </WizardCta>,
    )

    const bar = screen.getByRole('button', { name: 'Next: Players →' }).parentElement
    expect(bar).toHaveClass('sticky', 'bottom-0', 'z-20')
    expect(bar).toHaveClass('pb-[max(0.75rem,env(safe-area-inset-bottom))]')
  })
})
