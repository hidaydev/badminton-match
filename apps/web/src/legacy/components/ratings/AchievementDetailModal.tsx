// src/components/ratings/AchievementDetailModal.tsx — FigCraft 04.3 minimalist
// achievement detail sheet. The hero is the hexagonal medal from the v2.7.1 badge
// art (one metal tone per rank, no blur glow blobs, no rainbow gradients).
import { Overlay } from '@/components/Overlay'
import { Button } from '@/components/Button'
import AchievementBadge from './AchievementBadge'
import { isEventKey, MEDAL_TIER_COUNT, medalIcon, medalTierName, seedFromKey } from '../../utils/achievementBadge'
import type { AchievementRow } from '../../queries/endpoints'
import { t } from '../../../i18n'

interface AchievementDetailModalProps {
  achievement: AchievementRow | null
  onClose: () => void
}

export default function AchievementDetailModal({
  achievement,
  onClose,
}: AchievementDetailModalProps) {
  if (!achievement) return null
  const a = achievement
  const tierLevel = a.tierLevel ?? 0
  const thresholds = a.thresholds ?? []
  const isMilestone = thresholds.length > 0 && tierLevel > 0
  const isEvent = isEventKey(a.key)
  const seed = seedFromKey(a.key)

  const showsCount = a.key === 'medal:rank_streak' && a.value != null
  const nextTarget = a.nextTarget ?? (tierLevel < thresholds.length ? thresholds[tierLevel] : null)
  const prevTarget = tierLevel > 1 && thresholds[tierLevel - 2] ? thresholds[tierLevel - 2] : 0
  const currentValue = a.value ?? 0
  let progressPercent = 0
  if (showsCount && nextTarget && nextTarget > prevTarget && currentValue >= prevTarget) {
    progressPercent = Math.min(
      100,
      Math.max(0, Math.round(((currentValue - prevTarget) / (nextTarget - prevTarget)) * 100)),
    )
  }

  const tierSummary = isEvent
    ? t('legacy.achievement.tournamentMedal')
    : isMilestone
      ? t('legacy.achievement.tierPill', { tier: medalTierName(tierLevel), level: tierLevel, total: thresholds.length })
      : t('legacy.achievement.achievement')

  return (
    <Overlay
      onClose={onClose}
      title={a.title}
      description={<span className="text-2xs font-mono font-medium tabular-nums">{tierSummary}</span>}
      closeLabel={t('common.close')}
      footer={
        <Button variant="secondary" className="w-full" onClick={onClose}>
          {t('common.close')}
        </Button>
      }
    >
      <div className="flex flex-col">
        {/* Centered hero medal & details */}
        <div className="flex flex-col items-center py-4 text-center">
          <div className="mb-1">
            <AchievementBadge
              icon={medalIcon(a.key)}
              tierLevel={tierLevel || undefined}
              seed={seed}
              title={a.title}
              width={96}
            />
          </div>

          {a.detail && (
            <p className="mt-3 text-xs font-mono font-semibold text-accent tabular-nums">
              {a.detail}
            </p>
          )}

          {a.note && (
            <p className="mt-1.5 text-xs leading-relaxed text-fg-dim">
              {a.note}
            </p>
          )}
        </div>

        {/* Matte Milestone Ladder */}
        {isMilestone && (
          <div className="flex flex-col gap-3 border-t border-border-subtle py-4">
            <div className="flex items-center justify-between text-2xs font-mono text-fg-dim tabular-nums">
              <span>{t('legacy.achievement.milestoneLadder')}</span>
              <span className="text-fg font-semibold">
                {t('legacy.achievement.completed', { level: tierLevel, total: thresholds.length })}
              </span>
            </div>

            <div className="relative pt-1">
              {thresholds.length > 1 && (
                <div
                  className="pointer-events-none absolute top-4 -translate-y-1/2 h-0.5 bg-border-subtle"
                  style={{
                    left: `calc(50% / ${thresholds.length})`,
                    right: `calc(50% / ${thresholds.length})`,
                  }}
                >
                  {tierLevel > 1 && (
                    <div
                      className="h-full bg-accent"
                      style={{
                        width: `${Math.min(100, Math.max(0, ((tierLevel - 1) / (thresholds.length - 1)) * 100))}%`,
                      }}
                    />
                  )}
                </div>
              )}

              <div
                className="relative grid"
                style={{ gridTemplateColumns: `repeat(${thresholds.length}, minmax(0, 1fr))` }}
              >
                {thresholds.map((target, i) => {
                  const level = i + 1
                  const achieved = level <= tierLevel
                  const isCurrent = level === tierLevel
                  const tierName = level <= MEDAL_TIER_COUNT ? medalTierName(level) : t('legacy.achievement.tierLevel', { level })
                  const label = a.key === 'medal:rank' ? `#${target}` : `${target}`

                  return (
                    <div
                      key={level}
                      role="group"
                      className="flex flex-col items-center gap-1 px-0.5"
                      aria-label={`${tierName} ${label}`}
                    >
                      <span
                        className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full border text-2xs font-mono font-bold tabular-nums ${
                          isCurrent
                            ? 'border-accent bg-accent text-ground'
                            : achieved
                              ? 'border-accent/60 bg-elevated text-accent'
                              : 'border-border-subtle bg-elevated text-fg-dim'
                        }`}
                      >
                        {level}
                      </span>
                      <span className={`text-2xs leading-none ${achieved ? 'text-fg' : 'text-fg-dim'}`}>
                        {tierName}
                      </span>
                      <span className={`text-2xs font-mono tabular-nums ${achieved ? 'font-semibold text-fg' : 'text-fg-dim'}`}>
                        {label}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>

            {tierLevel < thresholds.length && nextTarget && (
              <div className="rounded-xl border border-border-subtle bg-elevated/50 px-3 py-2">
                <div className="flex items-center justify-between text-2xs">
                  <span className="text-fg-dim">
                    {t('legacy.achievement.next')}{' '}
                    <span className="font-semibold text-fg">
                      {medalTierName(tierLevel + 1)}{' '}
                      <span className="font-mono tabular-nums">
                        ({a.key === 'medal:rank' ? `#${nextTarget}` : nextTarget})
                      </span>
                    </span>
                  </span>
                  {showsCount && (
                    <span className="font-mono font-semibold text-accent tabular-nums">
                      {a.value} / {nextTarget}
                    </span>
                  )}
                </div>
                {showsCount && (
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-ground">
                    <div
                      className="h-full rounded-full bg-accent transition-[width] duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Metadata rows */}
        {(a.earnedAt || seed) && (
          <dl className="divide-y divide-border-subtle border-t border-border-subtle text-xs">
            {a.earnedAt && (
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-fg-dim">{t('legacy.achievement.earnedOn')}</dt>
                <dd className="font-mono font-medium text-fg tabular-nums">
                  {a.earnedAt.slice(0, 10).split('-').reverse().join('-')}
                </dd>
              </div>
            )}
            {seed && (
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-fg-dim">{t('legacy.achievement.tournamentId')}</dt>
                <dd className="font-mono text-2xs text-fg-dim truncate">{seed}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </Overlay>
  )
}
