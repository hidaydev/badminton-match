import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { settled } from '../api/settled'
import { ApiError } from '../auth/api'
import type { CommunityRole } from '../auth/api'
import { updateCommunityConfig } from '../community/api'
import type { CommunityConfig, CommunityConfigEntry, ScoringPreset } from '../community/api'
import { communityTimeZone, useCommunityConfig } from '../community/useCommunityConfig'
import {
  createInvite,
  decideJoinRequest,
  listJoinRequests,
  listMembers,
  listPendingClaims,
  removeMember,
  setMemberRole,
} from '../community/adminApi'
import type { Invite, JoinRequest, Member, PendingClaim } from '../community/adminApi'
import { useMembership } from '../community/membership'
import { useAsyncEffect } from '../hooks/useAsyncEffect'
import { decideClaim } from '../players/api'
import { t } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { formatInstantDate } from '../utils/day'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { CollapsiblePanel } from '../components/CollapsiblePanel'
import { useAsyncAction } from '../hooks/useAsyncAction'
import { Checkbox } from '../components/Checkbox'
import { ErrorText } from '../components/ErrorText'
import { Field, Input, Select } from '../components/Field'
import { LoadingState } from '../components/LoadingState'
import { PageHeader } from '../components/PageHeader'
import {
  PAGE_SIZE_COMPACT,
  PAGE_SIZE_DEFAULT,
  PaginationBar,
} from '../components/PaginationBar'

/**
 * A read failure, as opposed to a refused write. `describe` answers "that change
 * was not saved", which is wrong copy for a list that could not be read.
 */
function describeRead(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) return t('admin.error.forbidden')
  return t('admin.section.failed')
}

type Data = {
  slug: string
  members: Member[]
  requests: JoinRequest[]
  claims: PendingClaim[]
}

/**
 * Which of the three lists could not be read. Each section renders its own row,
 * so one refused read no longer blanks the rest of the screen — the invite area
 * in particular, whose token is shown exactly once.
 */
type SectionFailure = { members?: string; requests?: string; claims?: string }

type Loaded<T> = { ok: true; value: T } | { ok: false; message: string }

function outcome<T>(result: PromiseSettledResult<T>): Loaded<T> {
  if (result.status === 'fulfilled') return { ok: true, value: result.value }
  return { ok: false, message: describeRead(result.reason) }
}

function describe(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return t('admin.error.forbidden')
    if (error.status === 409) return t('admin.error.conflict')
    if (error.status === 400) return t('admin.error.invalid')
  }
  return t('admin.error.failed')
}

const ROLES: readonly CommunityRole[] = ['member', 'host', 'admin']

const ROLE_LABEL: Record<CommunityRole, MessageKey> = {
  admin: 'role.admin',
  host: 'role.host',
  member: 'role.member',
}

