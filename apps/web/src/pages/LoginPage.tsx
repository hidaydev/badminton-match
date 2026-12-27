import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ErrorText } from '../components/ErrorText'
import { usePageTitle } from '../hooks/usePageTitle'
import { t } from '../i18n'
import { BUILD } from '../build'

/** The Google mark, drawn once so the button needs no network request. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-4.5 w-4.5 shrink-0" aria-hidden="true" focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  )
}

export default function LoginPage() {
  usePageTitle('login.title')
  const { login, loggingIn } = useAuth()
  const [failed, setFailed] = useState(false)

  const onLogin = () => {
    setFailed(false)
    login().catch(() => {
      setFailed(true)
    })
  }

  return (
    <main className="min-h-dvh bg-ground text-fg flex flex-col px-6 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {/* FigCraft 03.1: single-column centered minimalist sign-in */}
      <div className="my-auto mx-auto w-full max-w-sm flex flex-col items-start">
        <div className="w-13 h-13 rounded-2xl bg-elevated border border-border flex items-center justify-center">
          <img
            src="/logo-192.png"
            alt={t('login.brand')}
            className="w-7 h-7 object-contain"
          />
        </div>

        <h1 className="mt-6 text-2xl font-bold tracking-tight text-fg">
          {t('login.title')}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-fg-dim">
          {t('login.description')}
        </p>

        {/* High-contrast white Google button (FigCraft 03.1) */}
        <button
          type="button"
          onClick={onLogin}
          disabled={loggingIn}
          className="mt-8 flex w-full min-h-12 hit44 items-center justify-center gap-3 rounded-xl bg-fg px-4 py-3 text-sm font-semibold text-ground transition-[filter,transform] duration-150 hover:brightness-95 active:scale-98 disabled-dim disabled:cursor-not-allowed focus-ring"
        >
          <GoogleMark />
          {loggingIn ? t('login.pending') : t('login.action')}
        </button>

        <p className="mt-3 text-xs text-fg-dim">
          {t('login.inviteHint')}
        </p>

        {failed && (
          <ErrorText className="mt-4">{t('login.error')}</ErrorText>
        )}
      </div>

      <footer
        aria-label={t('login.legalNav')}
        className="mx-auto mt-10 flex w-full max-w-sm flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-dim"
      >
        <Link
          to="/privacy"
          className="inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-1 hover:text-fg focus-ring"
        >
          {t('login.privacy')}
        </Link>
        <span aria-hidden="true">·</span>
        <Link
          to="/terms"
          className="inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-1 hover:text-fg focus-ring"
        >
          {t('login.terms')}
        </Link>
        <span className="ml-auto font-mono text-2xs tabular-nums text-fg-dim">
          <span className="sr-only">
            {t('login.build', { version: BUILD.version, commit: BUILD.commit })}
          </span>
          <span aria-hidden="true">
            {BUILD.version} · {BUILD.commit}
          </span>
        </span>
      </footer>
    </main>
  )
}
