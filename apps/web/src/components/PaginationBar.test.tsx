import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import {
  PAGE_SIZE_COMPACT,
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_LIST,
  PaginationBar,
} from './PaginationBar'
import { t } from '../i18n'

describe('PaginationBar', () => {
  it('exports the shared page size constants', () => {
    expect(PAGE_SIZE_COMPACT).toBe(5)
    expect(PAGE_SIZE_DEFAULT).toBe(10)
    expect(PAGE_SIZE_LIST).toBe(20)
  })

  it('renders nothing when there is only one page and no more server data', () => {
    const { container } = render(
      <PaginationBar page={0} totalPages={1} onPrev={vi.fn()} onNext={vi.fn()} />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('renders page range, total items, and fires prev/next callbacks', () => {
    const onPrev = vi.fn()
    const onNext = vi.fn()
    render(
      <PaginationBar
        page={1}
        totalPages={4}
        totalItems={80}
        onPrev={onPrev}
        onNext={onNext}
      />,
    )

    expect(screen.getByText('2 / 4')).toBeInTheDocument()
    expect(screen.getByText('· 80')).toBeInTheDocument()
    expect(screen.getByText('· 80')).toHaveClass('text-fg-dim')

    fireEvent.click(screen.getByRole('button', { name: t('common.prev') }))
    fireEvent.click(screen.getByRole('button', { name: t('common.next') }))
    expect(onPrev).toHaveBeenCalledTimes(1)
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('keeps Next enabled when hasMore is true and shows loading state while loadingMore', () => {
    const onNext = vi.fn()
    const { rerender } = render(
      <PaginationBar
        page={0}
        totalPages={1}
        hasMore
        onPrev={vi.fn()}
        onNext={onNext}
      />,
    )

    expect(screen.getByText('1 / 1+')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('common.prev') })).toBeDisabled()
    const nextBtn = screen.getByRole('button', { name: t('common.next') })
    expect(nextBtn).toBeEnabled()
    fireEvent.click(nextBtn)
    expect(onNext).toHaveBeenCalledTimes(1)

    rerender(
      <PaginationBar
        page={0}
        totalPages={1}
        hasMore
        loadingMore
        onPrev={vi.fn()}
        onNext={onNext}
      />,
    )
    expect(screen.getByRole('button', { name: t('common.loading') })).toBeDisabled()
  })
})