/** Everything an admin changes by hand: people, invites and the rating ledger. */
export default function SettingsPage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const { membership, can } = useMembership(slug)
  const queryClient = useQueryClient()

  // One config read for the whole screen: the settings block edits it and the
  // audit rows below render their instants in the community's zone.
  const { config, presets, loading: configLoading, error: configError } = useCommunityConfig(slug)
  const timeZone = communityTimeZone(config)
  const reloadConfig = useCallback(() => {
    settled(
      queryClient.refetchQueries({ queryKey: ['communityConfig', slug] }),
      'community config retry failed',
    )
  }, [queryClient, slug])

  const [data, setData] = useState<Data | null>(null)
  const [sectionFailures, setSectionFailures] = useState<SectionFailure>({})
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)

  useAsyncEffect((scope) => {
    if (slug === '') return
    // Three independent lists. `all` used to blank the whole screen on one
    // refused read, which also took the invite token area with it; `allSettled`
    // keeps the sections that answered and gives each failure its own row.
    Promise.allSettled([
      listMembers(slug),
      listJoinRequests(slug),
      listPendingClaims(slug),
    ]).then(([membersResult, requestsResult, claimsResult]) => {
      if (!scope.live) return
      const members = outcome(membersResult)
      const requests = outcome(requestsResult)
      const claims = outcome(claimsResult)
      setFailure(null)
      setSectionFailures({
        ...(members.ok ? {} : { members: members.message }),
        ...(requests.ok ? {} : { requests: requests.message }),
        ...(claims.ok ? {} : { claims: claims.message }),
      })
      setData({
        slug,
        members: members.ok ? members.value : [],
        requests: requests.ok ? requests.value : [],
        claims: claims.ok ? claims.value : [],
      })
    }).catch(() => {
      // `allSettled` only rejects if the array itself cannot be built, which
      // cannot happen here; the guard is for the lint rule, not a real path.
    })
  }, [slug, attempt])

  const reload = useCallback(() => setAttempt((count) => count + 1), [])

  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true)
    setFailure(null)
    try {
      await action()
      reload()
      return true
    } catch (problem) {
      setFailure({ key: slug, message: describe(problem) })
      return false
    } finally {
      setBusy(false)
    }
  }

  // The previous rows stay on screen while a reload runs: the invite token is
  // shown once, and unmounting the section would throw it away.
  const current = data !== null && data.slug === slug ? data : null
  const error = failure !== null && failure.key === slug ? failure.message : null
  const loading = slug !== '' && current === null && error === null
  const canEdit = can('settings.edit')

  /**
   * One row per list that could not be read, headed by the list it belongs to,
   * so the rest of the screen still works and the failure is still named.
   */
  const sectionError = (
    key: keyof SectionFailure,
    title: string,
  ) => {
    const message = sectionFailures[key]
    if (message === undefined) return null
    return (
      <section className="flex flex-col gap-2">
        <h2 className="text-xs font-medium text-fg-dim px-1">{title}</h2>
        <div className="flex items-center gap-3">
          <ErrorText>{message}</ErrorText>
          <Button variant="ghost" size="sm" onClick={reload}>
            {t('legacy.retry')}
          </Button>
        </div>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-4">
      <PageHeader title={t('admin.title')} subtitle={membership?.name ?? slug} />

      {loading && <LoadingState label={t('app.loading')} rows={1} />}
      {error !== null && (
        <ErrorText>{error}</ErrorText>
      )}
      {current !== null && (
        <div className="flex flex-col gap-4">
          {/* FigCraft 07.1: Priority order — actionable queues first, then Invites, then Members, then Config */}
          {canEdit && (sectionError('claims', t('admin.claims')) ?? (
            <PendingClaims
              key={`claims:${slug}`}
              slug={slug}
              claims={current.claims}
              onReload={reload}
              timeZone={timeZone}
            />
          ))}
          {sectionError('requests', t('admin.requests')) ?? (
            <JoinRequests
              key={`requests:${slug}`}
              slug={slug}
              requests={current.requests}
              busy={busy}
              onRun={run}
              timeZone={timeZone}
            />
          )}
          <Invites slug={slug} busy={busy} onRun={run} />
          {sectionError('members', t('admin.members')) ?? (
            <Members
              key={`members:${slug}`}
              slug={slug}
              members={current.members}
              busy={busy}
              onRun={run}
              timeZone={timeZone}
            />
          )}
          <CommunitySettings
            key={`config:${slug}`}
            slug={slug}
            canEdit={canEdit}
            config={config}
            presets={presets}
            loading={configLoading}
            error={configError}
            onRetry={reloadConfig}
          />
        </div>
      )}
    </section>
  )
}

type ConfigField = {
  key: string
  label: MessageKey
  kind: 'text' | 'number' | 'bool' | 'select'
}

