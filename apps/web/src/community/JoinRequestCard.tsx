import { useState } from 'react'
import { t } from '../i18n'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { ErrorText } from '../components/ErrorText'
import { Field, Input } from '../components/Field'
import { requestToJoin } from './api'

export function JoinRequestCard({
  slug,
  onSlugChange,
}: {
  slug: string
  onSlugChange: (value: string) => void
}) {
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    const value = slug.trim().toLowerCase()
    if (value === '') {
      setError(t('join.missing'))
      return
    }
    setSending(true)
    setError(null)
    try {
      await requestToJoin(value)
      setSent(true)
    } catch {
      setError(t('join.failed'))
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="px-1">
        <h2 className="text-xs font-medium text-fg-dim">{t('join.title')}</h2>
        <p className="mt-0.5 text-2xs text-fg-dim">{t('join.hint')}</p>
      </div>
      <Card padding="md" radius="xl">
        <form
          className="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault()
            await submit()
          }}
        >
          <Field label={t('join.slug')}>
            <Input
              id="join-slug"
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={t('join.placeholder')}
              value={slug}
              disabled={sending}
              onChange={(event) => {
                onSlugChange(event.target.value)
                setSent(false)
                setError(null)
              }}
            />
          </Field>
          <Button type="submit" className="w-full" disabled={sending}>
            {sending ? t('join.sending') : t('join.submit')}
          </Button>
        </form>
        {sent && (
          <p role="status" className="mt-3 text-sm text-fg">
            {t('join.sent')}
          </p>
        )}
        {error !== null && (
          <ErrorText className="mt-3">{error}</ErrorText>
        )}
      </Card>
    </section>
  )
}
