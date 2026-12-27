import type { Player, MatchConstraint } from '../../types'
import { PLAYERS_PER_GAME } from '../../types'
import { useStore } from '../../store'
import { selectTotalGames } from '../../store/selectors'
import { useValidation } from './useValidation'
import { Card } from '../../../components/Card'
import { ErrorText } from '../../../components/ErrorText'
import Icon from '../../../components/Icon'
import { t } from '../../../i18n'

export function ValidationPanel({ players, matches }: { players: Player[]; matches: MatchConstraint[] }) {
  const session = useStore((s) => s.session)
  const { tooManyTotal, effectiveSlotsNeeded, overloadedPlayers, pinnedConflicts, singlePlayerPairs } = useValidation(players, matches)
  const expectedPlays = players.length > 0
    ? Math.round((selectTotalGames(session) * PLAYERS_PER_GAME) / players.length)
    : 0

  const counts: Record<string, number> = {}
  for (const m of matches) {
    for (const id of m.slots) {
      if (id) counts[id] = (counts[id] ?? 0) + 1
    }
  }

  if (matches.length === 0 || players.length === 0) return null

  return (
    <div className="flex flex-col gap-2">
      {/* Total fix matches check */}
      {tooManyTotal && (
        <div className="flex items-start gap-2 p-3 bg-error/10 border border-error/30 rounded-xl text-error text-sm">
          <Icon name="alert" size={16} className="shrink-0 mt-0.5" />
          <ErrorText inherit as="span">
            {t('legacy.validation.slotsShort', { needed: effectiveSlotsNeeded, available: selectTotalGames(session), missing: effectiveSlotsNeeded - selectTotalGames(session) })}
          </ErrorText>
        </div>
      )}

      {/* Per-player overload */}
      {overloadedPlayers.length > 0 && (
        <div className="flex flex-col gap-1 p-3 bg-error/10 border border-error/30 rounded-xl">
          <ErrorText inherit as="span" className="text-error text-sm font-medium">{t('wizard.constraints.validation.overloaded')}</ErrorText>
          {overloadedPlayers.map(({ player, count, max }) => (
            <span key={player.id} className="text-xs text-error/90 pl-4">
              {t('wizard.constraints.validation.overloadedLine', { name: player.name, count: count, max: max })}</span>
          ))}
        </div>
      )}

      {/* Pinned conflicts */}
      {pinnedConflicts.size > 0 && (
        <div className="flex flex-col gap-1 p-3 bg-error/10 border border-error/30 rounded-xl">
          <ErrorText inherit as="span" className="text-error text-sm font-medium">{t('wizard.constraints.validation.pinned')}</ErrorText>
          {[...pinnedConflicts.entries()].map(([idx, msgs]) => (
            <div key={idx} className="flex flex-col gap-0.5 pl-4">
              <span className="text-xs text-error/90 font-medium">{t('wizard.constraints.validation.match', { n: idx + 1 })}</span>
              {msgs.map((msg, i) => (
                <span key={i} className="text-xs text-error/80 pl-2">· {msg}</span>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Single-player pair warning */}
      {singlePlayerPairs.length > 0 && (
        <div className="p-3 bg-warning/10 border border-warning/30 rounded-xl text-warning text-sm">
          <p className="font-medium">{t('legacy.validation.singlePlayerHeading', { count: singlePlayerPairs.length })}</p>
          <ul className="mt-1 text-xs">
            {singlePlayerPairs.map(({ match, side }, i) => (
              <li key={i}>{t('wizard.constraints.validation.singleLine', { n: matches.indexOf(match) + 1, side: side })}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Per-player counts */}
      <Card padding="md" radius="xl" className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-fg">{t('wizard.constraints.validation.assignments')}</span>
          <span className="text-xs font-mono tabular-nums text-fg-dim">{t('wizard.constraints.validation.max', { count: expectedPlays })}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          {players.map((p) => {
            const count = counts[p.id] ?? 0
            const over = count > expectedPlays
            const pct = expectedPlays > 0 ? Math.min((count / expectedPlays) * 100, 100) : 0
            return (
              <div key={p.id} className="flex items-center gap-2">
                <span className={`w-24 text-xs truncate ${over ? 'text-error font-medium' : count > 0 ? 'text-fg' : 'text-fg-dim'}`}>{p.name}</span>
                <div className="flex-1 h-1.5 bg-elevated rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width,background-color] ${over ? 'bg-error' : count > 0 ? 'bg-accent' : 'bg-border'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className={`text-xs font-mono tabular-nums w-14 text-right ${over ? 'text-error font-semibold' : 'text-fg-dim'}`}>
                  {count}/{expectedPlays}{over ? ' ⚠' : ''}
                </span>
              </div>
            )
          })}
        </div>
      </Card>
    </div>
  )
}