/** The values a community may narrow by hand. */
const CONFIG_FIELDS: readonly ConfigField[] = [
  { key: 'community.default_timezone', label: 'community.setting.timezone', kind: 'text' },
  { key: 'community.invite_ttl_days', label: 'community.setting.inviteTtl', kind: 'number' },
  { key: 'community.directory_enabled', label: 'community.setting.directory', kind: 'bool' },
  { key: 'community.join_requests_enabled', label: 'community.setting.joinRequests', kind: 'bool' },
  { key: 'session.default_scoring_preset', label: 'community.setting.scoringPreset', kind: 'select' },
]

function asDraft(field: ConfigField, value: unknown): string | boolean {
  if (field.kind === 'bool') return value === true
  return value === undefined || value === null ? '' : String(value)
}

function fromDraft(field: ConfigField, raw: string | boolean | undefined): unknown {
  if (field.kind === 'bool') return raw === true
  if (field.kind === 'number') return Number(raw)
  return String(raw ?? '').trim()
}

/**
 * A switch the server says the community cannot turn on. The API decides this
 * per key (`widenable`), so the screen never hardcodes which flags are opt-in;
 * a response without the field counts as not widenable and fails safe.
 */
function pinnedByPlatform(
  field: ConfigField,
  entry: CommunityConfigEntry | undefined,
): boolean {
  return (
    field.kind === 'bool' &&
    entry !== undefined &&
    entry.source === 'platform' &&
    entry.value === false &&
    entry.widenable !== true
  )
}

/** The server explains a refused write in `detail`; show it when it is there. */
function describeSave(error: unknown): string {
  if (error instanceof ApiError && error.detail !== null) return error.detail
  return describe(error)
}

/**
 * The values an admin can narrow. The server rejects anything above the platform
 * value, so the screen shows the source of each one instead of pretending the
 * community owns it.
 */
