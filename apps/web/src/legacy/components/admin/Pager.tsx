// src/components/admin/Pager.tsx: the pagination control for the admin pages.
import { useEffect } from 'react'
import { PAGE_SIZE_DEFAULT, PaginationBar } from '../../../components/PaginationBar'

export const ADMIN_PAGE_SIZE = PAGE_SIZE_DEFAULT

interface PagerProps {
  page: number
  total: number
  onPage: (p: number) => void
}

export default function Pager({ page, total, onPage }: PagerProps) {
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE))
  const safePage = Math.min(page, pages - 1)

  // Clamp page when total shrinks (e.g. last item deleted on last page)
  useEffect(() => {
    if (page > pages - 1) {
      onPage(Math.max(0, pages - 1))
    }
  }, [page, pages, onPage])

  return (
    <PaginationBar
      page={safePage}
      totalPages={pages}
      totalItems={total}
      onPrev={() => onPage(Math.max(0, safePage - 1))}
      onNext={() => onPage(Math.min(pages - 1, safePage + 1))}
    />
  )
}
