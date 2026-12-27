import { settled } from '../api/settled'
import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { listMembers } from '../community/adminApi'
import { communityTimeZone, useCommunityConfig } from '../community/useCommunityConfig'
import { useMembership } from '../community/membership'
import { useAsyncEffect } from '../hooks/useAsyncEffect'
import { t } from '../i18n'
import { TIERS } from '../players/api'
import {
  claimPlayer,
  decideClaim,
  deletePlayer,
  mergePlayers,
  releaseOwnClaim,
  updatePlayer,
} from '../players/api'
import type { PlayerClaim } from '../players/api'
import { usePlayerDetail, usePlayers } from '../players/hooks'
import { describePlayerError, parseAliases } from '../players/text'
import { formatInstantDate } from '../utils/day'
import { initials } from '../utils/initials'
import { Button, ButtonLink } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { Card } from '../components/Card'
import { ConfirmButton } from '../components/ConfirmButton'
import { CollapsiblePanel } from '../components/CollapsiblePanel'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { ErrorText } from '../components/ErrorText'
import { Field, Input, Select } from '../components/Field'
import { LoadingState } from '../components/LoadingState'
import { PageHeader } from '../components/PageHeader'
import { PAGE_SIZE_COMPACT, PaginationBar } from '../components/PaginationBar'
import { TierBadge } from '../components/TierBadge'

type Run = (action: () => Promise<unknown>) => Promise<void>

const CLAIM_STATUS_KEY = {
  pending: 'player.claim.status.pending',
  approved: 'player.claim.status.approved',
  rejected: 'player.claim.status.rejected',
  released: 'player.claim.status.released',
} as const

