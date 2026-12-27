import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { t } from '../i18n'
import { Card } from '../components/Card'
import Icon from '../components/Icon'
import { PageHeader } from '../components/PageHeader'
import { PAGE_COLUMN } from '../components/Page'
import { SkipLink } from '../components/SkipLink'
import { TopBar } from '../components/TopBar'
import { usePageTitle } from '../hooks/usePageTitle'
import { useCommunity } from './CommunityContext'
import { DirectoryList } from './DirectoryList'
import { JoinRequestCard } from './JoinRequestCard'

const ROLE_KEY = {
  admin: 'role.admin',
  host: 'role.host',
  member: 'role.member',
} as const

export default function DirectoryPage() {
  const { current, memberships } = useCommunity()
  const [slug, setSlug] = useState('')
  const navigate = useNavigate()
  usePageTitle('directory.page.title')

  return (
    <div className="min-h-screen bg-ground text-fg flex flex-col">
      <SkipLink />
      {/* The PageHeader below carries the title; the top bar is back-only so the
          same words do not appear twice on one screen. */}
      <TopBar onBack={() => (window.history.length <= 1 ? navigate('/') : navigate(-1))} />
      <main
        id="main"
        className={`flex-1 ${PAGE_COLUMN} flex flex-col gap-4 pt-4 pb-[calc(3rem+env(safe-area-inset-bottom))]`}
      >
        <PageHeader title={t('directory.page.title')} subtitle={t('directory.page.subtitle')} />

        {/* FigCraft 03.2: Your communities grouped hairline card */}
        {memberships.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="text-xs font-medium text-fg-dim px-1">{t('directory.yours')}</h2>
            <Card variant="flush" radius="xl">
              <ul className="divide-y divide-border-subtle">
                {memberships.map((m) => (
                  <li key={m.id}>
                    <Link
                      to={`/c/${encodeURIComponent(m.slug)}`}
                      className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-elevated/60 active:bg-elevated focus-ring"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-fg">{m.name}</span>
                        <span className="mt-0.5 block truncate font-mono text-2xs text-fg-dim">{m.slug}</span>
                      </span>
                      <span className="shrink-0 flex items-center gap-2">
                        <span className="rounded-lg bg-success/15 px-2 py-0.5 text-2xs font-medium text-success">
                          {t(ROLE_KEY[m.role])}
                        </span>
                        <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        )}

        <DirectoryList onPick={setSlug} />
        <JoinRequestCard slug={slug} onSlugChange={setSlug} />

        {current !== null && (
          <p className="text-sm">
            <Link
              to={`/c/${encodeURIComponent(current.slug)}`}
              className="inline-flex min-h-11 items-center text-accent hover:underline focus-ring"
            >
              {t('directory.page.back', { name: current.name })}
            </Link>
          </p>
        )}
      </main>
    </div>
  )
}
