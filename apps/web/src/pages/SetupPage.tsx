import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError } from '../auth/api'
import type { CommunityRole } from '../auth/api'
import { useAuth } from '../auth/AuthContext'
import { t } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { CollapsiblePanel } from '../components/CollapsiblePanel'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { ErrorText } from '../components/ErrorText'
import { Field, Input } from '../components/Field'
import { PageHeader } from '../components/PageHeader'
import { SkipLink } from '../components/SkipLink'
import { TopBar } from '../components/TopBar'
import { usePageTitle } from '../hooks/usePageTitle'
import { createCommunity } from '../community/ownerApi'
import type { CreatedCommunity } from '../community/ownerApi'
import Icon from '../components/Icon'
import { PAGE_COLUMN } from '../components/Page'

const ROLE_LABEL: Record<CommunityRole, MessageKey> = {
  admin: 'role.admin',
  host: 'role.host',
  member: 'role.member',
}

function describe(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return t('setup.error.forbidden')
    if (error.status === 409) return t('setup.error.slugTaken')
    if (error.status === 400) return t('setup.error.invalid')
  }
  return t('setup.error.failed')
}

/** Platform owner: open a new community and see the ones this account is in. */
export default function SetupPage() {
  usePageTitle('setup.title')
  const { user, memberships } = useAuth()
  const navigate = useNavigate()
  const [slug, setSlug] = useState('')
  const [name, setName] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [timezone, setTimezone] = useState('')
  const [created, setCreated] = useState<CreatedCommunity | null>(null)

  const submitAction = useAsyncAction(
    async () => {
      setCreated(null)
      const community = await createCommunity({
        slug: slug.trim(),
        name: name.trim(),
        adminEmail: adminEmail.trim(),
        ...(timezone.trim() === '' ? {} : { timezone: timezone.trim() }),
      })
      setCreated(community)
      setSlug('')
      setName('')
      setAdminEmail('')
      setTimezone('')
    },
    { describeError: describe },
  )
  const { busy } = submitAction
  const error = submitAction.error

  const submit = async () => {
    await submitAction.run()
  }

  return (
    <div className="min-h-screen bg-ground text-fg flex flex-col">
      <SkipLink />
      <TopBar
        title={t('setup.title')}
        onBack={() => (window.history.length <= 1 ? navigate('/') : navigate(-1))}
      />
      <main id="main" className={`flex-1 ${PAGE_COLUMN} flex flex-col gap-4 pt-4 pb-[calc(3rem+env(safe-area-inset-bottom))]`}>
      <PageHeader title={t('setup.title')} subtitle={t('setup.subtitle')} />

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-medium text-fg-dim">{t('setup.mine')}</h2>
          <span className="text-2xs font-mono text-fg-dim tabular-nums">{memberships.length}</span>
        </div>
        {memberships.length === 0 ? (
          <Card radius="xl">
            <EmptyState title={t('setup.mine.empty')} />
          </Card>
        ) : (
          <Card variant="flush" radius="xl">
            <ul className="divide-y divide-border-subtle">
              {memberships.map((membership) => (
                <li key={membership.id}>
                  <Link
                    to={`/c/${encodeURIComponent(membership.slug)}`}
                    className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 hover:bg-elevated/60 transition-colors focus-ring"
                  >
                    <div className="min-w-0">
                      <span className="block truncate text-sm font-medium text-fg">{membership.name}</span>
                      <span className="block font-mono text-2xs text-fg-dim">{membership.slug}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="rounded-lg border border-border-subtle bg-elevated px-2 py-0.5 text-2xs font-medium text-fg-dim">
                        {t(ROLE_LABEL[membership.role])}
                      </span>
                      <Icon name="chevron-right" size={14} className="text-fg-dim" />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      {user?.platformOwner === true && (
        <CollapsiblePanel title={t('setup.create')}>
          <form
            className="flex flex-col gap-3"
            onSubmit={async (event) => {
              event.preventDefault()
              await submit()
            }}
          >
            {error !== null && (
              <ErrorText>{error}</ErrorText>
            )}
            {created !== null && (
              <p role="status" className="text-sm text-fg">
                {t('setup.created', { name: created.name })}
                <span className="mt-1 block text-xs text-fg-dim">{t('setup.created.hint')}</span>
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('setup.slug')}>
                <Input
                  required
                  value={slug}
                  onChange={(event) => setSlug(event.target.value)}
                  pattern="[a-z0-9-]{2,40}"
                  placeholder={t('setup.slug.placeholder')}
                />
              </Field>
              <Field label={t('setup.name')}>
                <Input
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </Field>
              <Field label={t('setup.adminEmail')}>
                <Input
                  required
                  type="email"
                  value={adminEmail}
                  onChange={(event) => setAdminEmail(event.target.value)}
                />
              </Field>
              <Field label={t('setup.timezone')}>
                <Input
                  value={timezone}
                  onChange={(event) => setTimezone(event.target.value)}
                  placeholder={t('setup.timezone.placeholder')}
                />
              </Field>
            </div>
            <p className="text-xs text-fg-dim">{t('setup.adminEmail.hint')}</p>
            <Button
              type="submit"
              className="self-start"
              loading={busy}
              disabled={slug.trim() === '' || name.trim() === '' || adminEmail.trim() === ''}
            >
              {t('setup.submit')}
            </Button>
          </form>
        </CollapsiblePanel>
      )}
    </main>
    </div>
  )
}
