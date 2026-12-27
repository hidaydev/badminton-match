// src/components/TierBadge.tsx: the player tier as a text pill (the v2.8.0 look).
// The hexagonal tier medal is TierMedal, kept for the achievement badge preview.

const TIER_BADGE_COLORS: Record<string, string> = {
  D: 'bg-elevated text-fg-dim border-border',
  'D+': 'bg-elevated text-fg border-border',
  C: 'bg-info/15 text-info border-info/30',
  'C+': 'bg-info/20 text-info border-info/45',
  B: 'bg-warning/15 text-warning border-warning/30',
  'B+': 'bg-warning/20 text-warning border-warning/45',
  A: 'bg-accent/15 text-accent border-accent/40',
  'A+': 'bg-accent/25 text-accent border-accent/60',
}

export function TierBadge({ tier, size = 'sm' }: { tier: string; size?: 'sm' | 'md' }) {
  const color = TIER_BADGE_COLORS[tier] ?? TIER_BADGE_COLORS.D
  const pad = size === 'md' ? 'px-2 py-0.5 text-xs' : 'px-1.5 py-0.5 text-2xs'
  return (
    <span
      className={`inline-flex items-center justify-center min-w-6 rounded border font-mono font-bold ${pad} ${color}`}
      title={`Tier ${tier}`}
    >
      {tier}
    </span>
  )
}
