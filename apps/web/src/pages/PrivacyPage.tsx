import { Link } from 'react-router-dom'
import { PAGE_COLUMN } from '../components/Page'
import { PAGE_TITLE } from '../components/PageHeader'
import { SkipLink } from '../components/SkipLink'
import { TopBar } from '../components/TopBar'
import { usePageTitle } from '../hooks/usePageTitle'
import { t } from '../i18n'

/**
 * Public privacy policy. It sits outside the auth gate and never calls the API:
 * the page describes the data the rest of the application actually stores.
 */
export default function PrivacyPage() {
  usePageTitle('privacy.title')
  return (
    <div className="min-h-screen bg-ground text-fg flex flex-col">
      <SkipLink />
      <TopBar title={t('privacy.title')} backTo="/" />
      <main id="main" className={`flex-1 ${PAGE_COLUMN} pt-4 pb-[calc(3rem+env(safe-area-inset-bottom))]`}>
        <article>
          <h1 className={PAGE_TITLE}>{t('privacy.title')}</h1>
          <p className="mt-1 font-mono text-xs text-fg-dim tabular-nums">{t('privacy.updated')}</p>

        {/* mt-6, not a section gap: the intro paragraph hangs off the title. */}
        <p className="mt-6 text-sm leading-relaxed text-fg-dim">{t('privacy.intro')}</p>

        <h2 className="mt-8 text-sm font-semibold text-fg">{t('privacy.data.heading')}</h2>
        <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-fg-dim">
          <li>{t('privacy.data.account')}</li>
          <li>{t('privacy.data.community')}</li>
          <li>{t('privacy.data.sessions')}</li>
          <li>{t('privacy.data.ratings')}</li>
          <li>{t('privacy.data.audit')}</li>
          <li>{t('privacy.data.logs')}</li>
        </ul>

        <h2 className="mt-8 text-sm font-semibold text-fg">{t('privacy.why.heading')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-dim">{t('privacy.why.body')}</p>

        <h2 className="mt-8 text-sm font-semibold text-fg">{t('privacy.where.heading')}</h2>
        <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-fg-dim">
          <li>{t('privacy.where.database')}</li>
          <li>{t('privacy.where.web')}</li>
          <li>{t('privacy.where.dns')}</li>
          <li>{t('privacy.where.google')}</li>
          <li>{t('privacy.where.api')}</li>
        </ul>

        <h2 className="mt-8 text-sm font-semibold text-fg">{t('privacy.cookies.heading')}</h2>
        <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-fg-dim">
          <li>{t('privacy.cookies.session')}</li>
          <li>{t('privacy.cookies.flow')}</li>
          <li>{t('privacy.cookies.local')}</li>
          <li>{t('privacy.cookies.offline')}</li>
          <li>{t('privacy.cookies.thirdParty')}</li>
        </ul>

        <h2 className="mt-8 text-sm font-semibold text-fg">{t('privacy.share.heading')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-dim">{t('privacy.share.body')}</p>

        <h2 className="mt-8 text-sm font-semibold text-fg">{t('privacy.retention.heading')}</h2>
        <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-fg-dim">
          <li>{t('privacy.retention.sessions')}</li>
          <li>{t('privacy.retention.temporary')}</li>
          <li>{t('privacy.retention.audit')}</li>
          <li>{t('privacy.retention.history')}</li>
          <li>{t('privacy.retention.logs')}</li>
        </ul>
        <p className="mt-3 text-sm leading-relaxed text-fg-dim">{t('privacy.deletion.body')}</p>

        <h2 className="mt-8 text-sm font-semibold text-fg">{t('privacy.contact.heading')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-dim">
          {t('privacy.contact.body')}{' '}
          <a
            href="mailto:hello@qouver.com"
            className="rounded-sm text-accent underline underline-offset-2 hover:opacity-90 focus-ring"
          >
            {t('privacy.contact.email')}
          </a>
          .
        </p>

        <h2 className="mt-8 text-sm font-semibold text-fg">{t('privacy.changes.heading')}</h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-dim">{t('privacy.changes.body')}</p>

        <Link
          to="/"
          className="mt-8 inline-flex min-h-11 items-center rounded-xl text-sm text-accent hover:underline focus-ring"
        >
          {t('privacy.back')}
        </Link>
        </article>
      </main>
    </div>
  )
}