import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ButtonLink } from '../components/Button'
import { PAGE_COLUMN } from '../components/Page'
import { PageHeader } from '../components/PageHeader'
import { SkipLink } from '../components/SkipLink'
import { TopBar } from '../components/TopBar'
import { usePageTitle } from '../hooks/usePageTitle'
import { t } from '../i18n'

/**
 * The last route in each branch. It keeps the URL the caller typed: a stale or
 * mistyped deep link is reported instead of being replaced with the community
 * home, which would erase the history entry that produced it.
 */
export default function NotFoundPage() {
  usePageTitle('notFound.title')
  const { pathname } = useLocation()
  const { slug } = useParams<{ slug?: string }>()
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-ground text-fg flex flex-col">
      <SkipLink />
      <TopBar
        title={t('notFound.title')}
        onBack={() => (window.history.length <= 1 ? navigate('/') : navigate(-1))}
      />
      <main id="main" className={`flex-1 ${PAGE_COLUMN} pt-4 pb-[calc(3rem+env(safe-area-inset-bottom))]`}>
        <PageHeader title={t('notFound.title')} subtitle={t('notFound.body', { path: pathname })} />
        <div className="mt-4 flex flex-wrap gap-2">
          {slug !== undefined && (
            <ButtonLink to={`/c/${encodeURIComponent(slug)}`}>
              {t('notFound.communityHome')}
            </ButtonLink>
          )}
          <ButtonLink to="/" variant="secondary">
            {t('nav.home')}
          </ButtonLink>
        </div>
      </main>
    </div>
  )
}
