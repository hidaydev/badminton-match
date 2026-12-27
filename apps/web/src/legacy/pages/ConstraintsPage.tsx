import { toPlayerId } from '../types'
import { useStore } from '../store'
import { useNavigate } from '../router'
import { FixMatchCard, ValidationPanel, useValidation } from '../components/constraints'
import { WizardCta } from '../components/wizard/WizardCta'
import { t } from '../../i18n'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { EmptyState } from '../../components/EmptyState'

// ── Page ──────────────────────────────────────────────────────────────────────
export default function ConstraintsPage() {
  const players = useStore((s) => s.players)
  const fixMatches = useStore((s) => s.fixMatches)
  const addFixMatch = useStore((s) => s.addFixMatch)
  const navigate = useNavigate()
  const { hasErrors, pinnedConflicts } = useValidation(players, fixMatches)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl">{t('wizard.step.constraints')}</h1>
          <p className="text-fg-dim text-sm">{t('wizard.constraints.subtitle')}</p>
        </div>
        {fixMatches.length > 0 && (
          <span className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-full border whitespace-nowrap shrink-0 tabular-nums ${
            hasErrors
              ? 'text-error border-error/40 bg-error/10'
              : 'text-fg-dim border-border bg-elevated'
          }`}>
            {t('legacy.constraints.count', { count: fixMatches.length, plural: fixMatches.length > 1 ? 'es' : '' })}
          </span>
        )}
      </div>

      {/* Match list first: Match #1 is the first thing under the header. */}
      {fixMatches.length > 0 && (
        <div className="flex flex-col gap-3">
          {fixMatches.map((m, i) => (
            <FixMatchCard
              key={m.id}
              match={m}
              index={i}
              players={players}
              conflicts={pinnedConflicts.get(i) ?? []}
            />
          ))}
        </div>
      )}

      {fixMatches.length === 0 && (
        <Card radius="xl">
          <EmptyState title={t('wizard.constraints.empty')} />
        </Card>
      )}

      <Button
        variant="dashed"
        className="w-full"
        onClick={() => addFixMatch({ slots: [toPlayerId(''), toPlayerId(''), toPlayerId(''), toPlayerId('')], mode: 'flexible' })}
        disabled={players.length < 2}
      >
        {t('wizard.constraints.add')}
      </Button>

      {players.length < 2 && (
        <p className="text-xs text-center text-fg-dim">{t('wizard.constraints.minPlayers')}</p>
      )}

      <ValidationPanel players={players} matches={fixMatches} />

      <WizardCta>
        <Button
          className="w-full"
          onClick={() => navigate('/session/generate')}
          disabled={hasErrors}
        >
          {hasErrors ? t('wizard.constraints.fixErrors') : t('wizard.constraints.next')}
        </Button>
      </WizardCta>
    </div>
  )
}
