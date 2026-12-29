import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from '../router'
import { useStore } from '../store'
import { t } from '../../i18n'
import { SkipLink } from '../../components/SkipLink'
import { usePageTitle, titleKeyForPath } from '../../hooks/usePageTitle'
import { PAGE_COLUMN } from '../../components/Page'
import { TopBar } from '../../components/TopBar'

const steps = [
  { to: '/session/new', labelKey: 'wizard.step.setup' as const },
  { to: '/session/players', labelKey: 'wizard.step.players' as const },
  { to: '/session/constraints', labelKey: 'wizard.step.constraints' as const },
  { to: '/session/generate', labelKey: 'wizard.step.generate' as const },
]

export default function SessionLayout() {
  const locked = useStore((s) => s.session.locked)
  const players = useStore((s) => s.players)
  const playerCount = useStore((s) => s.session.playerCount)
  const hasSchedule = useStore((s) => s.schedule.length > 0)
  const resetSession = useStore((s) => s.resetSession)
  const [confirmingReset, setConfirmingReset] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const pageTitleKey = titleKeyForPath(location.pathname)
  usePageTitle(pageTitleKey)

  const currentIndex = Math.max(
    0,
    steps.findLastIndex((s) =>
      s.to === '/session/new'
        ? location.pathname === '/session/new'
        : location.pathname.startsWith(s.to)
    )
  )
  const maxReached = Math.max(
    hasSchedule ? 3 : locked && players.length === playerCount ? 2 : locked ? 1 : 0,
    currentIndex
  )

  return (
    <div className="min-h-screen bg-ground text-fg flex flex-col">
      <SkipLink />
      {/* The step's own <h1> carries the title; the bar keeps back, status and the step indicator. */}
      <TopBar
        onBack={() => (window.history.length <= 1 ? navigate('/') : navigate(-1))}
        right={
          locked ? (
            <>
              <span className="flex items-center gap-1.5 text-xs text-fg-dim">
                <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" />
                {t('legacy.active')}
              </span>
              {!confirmingReset && (
                <button
                  type="button"
                  onClick={() => setConfirmingReset(true)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border-subtle px-2 py-1 text-xs text-fg-dim hover:text-error transition-colors focus-ring"
                >
                  {t('legacy.reset')}
                </button>
              )}
            </>
          ) : undefined
        }
      >
        {locked && confirmingReset && (
          <div className="border-t border-b border-border-subtle bg-surface/95 mb-2">
            <div className={`${PAGE_COLUMN} py-2 flex items-center justify-between gap-2`}>
              <span className="text-xs text-fg-dim">{t('wizard.resetConfirm')}</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingReset(false)
                    resetSession()
                    void navigate('/')
                  }}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-error/40 bg-error/10 px-2.5 py-1 text-xs font-medium text-error hover:bg-elevated transition-colors focus-ring"
                >
                  {t('wizard.resetConfirmYes')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-subtle px-2.5 py-1 text-xs text-fg-dim hover:text-fg transition-colors focus-ring"
                >
                  {t('legacy.cancel')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Progress: FigCraft v4.1 4-column labeled step bar */}
        <nav aria-label={t('nav.sessions')} className={`${PAGE_COLUMN} pb-2.5`}>
          <div className="grid grid-cols-4 gap-2">
            {steps.map((s, i) => {
              const done = i < maxReached
              const active = i === currentIndex
              return (
                <div
                  key={s.to}
                  aria-current={active ? 'step' : undefined}
                  className="flex flex-col gap-1 min-w-0"
                >
                  <div
                    aria-hidden="true"
                    className={`h-0.5 rounded-full transition-colors ${
                      active || done ? 'bg-accent' : 'bg-elevated'
                    }`}
                  />
                  <span
                    className={`text-2xs break-words line-clamp-2 ${
                      active ? 'font-semibold text-fg' : done ? 'font-medium text-fg-dim' : 'text-fg-dim'
                    }`}
                  >
                    <span className="font-mono tabular-nums">{i + 1}.</span> {t(s.labelKey)}
                  </span>
                </div>
              )
            })}
          </div>
        </nav>
      </TopBar>

      {/* No bottom padding here: the step's WizardCta is sticky inside its own
          parent, and padding outside that parent would stop the bar short of the bottom. */}
      <main id="main" className={`flex-1 ${PAGE_COLUMN} pt-4`}>
        <Outlet />
      </main>
    </div>
  )
}
