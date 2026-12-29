import { useId, useState } from 'react'
import type { TournamentMatch } from '../../utils/tournament'
import { validateScore } from '../../utils/scoreValidation'
import ScoreboardOverlay from './ScoreboardOverlay'
import { Overlay } from '@/components/Overlay'
import { Button } from '@/components/Button'
import { ErrorText } from '@/components/ErrorText'
import { Input } from '@/components/Field'
import { t } from '@/i18n'

interface ScoreModalProps {
  match: TournamentMatch
  pairAName: string
  pairBName: string
  onConfirm: (scoreA: number, scoreB: number) => void
  onClose: () => void
  isFetching?: boolean
  refetch: () => Promise<unknown>
}

export default function ScoreModal({ match, pairAName, pairBName, onConfirm, onClose, isFetching = false, refetch }: ScoreModalProps) {
  const [scoreA, setScoreA] = useState(match.scoreA?.toString() ?? '')
  const [scoreB, setScoreB] = useState(match.scoreB?.toString() ?? '')
  const [showScoreboard, setShowScoreboard] = useState(false)
  const loadingHeadingId = useId()

  const a = parseInt(scoreA, 10)
  const b = parseInt(scoreB, 10)
  const hasNumbers = !isNaN(a) && !isNaN(b)
  const validationError = hasNumbers ? validateScore(a, b) : null
  const valid = hasNumbers && validationError === null

  if (showScoreboard) {
    return (
      <ScoreboardOverlay
        matchId={match.id}
        pairAName={pairAName}
        pairBName={pairBName}
        initialScoreA={match.scoreA ?? 0}
        initialScoreB={match.scoreB ?? 0}
        onSave={async (sA, sB) => {
          await refetch()
          onConfirm(sA, sB)
          setShowScoreboard(false)
        }}
        onClose={() => setShowScoreboard(false)}
      />
    )
  }

  // The match refetches on focus and after every open, so this sheet can mount
  // in its skeleton state. That is a read, not a write: nothing is in flight
  // that a stray tap could corrupt, so the sheet stays dismissible.
  if (isFetching) {
    return (
      <Overlay onClose={onClose} title={null} labelledBy={loadingHeadingId}>
        <h2 id={loadingHeadingId} className="sr-only">{t('tournament.enterScore')}</h2>
        <div role="status" className="animate-pulse">
          <span className="sr-only">{t('common.loading')}</span>
          <div className="h-5 bg-elevated rounded w-1/3 mx-auto mb-1" />
          <div className="h-4 bg-elevated rounded w-1/2 mx-auto mb-4" />
          <div className="flex items-center gap-3 mb-5">
            <div className="flex-1 flex flex-col items-center gap-1">
              <div className="h-4 bg-elevated rounded w-3/4" />
              <div className="h-11.75 bg-elevated rounded-xl w-full" />
            </div>
            <div className="w-6 shrink-0" />
            <div className="flex-1 flex flex-col items-center gap-1">
              <div className="h-4 bg-elevated rounded w-3/4" />
              <div className="h-11.75 bg-elevated rounded-xl w-full" />
            </div>
          </div>
          <div className="flex gap-3 mb-3">
            <div className="flex-1 h-11 bg-elevated rounded-xl" />
            <div className="flex-1 h-11 bg-accent/20 rounded-xl" />
          </div>
          <div className="h-10 bg-elevated/60 rounded-xl" />
        </div>
      </Overlay>
    )
  }

  return (
    <Overlay
      onClose={onClose}
      title={t('legacy.title.enterScore')}
      description={`${pairAName} vs ${pairBName}`}
      footer={
        <div className="flex gap-3">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={onClose}
          >
            {t('legacy.cancel')}
          </Button>
          <Button
            className="flex-1"
            onClick={() => valid && onConfirm(a, b)}
            disabled={!valid}
          >
            {t('legacy.confirm')}
          </Button>
        </div>
      }
    >
      <div className="flex items-center gap-3 mb-5">
        <div className="flex-1 min-w-0 flex flex-col items-center gap-1">
          <span className="text-xs text-fg-dim font-medium truncate w-full text-center">{pairAName}</span>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            value={scoreA}
            onChange={(e) => setScoreA(e.target.value)}
            className="h-14 w-full text-2xl font-mono tabular-nums font-bold text-center"
            placeholder="0"
            aria-label={`${t('classic.score')} ${pairAName}`}
          />
        </div>
        <span className="text-fg-dim font-bold text-lg pt-5 shrink-0">{t('shared.versus')}</span>
        <div className="flex-1 min-w-0 flex flex-col items-center gap-1">
          <span className="text-xs text-fg-dim font-medium truncate w-full text-center">{pairBName}</span>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            value={scoreB}
            onChange={(e) => setScoreB(e.target.value)}
            className="h-14 w-full text-2xl font-mono tabular-nums font-bold text-center"
            placeholder="0"
            aria-label={`${t('classic.score')} ${pairBName}`}
          />
        </div>
      </div>

      {validationError && (
        <ErrorText inherit className="text-xs text-error text-center mb-3">
          {a === b ? 'Scores cannot be equal (no draws)' : validationError}
        </ErrorText>
      )}

      <button
        type="button"
        onClick={() => setShowScoreboard(true)}
        className="w-full min-h-11 py-2.5 rounded-xl text-fg-dim border border-border text-sm font-medium flex items-center justify-center gap-2 hover:bg-elevated hover:text-fg active:bg-elevated/60 transition-colors focus-ring"
      >
        {t('legacy.openScoreboard')}
      </button>
    </Overlay>
  )
}