import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import AdminRow from './AdminRow'

/** The row is the name block and the action group, side by side. */
function renderRow(name: string, actions?: string[]) {
  const { container } = render(
    <AdminRow
      name={<span>{name}</span>}
      actions={actions?.map((label) => <button key={label} type="button">{label}</button>)}
    />,
  )
  const row = container.firstElementChild as HTMLElement
  const [nameBlock, actionGroup] = Array.from(row.children) as HTMLElement[]
  return { row, nameBlock, actionGroup }
}

describe('AdminRow layout contract', () => {
  it('places the actions beside the name block, never inside it', () => {
    const { row, nameBlock, actionGroup } = renderRow('Sabtu pagi', ['Revert', 'Delete'])

    expect(row.children).toHaveLength(2)
    expect(nameBlock).toHaveTextContent('Sabtu pagi')
    expect(nameBlock.querySelectorAll('button')).toHaveLength(0)
    expect(actionGroup.querySelectorAll('button')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Revert' })).toHaveAttribute('type', 'button')
    expect(actionGroup).toContainElement(screen.getByRole('button', { name: 'Delete' }))
    expect(nameBlock).not.toContainElement(screen.getByRole('button', { name: 'Delete' }))
  })

  it('stays one row while it fits and wraps the actions instead of stacking the columns', () => {
    const { row } = renderRow('Sabtu pagi', ['Unlock'])

    expect(row).toHaveClass('flex', 'flex-wrap', 'items-center')
    expect(row).not.toHaveClass('flex-col')
    expect(row).not.toHaveClass('md:flex-row')
  })

  it('keeps the name at least 7.5rem wide and lets the action group wrap below it', () => {
    const { nameBlock, actionGroup } = renderRow('Sabtu pagi', ['Unlock'])

    expect(nameBlock).toHaveClass('min-w-30', 'flex-1', 'flex-col')
    expect(nameBlock).not.toHaveClass('min-w-0')
    expect(actionGroup).toHaveClass('ml-auto', 'shrink-0', 'max-w-full', 'justify-end', 'flex-wrap')
    expect(actionGroup).not.toHaveClass('max-w-48')
  })

  it('still renders the right-hand group when a row has no actions', () => {
    const { row, nameBlock, actionGroup } = renderRow('Manual source')

    expect(row.children).toHaveLength(2)
    expect(nameBlock).toHaveTextContent('Manual source')
    expect(actionGroup.children).toHaveLength(0)
  })
})
