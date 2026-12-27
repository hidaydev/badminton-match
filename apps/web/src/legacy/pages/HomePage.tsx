// src/pages/HomePage.tsx: home landing hub and primary navigation.
import { useNavigate } from '../router'
import { useState } from 'react'
import { usePwaInstall } from '../../hooks/usePwaInstall'
import { useLatestDraftSession } from '../queries'
import { useAdmin } from '../context/AdminContext'
import { communityHref } from '../../routes.manifest'
import { useCommunity } from '../../community/CommunityContext'
import { useMyPlayerRead } from '../../players/hooks'
import InstallModal from '../components/InstallModal'
import Icon, { type IconName } from '../../components/Icon'
import AdminMenuGrid from '../components/admin/AdminMenuGrid'
import { ButtonLink } from '../../components/Button'
import { Card } from '../../components/Card'
import { Spinner } from '../../components/Spinner'
import { Toast } from '../../components/Toast'
import { t } from '../../i18n'

type MessageKey = Parameters<typeof t>[0]

const clubItems: {
  icon: IconName
  label: MessageKey
  description: MessageKey
  to: string
}[] = [
  { icon: 'sessions', label: 'home.card.sessions', description: 'home.card.sessions.hint', to: '/sessions' },
  { icon: 'ratings', label: 'home.card.rankings', description: 'home.card.rankings.hint', to: '/rankings' },
  { icon: 'tournament', label: 'home.card.tournament', description: 'home.card.tournament.hint', to: '/tournaments' },
  { icon: 'players', label: 'home.card.players', description: 'home.card.players.hint', to: '/players' },
]

const toolItems: {
  icon: IconName
  label: MessageKey
  description: MessageKey
  to: string
}[] = [
  { icon: 'scoreboard', label: 'home.card.scoreboard', description: 'home.card.scoreboard.hint', to: '/scoreboard' },
  { icon: 'post', label: 'home.card.post', description: 'home.card.post.hint', to: '/instagram-post' },
]

async function openScoreboard(navigate: (path: string) => void) {
  try { await document.documentElement.requestFullscreen() } catch (_error) { void _error }
  try { await screen.orientation.lock('landscape') } catch (_error) { void _error }
  navigate('/scoreboard')
}

/** A quiet group label: a heading for the list below, not a banner. */
function GroupLabel({ children }: { children: string }) {
  return <h2 className="px-1 text-xs font-medium text-fg-dim">{children}</h2>
}