function CommunitySettings({
  slug,
  canEdit,
  config,
  presets,
  loading,
  error,
  onRetry,
}: {
  slug: string
  canEdit: boolean
  config: CommunityConfig | null
  presets: ScoringPreset[]
  loading: boolean
  error: 'notFound' | 'failed' | null
  onRetry: () => void
}) {
  const [saved, setSaved] = useState<CommunityConfig | null>(null)
  const [edits, setEdits] = useState<Record<string, string | boolean>>({})
  const [message, setMessage] = useState<string | null>(null)
  const queryClient = useQueryClient()

  // Declared with the other hooks: the component returns early while loading.
  const save = useAsyncAction(
    async (patch: Record<string, unknown>) => {
      const updated = await updateCommunityConfig(slug, patch)
      setSaved(updated)
      setEdits({})
      // Other screens read the same cached config; drop it so they stop showing the old values.
      settled(
        queryClient.invalidateQueries({ queryKey: ['communityConfig', slug] }),
        'community config refresh failed',
      )
    },
    { describeError: describeSave, onError: setMessage },
  )
  const busy = save.busy

  if (loading && config === null) {
    return <LoadingState label={t('community.settings')} rows={2} />
  }
  if (error !== null && config === null) {
    return (
      <div className="flex items-center gap-3">
        <ErrorText>{t('community.error.load')}</ErrorText>
        <Button variant="ghost" size="sm" onClick={onRetry}>
          {t('legacy.retry')}
        </Button>
      </div>
    )
  }
  if (config === null) return null

  // A saved response replaces the loaded one; untouched fields still edit from
  // the server value, so the form never lags behind a write.
  const values = saved ?? config
  const fieldValue = (field: ConfigField): string | boolean =>
    field.key in edits ? edits[field.key] : asDraft(field, values[field.key]?.value)

  const submit = async () => {
    const patch: Record<string, unknown> = {}
    for (const field of CONFIG_FIELDS) {
      // A pinned switch is locked on screen; keeping it out of the body means
      // the form never asks the server for a write it has already refused.
      if (pinnedByPlatform(field, values[field.key])) continue
      const next = fromDraft(field, fieldValue(field))
      const current = values[field.key]?.value
      // A key the server did not report and an untouched empty draft are the
      // same state; sending "" would ask to clear a setting that was never set.
      if (current === undefined && next === '') continue
      if (JSON.stringify(next) !== JSON.stringify(current)) {
        patch[field.key] = next
      }
    }
    if (Object.keys(patch).length === 0) {
      setMessage(t('community.settings.saved'))
      return
    }
    setMessage(null)
    const ok = await save.run(patch)
    if (ok) setMessage(t('community.settings.saved'))
  }

  return (
    <CollapsiblePanel
      title={t('community.settings')}
      hint={t('community.settingsHint')}
    >
      <form
        className="space-y-3"
        onSubmit={async (event) => {
          event.preventDefault()
          await submit()
        }}
      >
        {CONFIG_FIELDS.map((field) => {
          const entry = values[field.key]
          const id = `config-${field.key}`
          const pinned = pinnedByPlatform(field, entry)
          const reasonId = `${id}-locked`
          return (
            <div
              key={field.key}
              className={
                field.kind === 'bool'
                  ? 'flex flex-wrap items-center justify-between gap-2'
                  : 'flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2'
              }
            >
              <span className="flex items-baseline gap-2">
                <label htmlFor={id} className="text-sm text-fg">
                  {t(field.label)}
                </label>
                {entry !== undefined && (
                  <span className="text-xs text-fg-dim">
                    {t(entry.source === 'community' ? 'community.source.community' : 'community.source.platform')}
                  </span>
                )}
              </span>
              {field.kind === 'bool' ? (
                <Checkbox
                  id={id}
                  checked={fieldValue(field) === true}
                  disabled={!canEdit || busy || pinned}
                  aria-describedby={pinned ? reasonId : undefined}
                  onChange={(event) => {
                    // Disabled in the DOM already; ignoring a synthetic change
                    // keeps the draft from disagreeing with the lock.
                    if (pinned) return
                    setEdits((current) => ({
                      ...current,
                      [field.key]: event.target.checked,
                    }))
                  }}
                />
              ) : field.kind === 'select' ? (
                <div className="w-full sm:w-40">
                  <Select
                    id={id}
                    value={String(fieldValue(field) ?? '')}
                    disabled={!canEdit || busy}
                    onChange={(event) =>
                      setEdits((current) => ({ ...current, [field.key]: event.target.value }))
                    }
                  >
                  {presets.map((preset) => (
                    <option key={preset.id} value={preset.id}>{preset.label}</option>
                  ))}
                    {presets.every((preset) => preset.id !== String(fieldValue(field))) && (
                      <option value={String(fieldValue(field) ?? '')}>
                        {String(fieldValue(field) ?? '')}
                      </option>
                    )}
                  </Select>
                </div>
              ) : (
                <div className="w-full sm:w-40">
                  <Input
                    id={id}
                    type={field.kind === 'number' ? 'number' : 'text'}
                    inputMode={field.kind === 'number' ? 'numeric' : undefined}
                    className={field.kind === 'number' ? 'font-mono tabular-nums' : undefined}
                    value={String(fieldValue(field) ?? '')}
                    disabled={!canEdit || busy}
                    onChange={(event) =>
                      setEdits((current) => ({ ...current, [field.key]: event.target.value }))
                    }
                  />
                </div>
              )}
              {pinned && (
                <p id={reasonId} className="w-full text-xs text-fg-dim">
                  {t('community.setting.lockedByPlatform')}
                </p>
              )}
            </div>
          )
        })}
        {canEdit && (
          // The save action is the form's one primary CTA: full width under the
          // last field on a phone, and the status line sits beneath it.
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={busy}
            >
              {t('community.settings.save')}
            </Button>
            <span role="status" aria-live="polite" className="text-xs text-fg-dim">
              {message ?? ''}
            </span>
          </div>
        )}
      </form>
    </CollapsiblePanel>
  )
}

type Run = (action: () => Promise<unknown>) => Promise<boolean>

const MEMBERS_PAGE_SIZE = PAGE_SIZE_DEFAULT

