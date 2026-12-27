// src/components/ratings/RatingTierBadge.tsx — badge tier 8-band (sticky).
import { TierBadge } from '../../../components/TierBadge'

// 8-tier badge (TIER_8_UNIFICATION). `tier` is players.tier (sticky, admin).
// Glicko was retired, so there is no derived rating tier any more.
export default function RatingTierBadge({ tier, size = 'sm' }: { tier: string; size?: 'sm' | 'md' }) {
  return <TierBadge tier={tier} size={size} />
}
