import { Component, Fragment, type ReactNode, type ErrorInfo } from 'react'
import { isChunkLoadError } from '../utils/safeLazy'
import { Button } from '../../components/Button'
import Icon from '../../components/Icon'
import { t } from '../../i18n'

interface Props {
  children: ReactNode
  /** Fallback UI override. Default: an error card with a reload button. */
  fallback?: ReactNode
  /** Set when the boundary covers a single route; used as the label in logs. */
  routeName?: string
}

interface State {
  error: Error | null
  /** Bumped on retry so the subtree remounts instead of re-throwing the same error. */
  attempt: number
}

/**
 * ErrorBoundary: catches React render errors so one crashing component does
 * not take down the whole app. A class component, because hooks do not support
 * getDerivedStateFromError / componentDidCatch.
 *
 * Penggunaan:
 *   <ErrorBoundary>
 *     <SomePage />
 *   </ErrorBoundary>
 */
export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { error: null, attempt: 0 }
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Log for debugging; never sent to an external service (privacy-safe).
    console.error('[ErrorBoundary]', this.props.routeName ?? 'unknown', error, info.componentStack)
  }

  handleReset = () => {
    this.setState((prev) => ({ error: null, attempt: prev.attempt + 1 }))
  }

  render() {
    if (this.state.error) {
      if (this.props.fallback) return this.props.fallback

      const isChunkErr = isChunkLoadError(this.state.error)
      const message = this.state.error.message.trim()

      return (
        <div
          role="alert"
          className="flex flex-col items-center justify-center min-h-screen bg-ground text-fg px-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-center gap-4"
        >
          <div
            className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-elevated text-fg-dim"
            aria-hidden="true"
          >
            <Icon name={isChunkErr ? 'refresh' : 'alert'} size={22} />
          </div>
          <div>
            {/* The heading names what happened; the thrown message can carry
                internals (a stack line, an id) and stays folded away. */}
            <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl mb-1">
              {t(isChunkErr ? 'errorBoundary.chunk.title' : 'errorBoundary.title')}
            </h1>
            <p className="text-fg-dim text-xs max-w-xs">
              {t(isChunkErr ? 'errorBoundary.chunk.body' : 'errorBoundary.body')}
            </p>
            {!isChunkErr && message !== '' && (
              <details className="mt-3 max-w-xs">
                <summary className="cursor-pointer text-xs text-fg-dim">
                  {t('errorBoundary.details')}
                </summary>
                <p className="mt-1 break-words font-mono text-xs text-fg-dim">{message}</p>
              </details>
            )}
          </div>
          <div className="flex gap-2">
            {!isChunkErr && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={this.handleReset}
              >
                {t('errorBoundary.retry')}
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => window.location.reload()}
            >
              {t('errorBoundary.reload')}
            </Button>
          </div>
        </div>
      )
    }

    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>
  }
}