function Members({
  slug,
  members,
  busy,
  onRun,
  timeZone,
}: {
  slug: string
  members: Member[]
  busy: boolean
  onRun: Run
  timeZone: string
}) {
  const [page, setPage] = useState(0)
  const totalPages = Math.max(1, Math.ceil(members.length / MEMBERS_PAGE_SIZE))
  if (page > totalPages - 1) setPage(Math.max(0, totalPages - 1))
  const safePage = Math.min(page, totalPages - 1)
  const slice = members.slice(safePage * MEMBERS_PAGE_SIZE, (safePage + 1) * MEMBERS_PAGE_SIZE)

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs font-medium text-fg-dim">{t('admin.members')}</h2>
        <span className="text-xs font-mono text-fg-dim tabular-nums">{members.length}</span>
      </div>
      <Card variant="flush" radius="xl">
        <ul className="divide-y divide-border-subtle">
          {slice.map((member) => (
            <MemberRow
              key={member.userId}
              slug={slug}
              member={member}
              busy={busy}
              onRun={onRun}
              timeZone={timeZone}
            />
          ))}
        </ul>
      </Card>
      <PaginationBar
        page={safePage}
        totalPages={totalPages}
        totalItems={members.length}
        onPrev={() => setPage(Math.max(0, safePage - 1))}
        onNext={() => setPage(Math.min(totalPages - 1, safePage + 1))}
      />
    </section>
  )
}

function MemberRow({
  slug,
  member,
  busy,
  onRun,
  timeZone,
}: {
  slug: string
  member: Member
  busy: boolean
  onRun: Run
  timeZone: string
}) {
  const [confirming, setConfirming] = useState(false)

  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-fg">{member.displayName}</span>
          <span className="font-mono text-2xs text-fg-dim tabular-nums">
            {formatInstantDate(member.joinedAt, timeZone)}
          </span>
        </span>
        <span className="flex items-center gap-2">
          <label className="text-xs text-fg-dim">
            <span className="sr-only">{t('admin.members.role', { name: member.displayName })}</span>
            <Select
              value={member.role}
              disabled={busy}
              onChange={(event) =>
                onRun(() =>
                  setMemberRole(slug, member.userId, event.target.value as CommunityRole),
                )
              }
            >
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {t(ROLE_LABEL[role])}
                </option>
              ))}
            </Select>
          </label>
          {!confirming && (
            <Button
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              {t('admin.members.remove')}
            </Button>
          )}
        </span>
      </div>
      {confirming && (
        <div
          role="group"
          aria-label={t('admin.members.removeConfirm', { name: member.displayName })}
          className="mt-2.5 flex flex-wrap gap-2"
        >
          <Button
            variant="danger"
            size="sm"
            disabled={busy}
            onClick={() => onRun(() => removeMember(slug, member.userId))}
          >
            {t('admin.members.removeConfirmAction')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setConfirming(false)}
          >
            {t('admin.cancel')}
          </Button>
        </div>
      )}
    </li>
  )
}

