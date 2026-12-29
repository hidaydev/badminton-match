import { useState } from 'react'
import { t } from '../i18n'
import { Card } from '../components/Card'
import Icon from '../components/Icon'
import { useAsyncEffect } from '../hooks/useAsyncEffect'
import { listDirectory } from './api'
import type { DirectoryEntry } from './api'

export function DirectoryList({ onPick }: { onPick: (slug: string) => void }) {
  const [items, setItems] = useState<DirectoryEntry[]>([])

  useAsyncEffect((scope) => {
    listDirectory()
      .then((rows) => {
        if (scope.live) setItems(rows)
      })
      .catch(() => {
        if (scope.live) setItems([])
      })
  }, [])

  // An optional list: it draws nothing while it loads, when it is empty and when
  // the request fails. No message and no retry (docs/design-system.md, Optional
  // lists).
  if (items.length === 0) return null

  return (
    <section className="flex flex-col gap-2">
      <div className="px-1">
        <h2 className="text-xs font-medium text-fg-dim">{t('directory.title')}</h2>
        <p className="mt-0.5 text-2xs text-fg-dim">{t('directory.hint')}</p>
      </div>
      <Card variant="flush" radius="xl">
        <ul className="divide-y divide-border-subtle">
          {items.map((entry) => (
            <li key={entry.slug}>
              <button
                type="button"
                onClick={() => onPick(entry.slug)}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-elevated/60 active:bg-elevated focus-ring"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-fg">{entry.name}</span>
                  <span className="mt-0.5 block font-mono text-2xs text-fg-dim">{entry.slug}</span>
                </span>
                <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  )
}
