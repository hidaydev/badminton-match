import { t } from '@/i18n'
import { useEscapeKey } from '../../../hooks/useEscapeKey'
import Icon from '../../../components/Icon'

interface ActionsMenuProps {
  actionsOpen: boolean
  onToggle: () => void
  onClose: () => void
  onEnterSwapMode: () => void
  onEnterTeamSwapMode: () => void
  onEnterReplaceMode: () => void
  onEnterChangeMode: () => void
  onEnterSlotSwapMode: () => void
  onEnterAbsentMode: () => void
  onEnterSkipMode: () => void
  hasSwapPlayers?: boolean
  hasSwapTeams?: boolean
  hasReplacePlayer?: boolean
  hasChangePlayer?: boolean
  hasSwapSlots?: boolean
  hasSetAbsent?: boolean
  hasSetSkipped?: boolean
}

const stripGlyph = (label: string) => label.replace(/^[⇄↔↕⊘]\s*/, '')

export default function ActionsMenu({
  actionsOpen,
  onToggle,
  onClose,
  onEnterSwapMode,
  onEnterTeamSwapMode,
  onEnterReplaceMode,
  onEnterChangeMode,
  onEnterSlotSwapMode,
  onEnterAbsentMode,
  onEnterSkipMode,
  hasSwapPlayers,
  hasSwapTeams,
  hasReplacePlayer,
  hasChangePlayer,
  hasSwapSlots,
  hasSetAbsent,
  hasSetSkipped,
}: ActionsMenuProps) {
  useEscapeKey(onClose, actionsOpen)

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        className="text-xs font-medium px-3 py-1.5 rounded-xl bg-elevated border border-border text-fg hover:border-accent/60 transition-colors hit44 focus-ring"
        aria-expanded={actionsOpen}
        aria-haspopup="true"
        aria-label={t('summary.actions')}
      >
        ⋯<span className="hidden sm:inline"> {' '}{t('legacy.actions.label')}</span>
      </button>
      {actionsOpen && (
        <>
          <div className="fixed inset-0 z-overlay bg-ground/70 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
          {/* FigCraft 05.7: Bottom sheet on mobile, anchored popover on sm+ */}
          <div
            className="fixed inset-x-4 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-overlay mx-auto max-w-md overflow-y-auto rounded-2xl border border-border bg-surface shadow-lg sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-1.5 sm:w-64 sm:max-h-none"
            style={{ maxHeight: 'calc(100dvh - 1.5rem - env(safe-area-inset-top) - env(safe-area-inset-bottom))' }}
            role="menu"
            aria-label={t('summary.actionsSession')}
          >
            <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
              <span className="h-1 w-9 rounded-full bg-border" />
            </div>
            <div className="divide-y divide-border-subtle">
              {hasSwapPlayers && (
                <button
                  type="button"
                  onClick={onEnterSwapMode}
                  className="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-fg hover:bg-elevated/70 transition-colors focus-ring"
                  role="menuitem"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon name="rotate" size={16} className="text-accent shrink-0" />
                    <span className="truncate">{stripGlyph(t('legacy.actions.swapPlayers'))}</span>
                  </span>
                  <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
                </button>
              )}
              {hasSwapTeams && (
                <button
                  type="button"
                  onClick={onEnterTeamSwapMode}
                  className="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-fg hover:bg-elevated/70 transition-colors focus-ring"
                  role="menuitem"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon name="players" size={16} className="text-fg-dim shrink-0" />
                    <span className="truncate">{stripGlyph(t('legacy.actions.swapTeam'))}</span>
                  </span>
                  <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
                </button>
              )}
              {hasReplacePlayer && (
                <button
                  type="button"
                  onClick={onEnterReplaceMode}
                  className="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-fg hover:bg-elevated/70 transition-colors focus-ring"
                  role="menuitem"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon name="sync" size={16} className="text-fg-dim shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate">{stripGlyph(t('legacy.actions.replacePlayer'))}</span>
                      <span className="block text-2xs text-fg-dim font-normal">{t('legacy.actions.replacePlayerHint')}</span>
                    </span>
                  </span>
                  <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
                </button>
              )}
              {hasChangePlayer && (
                <button
                  type="button"
                  onClick={onEnterChangeMode}
                  className="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-fg hover:bg-elevated/70 transition-colors focus-ring"
                  role="menuitem"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon name="user" size={16} className="text-fg-dim shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate">{stripGlyph(t('legacy.actions.changePlayer'))}</span>
                      <span className="block text-2xs text-fg-dim font-normal">{t('legacy.actions.changePlayerHint')}</span>
                    </span>
                  </span>
                  <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
                </button>
              )}
              {hasSwapSlots && (
                <button
                  type="button"
                  onClick={onEnterSlotSwapMode}
                  className="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-fg hover:bg-elevated/70 transition-colors focus-ring"
                  role="menuitem"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon name="sessions" size={16} className="text-fg-dim shrink-0" />
                    <span className="truncate">{stripGlyph(t('legacy.actions.switchSlot'))}</span>
                  </span>
                  <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
                </button>
              )}
              {hasSetAbsent && (
                <button
                  type="button"
                  onClick={onEnterAbsentMode}
                  className="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-error hover:bg-elevated/70 transition-colors focus-ring"
                  role="menuitem"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon name="user" size={16} className="shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate">{t('legacy.markAbsent')}</span>
                      <span className="block text-2xs text-fg-dim font-normal">{t('legacy.actions.wholeSession')}</span>
                    </span>
                  </span>
                  <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
                </button>
              )}
              {hasSetSkipped && (
                <button
                  type="button"
                  onClick={onEnterSkipMode}
                  className="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium text-warning hover:bg-elevated/70 transition-colors focus-ring"
                  role="menuitem"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon name="alert" size={16} className="shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate">{stripGlyph(t('legacy.actions.skipInGame'))}</span>
                      <span className="block text-2xs text-fg-dim font-normal">{t('legacy.actions.skipInGameHint')}</span>
                    </span>
                  </span>
                  <Icon name="chevron-right" size={14} className="text-fg-dim/70 shrink-0" />
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
