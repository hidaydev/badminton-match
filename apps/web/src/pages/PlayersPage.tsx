import { useEffect, useId, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useMembership } from '../community/membership'
import { t } from '../i18n'
import { TIERS } from '../players/api'
import { createPlayer } from '../players/api'
import { usePlayers } from '../players/hooks'
import { describePlayerError, parseAliases } from '../players/text'
import { settled } from '../api/settled'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Chip } from '../components/Chip'
import { CollapsiblePanel } from '../components/CollapsiblePanel'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { EmptyState } from '../components/EmptyState'
import { ErrorText } from '../components/ErrorText'
import { Field, Input, SearchInput, Select } from '../components/Field'
import { LoadingState } from '../components/LoadingState'
import { PageHeader } from '../components/PageHeader'
import { PaginationBar } from '../components/PaginationBar'
import Icon from '../components/Icon'
import { TierBadge } from '../components/TierBadge'

/** A search fires after this pause, so typing a name is one request. */
const SEARCH_DEBOUNCE_MS = 300
/** Divides `PLAYER_PAGE` (50) evenly into 2 client pages per server cursor fetch. */
const PLAYERS_PER_PAGE = 25

export default function PlayersPage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const { can } = useMembership(slug)
  const canManage = can('player.manage')

  // The search lives in the URL so a filtered list can be linked to or
  // reloaded, and so the browser's back button undoes a search.
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') ?? ''
  const [draft, setDraft] = useState(query)
  const [draftOf, setDraftOf] = useState(query)
  const [claimFilter, setClaimFilter] = useState<'all' | 'claimed' | 'unclaimed'>('all')
  const [page, setPage] = useState(0)
  const [pendingNext, setPendingNext] = useState(false)

  const addPanel = useRef<HTMLDetailsElement>(null)
  const listTopRef = useRef<HTMLDivElement>(null)
  const searchId = useId()

  if (draftOf !== query) {
    setDraftOf(query)
    setDraft(query)
    setPage(0)
    setPendingNext(false)
  }

  useEffect(() => {
    const next = draft.trim()
    if (next === query) return
    const timer = window.setTimeout(() => {
      setSearchParams(next === '' ? {} : { q: next }, { replace: true })
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [draft, query, setSearchParams])

  const { items, loading, loadingMore, error, hasMore, loadMore, reload } = usePlayers(
    slug === '' ? null : slug,
    query,
  )

  const filteredItems = items === null
    ? null
    : claimFilter === 'all'
      ? items
      : items.filter((p) => (claimFilter === 'claimed' ? p.userId !== null : p.userId === null))
  const claimedCount = items ? items.filter((p) => p.userId !== null).length : 0
  const unclaimedCount = items ? items.length - claimedCount : 0
  const totalLoaded = filteredItems?.length ?? 0
  const totalPages = Math.max(1, Math.ceil(totalLoaded / PLAYERS_PER_PAGE))
  const safePage = Math.min(page, totalPages - 1)

  // When Next triggered a server cursor fetch, advance as soon as the new page arrives,
  // or clear the pending flag if the cursor ran out or errored.
  if (pendingNext) {
    if (error !== null || (!loadingMore && !hasMore)) {
      setPendingNext(false)
    } else if (!loadingMore && safePage < totalPages - 1) {
      setPendingNext(false)
      setPage(safePage + 1)
    }
  }

  const selectClaimFilter = (next: 'all' | 'claimed' | 'unclaimed') => {
    setClaimFilter(next)
    setPage(0)
    setPendingNext(false)
  }

  const pageItems = filteredItems === null
    ? null
    : filteredItems.slice(safePage * PLAYERS_PER_PAGE, (safePage + 1) * PLAYERS_PER_PAGE)

  const scrollListTop = () => {
    if (typeof listTopRef.current?.scrollIntoView === 'function') {
      listTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }

  const handlePrev = () => {
    setPendingNext(false)
    setPage(Math.max(0, safePage - 1))
    scrollListTop()
  }

  const handleNext = () => {
    if (safePage < totalPages - 1) {
      setPage(safePage + 1)
      scrollListTop()
    } else if (hasMore && !loadingMore) {
      setPendingNext(true)
      loadMore()
    }
  }

  const [name, setName] = useState('')
  const [gender, setGender] = useState<'M' | 'F'>('M')
  const [tier, setTier] = useState('')
  const [aliases, setAliases] = useState('')
  const queryClient = useQueryClient()
  const addAction = useAsyncAction(
    async () => {
      await createPlayer(slug, {
        name: name.trim(),
        gender,
        ...(tier === '' ? {} : { tier }),
        ...(parseAliases(aliases).length === 0 ? {} : { aliases: parseAliases(aliases) }),
      })
      setName('')
      setAliases('')
      reload()
      // The session wizard reads the legacy roster under [slug, 'players'] (legacy/queries/keys), which the list reload does not touch.
      settled(queryClient.invalidateQueries({ queryKey: [slug, 'players'] }))
    },
    { describeError: describePlayerError },
  )
  const { busy } = addAction
  const formError = addAction.error

  const add = async () => {
    if (slug === '' || name.trim() === '') return
    await addAction.run()
  }

  return (
    <section className="flex flex-col gap-4">
      <PageHeader title={t('players.title')} subtitle={t('players.subtitle')} />

      {/* Search bar + claim filter chips (FigCraft 04.4) */}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const next = draft.trim()
          setSearchParams(next === '' ? {} : { q: next }, { replace: true })
        }}
      >
        <label htmlFor={searchId} className="sr-only">
          {t('players.search')}
        </label>
        <SearchInput
          id={searchId}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('players.search.placeholder')}
        />
      </form>

      {items !== null && items.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip size="sm" variant="pill" selected={claimFilter === 'all'} onClick={() => selectClaimFilter('all')}>
            <span>{t('players.filter.all')}</span>
            <span className="font-mono text-2xs opacity-75 tabular-nums">{items.length}</span>
          </Chip>
          <Chip size="sm" variant="pill" selected={claimFilter === 'claimed'} onClick={() => selectClaimFilter('claimed')}>
            <span>{t('players.filter.claimed')}</span>
            <span className="font-mono text-2xs opacity-75 tabular-nums">{claimedCount}</span>
          </Chip>
          <Chip size="sm" variant="pill" selected={claimFilter === 'unclaimed'} onClick={() => selectClaimFilter('unclaimed')}>
            <span>{t('players.filter.unclaimed')}</span>
            <span className="font-mono text-2xs opacity-75 tabular-nums">{unclaimedCount}</span>
          </Chip>
        </div>
      )}

      {/* Add player — placed ABOVE the roster so admins never scroll past 169 rows */}
      {canManage && (
        <CollapsiblePanel
          ref={addPanel}
          id="players-add"
          className="scroll-mt-20"
          title={t('players.add')}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault()
              await add()
            }}
          >
            {formError !== null && (
              <ErrorText className="mb-2">{formError}</ErrorText>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('players.add.name')}>
                <Input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  maxLength={80}
                />
              </Field>
              <Field label={t('players.add.gender')}>
                <Select
                  value={gender}
                  onChange={(event) => setGender(event.target.value === 'F' ? 'F' : 'M')}
                >
                  <option value="M">{t('player.gender.male')}</option>
                  <option value="F">{t('player.gender.female')}</option>
                </Select>
              </Field>
              <Field label={t('players.add.tier')}>
                <Select value={tier} onChange={(event) => setTier(event.target.value)}>
                  <option value="">{t('players.tier.none')}</option>
                  {TIERS.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={t('players.add.aliases')}>
                <Input
                  value={aliases}
                  onChange={(event) => setAliases(event.target.value)}
                  aria-describedby="players-aliases-hint"
                />
              </Field>
            </div>
            <p id="players-aliases-hint" className="mt-2 text-xs text-fg-dim">
              {t('players.add.aliasesHint')}
            </p>
            <Button
              type="submit"
              className="mt-3"
              disabled={busy || name.trim() === ''}
              loading={busy}
            >
              {t('players.add.submit')}
            </Button>
          </form>
        </CollapsiblePanel>
      )}

      {loading && <LoadingState label={t('app.loading')} rows={1} />}
      {error !== null && (
        <div className="flex items-center gap-3">
          <ErrorText>{t('players.error.load')}</ErrorText>
          <Button variant="ghost" size="sm" onClick={reload}>
            {t('legacy.retry')}
          </Button>
        </div>
      )}
      {filteredItems !== null && filteredItems.length === 0 && (
        <Card radius="xl">
          {items !== null && items.length === 0 ? (
            <EmptyState
              title={t('players.empty')}
              description={
                query !== '' || canManage
                  ? query === ''
                    ? t('players.empty.hint')
                    : t('players.empty.hintQuery', { query })
                  : undefined
              }
              action={
                query !== '' ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setDraft('')
                      setSearchParams({}, { replace: true })
                    }}
                  >
                    {t('players.empty.clear')}
                  </Button>
                ) : canManage ? (
                  <Button
                    onClick={() => {
                      if (addPanel.current !== null) {
                        addPanel.current.open = true
                        if (typeof addPanel.current.scrollIntoView === 'function') {
                          addPanel.current.scrollIntoView()
                        }
                      }
                    }}
                  >
                    {t('players.add')}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <EmptyState
              title={t('players.empty.filter')}
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {hasMore && (
                    <Button
                      variant="secondary"
                      disabled={loadingMore}
                      loading={loadingMore}
                      onClick={loadMore}
                    >
                      {loadingMore ? t('players.loadingMore') : t('players.loadMore')}
                    </Button>
                  )}
                  <Button variant="secondary" onClick={() => selectClaimFilter('all')}>
                    {t('players.filter.showAll')}
                  </Button>
                </div>
              }
            />
          )}
        </Card>
      )}

      {pageItems !== null && pageItems.length > 0 && (
        <div ref={listTopRef} className="flex flex-col gap-3 scroll-mt-20">
          <Card variant="flush" radius="xl">
            <ul className="divide-y divide-border-subtle">
              {pageItems.map((player) => (
                <li key={player.id}>
                  <Link
                    to={`/c/${encodeURIComponent(slug)}/players/${encodeURIComponent(player.id)}`}
                    className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-elevated/60 active:bg-elevated focus-ring"
                  >
                    <span className="min-w-0 flex flex-col gap-0.5">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="min-w-0 break-words text-sm font-medium text-fg">
                          {player.name}
                        </span>
                        {player.tier && (
                          <span className="shrink-0">
                            <TierBadge tier={player.tier} size="sm" />
                          </span>
                        )}
                      </span>
                      {player.aliases && player.aliases.length > 0 && (
                        <span className="line-clamp-2 break-words text-2xs text-fg-dim">
                          {player.aliases.join(', ')}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 flex items-center gap-2">
                      <span className={`rounded-lg px-2 py-0.5 text-2xs font-medium ${
                        player.userId === null
                          ? 'bg-elevated text-fg-dim'
                          : 'bg-success/15 text-success'
                      }`}>
                        {player.userId === null
                          ? t('players.unclaimed')
                          : t('players.claimed')}
                      </span>
                      <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            totalItems={totalLoaded}
            hasMore={hasMore}
            loadingMore={loadingMore}
            onPrev={handlePrev}
            onNext={handleNext}
          />
        </div>
      )}
    </section>
  )
}