function Invites({
  slug,
  busy,
  onRun,
}: {
  slug: string
  busy: boolean
  onRun: Run
}) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<CommunityRole>('member')
  const [invite, setInvite] = useState<Invite | null>(null)
  const [copied, setCopied] = useState(false)

  const inviteUrl = invite !== null ? `${window.location.origin}/invites/${invite.token}` : null

  return (
    <section className="flex flex-col gap-2">
      <div className="px-1">
        <h2 className="text-xs font-medium text-fg-dim">{t('admin.invites')}</h2>
        <p className="mt-0.5 text-2xs text-fg-dim">{t('admin.invites.hint')}</p>
      </div>
      <Card padding="md" radius="xl" className="flex flex-col gap-3">
        <form
          className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-end"
          onSubmit={async (event) => {
            event.preventDefault()
            if (email.trim() === '') return
            await onRun(async () => {
              const created = await createInvite(slug, email.trim(), role)
              setInvite(created)
              setCopied(false)
              setEmail('')
            })
          }}
        >
          <Field label={t('admin.invites.email')} className="min-w-0 flex-1">
            <Input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Field label={t('admin.invites.role')}>
            <Select
              value={role}
              onChange={(event) => setRole(event.target.value as CommunityRole)}
            >
              {ROLES.map((value) => (
                <option key={value} value={value}>
                  {t(ROLE_LABEL[value])}
                </option>
              ))}
            </Select>
          </Field>
          <Button
            type="submit"
            disabled={busy || email.trim() === ''}
          >
            {t('admin.invites.create')}
          </Button>
        </form>
        {invite !== null && inviteUrl !== null && (
          <div className="rounded-xl border border-border-subtle bg-elevated/40 p-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-fg">
                {t('admin.invites.created', { days: invite.expiresInDays })}
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  navigator.clipboard?.writeText(inviteUrl).then(() => setCopied(true)).catch(() => {})
                }}
              >
                {copied ? t('legacy.share.copied') : t('legacy.share.copy')}
              </Button>
              <span role="status" aria-live="polite" className="sr-only">
                {copied ? t('session.share.copied') : ''}
              </span>
            </div>
            <a
              href={`/invites/${encodeURIComponent(invite.token)}`}
              className="block min-h-11 break-all font-mono text-xs text-accent hover:underline focus-ring"
            >
              {inviteUrl}
            </a>
          </div>
        )}
      </Card>
    </section>
  )
}