export default function PlayerDetailPage() {
  const { slug = '', playerId = '' } = useParams<{ slug: string; playerId: string }>()
  const { can } = useMembership(slug)
  const { user } = useAuth()
  const isAdmin = can('settings.edit')
  const canEdit = can('player.manage')

  const { player, claims, loading, error, claimsLoading, claimsError, reload } = usePlayerDetail(
    slug === '' ? null : slug,
    playerId === '' ? null : playerId,
  )
  // The claim history is a list of instants, so it is read in the community's
  // zone; the config also carries the formats, which the list screen reads.
  const { config } = useCommunityConfig(slug === '' ? null : slug)
  const timeZone = communityTimeZone(config)

  // A claim only carries the claimant's user id. Hosts and admins need a name
  // to decide it, so resolve the ids against the member list they may read;
  // the raw UUID is never rendered. Only fetch when some claim is not blank
  // and not the viewer's own.
  const [memberNames, setMemberNames] = useState<Record<string, string>>({})
  const claimsNeedingNames = (claims ?? []).some(
    (claim) => claim.userId !== '' && claim.userId !== user?.id,
  )
  useAsyncEffect((scope) => {
    if (!canEdit || slug === '' || !claimsNeedingNames) return
    listMembers(slug)
      .then((members) => {
        if (!scope.live) return
        setMemberNames(
          Object.fromEntries(members.map((member) => [member.userId, member.displayName])),
        )
      })
      // A failed lookup leaves the name unknown; it must not block the page.
      .catch(() => undefined)
  }, [canEdit, slug, claimsNeedingNames])
  // Merge needs somewhere to merge from; only an admin can ask for the list.
  const candidates = usePlayers(isAdmin ? slug : null, '')

  const action = useAsyncAction(
    async (write: () => Promise<unknown>) => {
      try {
        await write()
      } finally {
        // A refused write can still have closed the row (a second claim for the
        // same member), so refresh instead of leaving stale pending actions.
        reload()
      }
    },
    { describeError: describePlayerError },
  )
  const { busy } = action
  const actionError = action.error

  const run: Run = async (write) => {
    await action.run(write)
  }

  const mine = claims?.find(
    (claim) =>
      claim.userId === user?.id &&
      (claim.status === 'pending' || claim.status === 'approved'),
  )
  const linkedToMe = player !== null && user !== null && player.userId === user.id

  const claimantName = (claim: PlayerClaim): string => {
    // A blank id is the server hiding another member's claim from the reader.
    if (claim.userId === '') return t('playerAdmin.claims.other')
    if (user !== null && claim.userId === user.id) return user.displayName
    return memberNames[claim.userId] ?? t('playerAdmin.claims.unknown')
  }

  // The claim list is null while it loads or after it fails. Until it is known,
  // the page cannot tell whether the viewer already has a claim, so no claim
  // action is offered.
  const showClaimButton =
    player !== null &&
    claims !== null &&
    ((player.userId === null && mine === undefined && player.viewerOwnsPlayer !== true) ||
      linkedToMe)

  const [claimsPage, setClaimsPage] = useState(0)
  const [claimsKey, setClaimsKey] = useState(`${slug}:${playerId}`)
  const currentClaimsKey = `${slug}:${playerId}`
  if (claimsKey !== currentClaimsKey) {
    setClaimsKey(currentClaimsKey)
    setClaimsPage(0)
  }
  const claimsList = claims ?? []
  const claimsTotalPages = Math.max(1, Math.ceil(claimsList.length / PAGE_SIZE_COMPACT))
  if (claimsPage > claimsTotalPages - 1) {
    setClaimsPage(Math.max(0, claimsTotalPages - 1))
  }
  const safeClaimsPage = Math.min(claimsPage, claimsTotalPages - 1)
  const pageClaims = claimsList.slice(
    safeClaimsPage * PAGE_SIZE_COMPACT,
    (safeClaimsPage + 1) * PAGE_SIZE_COMPACT,
  )

  return (
    <section className="flex flex-col gap-4">
      {loading && <LoadingState label={t('app.loading')} rows={1} />}
      {error === 'notFound' && (
        <ErrorText>{t('playerAdmin.error.notFound')}</ErrorText>
      )}
      {error === 'failed' && (
        <div className="flex items-center gap-3">
          <ErrorText>{t('playerAdmin.error.load')}</ErrorText>
          <Button variant="ghost" size="sm" onClick={reload}>
            {t('legacy.retry')}
          </Button>
        </div>
      )}

      {player !== null && (
        <>
          {/* Identity: who this is, and the one action the viewer can take on it */}
          <Card padding="md" radius="xl" className="flex flex-col gap-3.5 border-border">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-elevated border border-border flex items-center justify-center font-mono text-sm font-bold text-fg shrink-0 tracking-wider">
                {initials(player.name)}
              </div>
              <div className="min-w-0 flex-1">
                <PageHeader
                  title={player.name}
                  subtitle={
                    <>
                      {!player.tier && `${t('players.tier.none')} · `}
                      {t(player.gender === 'F' ? 'player.gender.female' : 'player.gender.male')} ·{' '}
                      {player.userId === null ? t('players.unclaimed') : t('players.claimed')}
                    </>
                  }
                />
                {player.aliases !== undefined && player.aliases.length > 0 && (
                  <p className="mt-1 text-2xs font-mono text-fg-dim line-clamp-2 break-words">
                    {t('playerAdmin.aliases')}: {player.aliases.join(', ')}
                  </p>
                )}
              </div>
              {player.tier ? <TierBadge tier={player.tier} size="md" /> : null}
            </div>

            <div className={`grid gap-2 ${showClaimButton ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
              <ButtonLink
                to={`/c/${encodeURIComponent(slug)}/rankings/${encodeURIComponent(player.id)}`}
                variant="secondary"
                className="w-full inline-flex items-center justify-center"
              >
                {t('players.ratingLink')}
              </ButtonLink>

              {player.userId === null &&
                claims !== null &&
                mine === undefined &&
                player.viewerOwnsPlayer !== true && (
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={() => run(() => claimPlayer(slug, player.id))}
                >
                  {t('playerAdmin.claim')}
                </Button>
              )}
              {linkedToMe && (
                <Button
                  variant="secondary"
                  className="w-full"
                  disabled={busy}
                  onClick={() => run(() => releaseOwnClaim(slug, player.id))}
                >
                  {t('playerAdmin.release')}
                </Button>
              )}
            </div>
            {mine?.status === 'pending' && (
              <p role="status" className="text-xs text-fg-dim">
                {t('playerAdmin.claim.pending')}
              </p>
            )}
          </Card>

          {actionError !== null && (
            <ErrorText>{actionError}</ErrorText>
          )}

          {/* Manage: hosts edit the player here; the claim history is open to every viewer */}
          {canEdit && (
            <section aria-labelledby="player-manage-heading" className="flex flex-col gap-2">
              <h2 id="player-manage-heading" className="px-1 text-xs font-medium text-fg-dim">
                {t('playerAdmin.manage')}
              </h2>
              <EditPlayer
                key={`${player.id}:${player.updatedAt}`}
                slug={slug}
                player={player}
                busy={busy}
                onRun={run}
              />
            </section>
          )}

          <section aria-labelledby="player-claims-heading" className="flex flex-col gap-2">
            <h2 id="player-claims-heading" className="px-1 text-xs font-medium text-fg-dim">
              {t('playerAdmin.claims')}
            </h2>
            {claims === null && claimsLoading && (
              <LoadingState label={t('app.loading')} rows={1} />
            )}
            {claims === null && claimsError && (
              <div className="flex items-center gap-3">
                <ErrorText>{t('playerAdmin.claims.error')}</ErrorText>
                <Button variant="ghost" size="sm" onClick={reload}>
                  {t('legacy.retry')}
                </Button>
              </div>
            )}
            {claims !== null && claims.length === 0 && (
              <Card radius="xl">
                <EmptyState title={t('playerAdmin.claims.empty')} />
              </Card>
            )}
            {claims !== null && claims.length > 0 && (
              <>
                <Card variant="flush" radius="xl">
                  <ul className="divide-y divide-border-subtle">
                    {pageClaims.map((claim) => (
                      <ClaimRow
                        key={claim.id}
                        slug={slug}
                        playerId={player.id}
                        claim={claim}
                        claimant={claimantName(claim)}
                        admin={isAdmin}
                        own={claim.userId === user?.id}
                        busy={busy}
                        onRun={run}
                        timeZone={timeZone}
                      />
                    ))}
                  </ul>
                </Card>
                <PaginationBar
                  page={safeClaimsPage}
                  totalPages={claimsTotalPages}
                  totalItems={claimsList.length}
                  onPrev={() => setClaimsPage(Math.max(0, safeClaimsPage - 1))}
                  onNext={() => setClaimsPage(Math.min(claimsTotalPages - 1, safeClaimsPage + 1))}
                />
              </>
            )}
          </section>

          {/* Danger zone: merge and delete are set apart from everything above and below */}
          {isAdmin && (
            <section
              aria-labelledby="player-danger-heading"
              className="flex flex-col gap-2 rounded-xl border border-error/40 bg-error/5 p-4"
            >
              <div className="px-1">
                <h2 id="player-danger-heading" className="text-xs font-semibold text-error">
                  {t('playerAdmin.dangerZone')}
                </h2>
                <p className="mt-1 text-xs text-fg-dim">{t('playerAdmin.dangerZone.hint')}</p>
              </div>
              <MergePanel
                slug={slug}
                playerId={player.id}
                playerName={player.name}
                candidates={candidates.items ?? []}
                hasMore={candidates.hasMore}
                loadingMore={candidates.loadingMore}
                onLoadMore={candidates.loadMore}
                busy={busy}
                onRun={run}
              />
              <CollapsiblePanel title={t('playerAdmin.delete')}>
                <DeletePanel slug={slug} playerId={player.id} busy={busy} />
              </CollapsiblePanel>
            </section>
          )}
        </>
      )}
    </section>
  )
}

type EditProps = {
  slug: string
  player: { id: string; name: string; gender: 'M' | 'F'; tier: string | null; aliases?: string[] }
  busy: boolean
  onRun: Run
}

function EditPlayer({ slug, player, busy, onRun }: EditProps) {
  const initialAliases = (player.aliases ?? []).join(', ')
  const [name, setName] = useState(player.name)
  const [gender, setGender] = useState<'M' | 'F'>(player.gender)
  const [tier, setTier] = useState(player.tier ?? '')
  const [aliases, setAliases] = useState(initialAliases)
  const [aliasesTouched, setAliasesTouched] = useState(false)
  const [syncedId, setSyncedId] = useState(player.id)

  if (syncedId !== player.id) {
    setSyncedId(player.id)
    setName(player.name)
    setGender(player.gender)
    setTier(player.tier ?? '')
    setAliases(initialAliases)
    setAliasesTouched(false)
  }

  return (
    <CollapsiblePanel title={t('playerAdmin.edit')}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('players.add.name')}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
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
            onChange={(event) => {
              setAliases(event.target.value)
              setAliasesTouched(true)
            }}
            placeholder={t('playerAdmin.aliases.keep')}
          />
        </Field>
      </div>
      <Button
        className="mt-3"
        disabled={busy || name.trim() === ''}
        onClick={() =>
          onRun(() =>
            updatePlayer(slug, player.id, {
              name: name.trim(),
              gender,
              tier: tier === '' ? null : tier,
              // An untouched field keeps the aliases the server already has.
              ...(aliasesTouched ? { aliases: parseAliases(aliases) } : {}),
            }),
          )
        }
      >
        {t('playerAdmin.save')}
      </Button>
    </CollapsiblePanel>
  )
}

type ClaimRowProps = {
  slug: string
  playerId: string
  claim: PlayerClaim
  claimant: string
  admin: boolean
  own: boolean
  busy: boolean
  onRun: Run
  timeZone: string
}

function ClaimRow({
  slug,
  playerId,
  claim,
  claimant,
  admin,
  own,
  busy,
  onRun,
  timeZone,
}: ClaimRowProps) {
  const [reason, setReason] = useState('')

  return (
    <li className="px-4 py-3">
      <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-fg">
        <span className="text-sm font-medium text-fg">{claimant}</span>
        <span className={`text-xs ${claim.status === 'pending' ? 'text-info' : 'text-fg-dim'}`}>
          {t(CLAIM_STATUS_KEY[claim.status])}
        </span>
      </p>
      <p className="mt-1 font-mono text-2xs text-fg-dim tabular-nums">{formatInstantDate(claim.createdAt, timeZone)}</p>
      {claim.reason !== '' && claim.reason.trim().toLowerCase() !== claim.status.toLowerCase() && (
        <p className="mt-1 text-xs text-fg-dim">{claim.reason}</p>
      )}

      {admin && !own && claim.status === 'pending' && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            disabled={busy}
            onClick={() =>
              onRun(() => decideClaim(slug, playerId, claim.id, { decision: 'approve' }))
            }
          >
            {t('playerAdmin.decide.approve')}
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              onRun(() => decideClaim(slug, playerId, claim.id, { decision: 'reject' }))
            }
          >
            {t('playerAdmin.decide.reject')}
          </Button>
        </div>
      )}

      {admin && !own && claim.status === 'approved' && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <Field label={t('playerAdmin.decide.reason')} className="min-w-0 flex-1">
            <Input value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
          <Button
            variant="danger"
            disabled={busy || reason.trim() === ''}
            onClick={() =>
              onRun(() =>
                decideClaim(slug, playerId, claim.id, {
                  action: 'release',
                  reason: reason.trim(),
                }),
              )
            }
          >
            {t('playerAdmin.decide.release')}
          </Button>
        </div>
      )}
    </li>
  )
}

type MergeProps = {
  slug: string
  playerId: string
  playerName: string
  candidates: { id: string; name: string }[]
  hasMore: boolean
  loadingMore: boolean
  onLoadMore: () => void
  busy: boolean
  onRun: Run
}

function MergePanel({
  slug,
  playerId,
  playerName,
  candidates,
  hasMore,
  loadingMore,
  onLoadMore,
  busy,
  onRun,
}: MergeProps) {
  const [source, setSource] = useState('')
  const others = candidates.filter((candidate) => candidate.id !== playerId)

  return (
    <CollapsiblePanel title={t('playerAdmin.merge')} hint={t('playerAdmin.merge.hint')}>
      <div className="flex flex-wrap items-end gap-2">
        <Field label={t('playerAdmin.merge.source')} className="min-w-0 flex-1">
          <Select value={source} onChange={(event) => setSource(event.target.value)}>
            <option value="">{t('playerAdmin.merge.pick')}</option>
            {others.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name}
              </option>
            ))}
          </Select>
        </Field>
        <ConfirmButton
          variant="secondary"
          confirmLabel={t('playerAdmin.merge.confirm', {
            source: others.find((candidate) => candidate.id === source)?.name ?? source,
            target: playerName,
          })}
          disabled={busy || source === ''}
          onConfirm={() => onRun(() => mergePlayers(slug, playerId, source))}
        >
          {t('playerAdmin.merge.submit')}
        </ConfirmButton>
      </div>
      {hasMore && (
        <Button
          variant="secondary"
          className="mt-2"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? t('players.loadingMore') : t('players.loadMore')}
        </Button>
      )}
    </CollapsiblePanel>
  )
}

export function DeletePanel({
  slug,
  playerId,
  busy,
}: {
  slug: string
  playerId: string
  busy: boolean
}) {
  const navigate = useNavigate()
  const [armed, setArmed] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A second tap can arrive before the disabled state is on screen, so the
  // guard is a ref that is already set when the first request starts.
  const inFlight = useRef(false)

  if (!armed) {
    return (
      <Button
        variant="danger"
        className="w-full"
        disabled={busy}
        onClick={() => setArmed(true)}
      >
        {t('playerAdmin.delete')}
      </Button>
    )
  }

  const remove = async () => {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setError(null)
    try {
      await deletePlayer(slug, playerId)
      // The page it would reload is gone, so the list is the way back. The
      // panel deliberately stays pending: the row no longer exists and a
      // second request would only report a 404 for the delete that worked.
      settled(
        Promise.resolve(navigate(`/c/${encodeURIComponent(slug)}/players`)),
        'players list navigation failed',
      )
    } catch (problem) {
      setError(describePlayerError(problem))
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <Card role="group" aria-label={t('playerAdmin.delete')} padding="md" radius="xl">
      <p className="text-sm text-fg-dim">{t('playerAdmin.delete.confirm')}</p>
      {error !== null && (
        <ErrorText className="mt-2">{error}</ErrorText>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="danger"
          disabled={busy || pending}
          loading={pending}
          onClick={() => remove()}
        >
          {pending ? t('playerAdmin.delete.pending') : t('playerAdmin.delete.confirmAction')}
        </Button>
        <Button
          variant="secondary"
          disabled={busy || pending}
          onClick={() => setArmed(false)}
        >
          {t('playerAdmin.delete.cancel')}
        </Button>
      </div>
    </Card>
  )
}