export default function HomePage() {
  const navigate = useNavigate()
  const { isAdmin } = useAdmin()
  const { isInstallable, isIos, prompt } = usePwaInstall()
  const { current } = useCommunity()
  // The server picks the newest draft (session_date desc, updated_at desc,
  // limit 1), so a draft past the first page is still offered. The card has
  // its own loading and error states: a failed read must not look like an
  // empty community.
  const draftQuery = useLatestDraftSession()
  const draftSession = draftQuery.data ?? null
  const myPlayerRead = useMyPlayerRead(current?.slug ?? null)
  const myPlayer = myPlayerRead.player
  // The link prompt is only true for a known "not linked": while the read is
  // pending or has failed, the card stays hidden rather than inviting a claim.
  const showLinkProfile = current !== null && !myPlayerRead.isPending && !myPlayerRead.isError
  const [manualInstallOpen, setManualInstallOpen] = useState(false)
  // The install sheet only opens from the "Install App" card. Opening it by
  // itself once a day covered the New Session CTA on the landing screen, so
  // only an explicit tap opens it now.

  async function handleInstall() {
    try {
      await prompt()
      setManualInstallOpen(false)
    } catch (err) {
      console.error('PWA install prompt failed', err)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">{current?.name ?? t('home.appSection')}</h1>

      {/* Live / Continue Session Hero Card */}
      {draftQuery.isPending && current && (
        <Card padding="md" radius="xl" className="w-full flex items-center gap-3.5" role="status">
          <Spinner size={14} className="text-accent" />
          <span className="text-sm text-fg-dim">{t('home.continue.loading')}</span>
        </Card>
      )}
      {draftQuery.isError && current && (
        <Toast message={t('home.continue.error')} onRetry={() => void draftQuery.refetch()} />
      )}
      {draftSession && current && (
        <Card
          as="button"
          variant="interactive"
          radius="xl"
          onClick={() =>
            navigate(
              communityHref(current.slug, `/s/${encodeURIComponent(draftSession.id)}`),
            )
          }
          padding="md"
          className="flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-success">
              <span className="w-2 h-2 rounded-full bg-success shrink-0" aria-hidden="true" />
              {t('home.continueSession')}
            </span>
            <span className="text-2xs font-mono text-fg-dim tabular-nums">
              {draftSession.date.split('-').reverse().join('-')}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 w-full">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-base font-semibold text-fg leading-snug tracking-tight line-clamp-2 break-words">
                {draftSession.title || t('sessions.untitled')}
              </span>
              <span className="text-xs font-mono text-fg-dim tabular-nums">
                {t('legacy.home.draftMeta', { players: draftSession.playerCount, games: draftSession.totalGames })}
              </span>
            </div>
            <Icon name="chevron-right" size={18} className="text-fg-dim shrink-0" />
          </div>
        </Card>
      )}

      {/* Primary Action — New Session (host/admin only). With no draft in
          progress, the hint says what the button does before anyone taps it. */}
      {isAdmin && (
        <div className="flex flex-col gap-2">
          <ButtonLink
            to={communityHref(current?.slug ?? '', '/session/new')}
            className="inline-flex w-full items-center justify-center gap-2 py-3 text-sm font-semibold"
          >
            <Icon name="plus" size={18} />
            {t('home.newSession')}
          </ButtonLink>
          {current && draftQuery.isSuccess && draftSession === null && (
            <p className="px-1 text-xs text-fg-dim">{t('home.noDraft')}</p>
          )}
        </div>
      )}

      {/* Personal Stats Strip (when claimed) or Link Profile CTA (when unclaimed) */}
      {myPlayer !== null ? (
        <Card
          as="button"
          variant="interactive"
          radius="xl"
          padding="none"
          onClick={() => navigate(`/rankings/${encodeURIComponent(myPlayer.id)}`)}
          className="flex items-center justify-between gap-3 px-4 py-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Icon name="ratings" size={18} className="text-accent shrink-0" />
            <div className="flex flex-col min-w-0">
              <span className="text-sm font-medium text-fg leading-snug">{t('home.card.myStats')}</span>
              <span className="text-xs text-fg-dim leading-snug break-words">
                {t('home.card.myStats.hint', { name: myPlayer.name })}
              </span>
            </div>
          </div>
          <Icon name="chevron-right" size={16} className="text-fg-dim shrink-0" />
        </Card>
      ) : showLinkProfile ? (
        <Card
          as="button"
          variant="interactive"
          radius="xl"
          padding="none"
          onClick={() => navigate('/players')}
          className="flex items-center justify-between gap-3 px-4 py-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Icon name="user" size={18} className="text-accent shrink-0" />
            <div className="flex flex-col min-w-0">
              <span className="text-sm font-medium text-fg leading-snug">{t('home.linkProfile')}</span>
              <span className="text-xs text-fg-dim leading-snug">{t('home.linkProfile.hint')}</span>
            </div>
          </div>
          <Icon name="chevron-right" size={16} className="text-fg-dim shrink-0" />
        </Card>
      ) : null}

      {/* Club Navigation — Grouped Hairline List */}
      <section className="flex flex-col gap-2">
        <GroupLabel>{t('home.group.club')}</GroupLabel>
        <Card variant="flush" radius="xl">
          <div className="divide-y divide-border-subtle">
            {clubItems.map((item) => (
              <button
                key={item.to}
                type="button"
                onClick={() => {
                  void navigate(item.to)
                }}
                className="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-elevated/60 active:bg-elevated focus-ring cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon name={item.icon} size={18} className="text-fg-dim shrink-0" />
                  <div className="flex flex-col min-w-0">
                    <span className="text-sm font-medium text-fg leading-snug">{t(item.label)}</span>
                    <span className="text-xs text-fg-dim leading-snug break-words">{t(item.description)}</span>
                  </div>
                </div>
                <Icon name="chevron-right" size={16} className="text-fg-dim shrink-0" />
              </button>
            ))}
          </div>
        </Card>
      </section>

      {/* Courtside & Media — 2-Column Split */}
      <section className="flex flex-col gap-2">
        <GroupLabel>{t('home.group.tools')}</GroupLabel>
        <div className="grid grid-cols-2 gap-3">
          {toolItems.map((item) => (
            <Card
              as="button"
              key={item.to}
              variant="interactive"
              radius="xl"
              onClick={() => {
                if (item.to === '/scoreboard') void openScoreboard((path) => { void navigate(path) })
                else void navigate(item.to)
              }}
              className="flex items-start gap-2.5 px-3 py-3 min-h-11"
            >
              <Icon name={item.icon} size={18} className="text-fg-dim shrink-0" />
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-medium text-fg leading-snug">{t(item.label)}</span>
                <span className="text-xs text-fg-dim leading-snug break-words">{t(item.description)}</span>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {isInstallable && (
        <Card
          as="button"
          variant="interactive"
          radius="xl"
          onClick={() => setManualInstallOpen(true)}
          className="flex items-center justify-between gap-3 px-4 py-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Icon name="download" size={18} className="text-accent shrink-0" />
            <div className="flex flex-col min-w-0">
              <span className="text-sm font-medium text-fg leading-snug">{t('home.installApp')}</span>
              <span className="text-xs text-fg-dim leading-snug">{t('home.installDesc')}</span>
            </div>
          </div>
          <Icon name="chevron-right" size={16} className="text-fg-dim shrink-0" />
        </Card>
      )}

      {/* Admin Section — Quiet Grouped Hairline List */}
      {isAdmin && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-fg-dim px-1">
            {t('legacy.admin')}
          </p>
          <AdminMenuGrid />
        </div>
      )}

      {manualInstallOpen && (
        <InstallModal
          isIos={isIos}
          onInstall={handleInstall}
          onClose={() => {
            setManualInstallOpen(false)
          }}
        />
      )}
    </div>
  )
}