function JoinRequests({
  slug,
  requests,
  busy,
  onRun,
  timeZone,
}: {
  slug: string
  requests: JoinRequest[]
  busy: boolean
  onRun: Run
  timeZone: string
}) {
  // A request joins as a member unless the admin says otherwise; the role is
  // sent with the approval, and the granted role is echoed back afterwards.
  const [roles, setRoles] = useState<Record<string, CommunityRole>>({})
  const [granted, setGranted] = useState<{ name: string; role: CommunityRole } | null>(
    null,
  )

  const approve = async (request: JoinRequest) => {
    const role = roles[request.id] ?? 'member'
    // A stale banner from an earlier approval must not sit beside a new error.
    setGranted(null)
    if (await onRun(() => decideJoinRequest(slug, request.id, 'approve', role))) {
      setGranted({ name: request.displayName, role })
    }
  }

  const [page, setPage] = useState(0)
  const totalPages = Math.max(1, Math.ceil(requests.length / PAGE_SIZE_COMPACT))
  if (page > totalPages - 1) setPage(Math.max(0, totalPages - 1))
  const safePage = Math.min(page, totalPages - 1)
  const pageItems = requests.slice(safePage * PAGE_SIZE_COMPACT, (safePage + 1) * PAGE_SIZE_COMPACT)

  const reject = async (request: JoinRequest) => {
    setGranted(null)
    await onRun(() => decideJoinRequest(slug, request.id, 'reject'))
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs font-medium text-fg-dim">{t('admin.requests')}</h2>
        {requests.length > 0 && (
          <span className="font-mono text-xs text-fg-dim tabular-nums">{requests.length}</span>
        )}
      </div>
      {requests.length === 0 ? (
        <Card variant="flush" radius="xl">
          <p className="px-4 py-3 text-xs text-fg-dim">{t('admin.requests.empty')}</p>
        </Card>
      ) : (
        <>
          <Card variant="flush" radius="xl">
            <ul className="divide-y divide-border-subtle">
              {pageItems.map((request) => (
              <li key={request.id} className="px-4 py-3">
                <p className="truncate text-sm text-fg">{request.displayName}</p>
                <p className="font-mono text-2xs text-fg-dim tabular-nums">
                  {formatInstantDate(request.createdAt, timeZone)}
                </p>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                  <label className="text-xs text-fg-dim">
                    <span className="sr-only">
                      {t('admin.requests.roleOf', { name: request.displayName })}
                    </span>
                    <Select
                      value={roles[request.id] ?? 'member'}
                      disabled={busy}
                      onChange={(event) =>
                        setRoles((current) => ({
                          ...current,
                          [request.id]: event.target.value as CommunityRole,
                        }))
                      }
                    >
                      {ROLES.map((role) => (
                        <option key={role} value={role}>
                          {t(ROLE_LABEL[role])}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => approve(request)}
                  >
                    {t('admin.requests.approve')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => reject(request)}
                  >
                    {t('admin.requests.reject')}
                  </Button>
                </div>
              </li>
            ))}
            </ul>
          </Card>
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            totalItems={requests.length}
            onPrev={() => setPage(Math.max(0, safePage - 1))}
            onNext={() => setPage(Math.min(totalPages - 1, safePage + 1))}
          />
        </>
      )}
      {granted !== null && (
        <p role="status" aria-live="polite" className="mt-2 text-sm text-fg-dim">
          {t('admin.requests.granted', {
            name: granted.name,
            role: t(ROLE_LABEL[granted.role]),
          })}
        </p>
      )}
    </section>
  )
}

/**
 * A pending claim is invisible until someone opens that player's page, so the
 * queue is the only way an admin discovers that an account is waiting. A
 * decision refreshes the page load, which leaves the other sections as they
 * were, because the rows are swapped only once the new read lands.
 */
function PendingClaims({
  slug,
  claims,
  onReload,
  timeZone,
}: {
  slug: string
  claims: PendingClaim[]
  onReload: () => void
  timeZone: string
}) {
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const totalPages = Math.max(1, Math.ceil(claims.length / PAGE_SIZE_COMPACT))
  if (page > totalPages - 1) setPage(Math.max(0, totalPages - 1))
  const safePage = Math.min(page, totalPages - 1)
  const pageItems = claims.slice(safePage * PAGE_SIZE_COMPACT, (safePage + 1) * PAGE_SIZE_COMPACT)

  const decide = async (claim: PendingClaim, decision: 'approve' | 'reject') => {
    setPendingId(claim.claimId)
    setFailure(null)
    try {
      await decideClaim(slug, claim.playerId, claim.claimId, { decision })
      onReload()
    } catch (problem) {
      setFailure(describeSave(problem))
    } finally {
      setPendingId(null)
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="px-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-medium text-fg-dim">{t('admin.claims')}</h2>
          {claims.length > 0 && (
            <span className="font-mono text-xs text-fg-dim tabular-nums">{claims.length}</span>
          )}
        </div>
        <p className="mt-0.5 text-2xs text-fg-dim">{t('admin.claims.hint')}</p>
      </div>
      {claims.length === 0 ? (
        <Card variant="flush" radius="xl">
          <p className="px-4 py-3 text-xs text-fg-dim">{t('admin.claims.empty')}</p>
        </Card>
      ) : (
        <>
          <Card variant="flush" radius="xl">
            <ul className="divide-y divide-border-subtle">
              {pageItems.map((claim) => (
              <li key={claim.claimId} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-fg">
                      {claim.playerName}
                    </span>
                    <span className="block truncate text-xs text-fg-dim">
                      {t('admin.claims.claimant', { name: claim.displayName })}
                    </span>
                    <span className="font-mono text-2xs text-fg-dim tabular-nums">
                      {formatInstantDate(claim.createdAt, timeZone)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Button
                      size="sm"
                      disabled={pendingId !== null}
                      onClick={() => decide(claim, 'approve')}
                    >
                      {t('admin.claims.approve')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={pendingId !== null}
                      onClick={() => decide(claim, 'reject')}
                    >
                      {t('admin.claims.reject')}
                    </Button>
                  </span>
                </div>
              </li>
            ))}
            </ul>
          </Card>
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            totalItems={claims.length}
            onPrev={() => setPage(Math.max(0, safePage - 1))}
            onNext={() => setPage(Math.min(totalPages - 1, safePage + 1))}
          />
        </>
      )}
      {failure !== null && (
        <ErrorText className="mt-2">{failure}</ErrorText>
      )}
    </section>
  )
}
