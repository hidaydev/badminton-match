// src/components/admin/AdminMenuGrid.tsx — grid card menu admin (home page).
// The cards point at /admin/* (separate pages). Settings and ratings are for
// community admins only; a host gets sessions and tournaments.
import { useNavigate } from '../../router'
import { useAdmin } from '../../context/AdminContext'
import Icon, { type IconName } from '../../../components/Icon'
import { Card } from '../../../components/Card'

type Item = { icon: IconName; label: string; desc: string; to: string; adminOnly?: boolean }

const ITEMS: Item[] = [
  { icon: 'unlock', label: 'Unlock Session', desc: 'Unlock & delete sessions', to: '/admin/sessions' },
  { icon: 'tournament', label: 'Tournament', desc: 'Delete tournaments', to: '/admin/tournaments' },
  { icon: 'ratings', label: 'Ratings', desc: 'Ingest, revert, rebuild', to: '/admin/ratings', adminOnly: true },
  { icon: 'admin', label: 'Settings', desc: 'Members, invites, join requests', to: '/settings', adminOnly: true },
]

export default function AdminMenuGrid() {
  const navigate = useNavigate()
  const { isAdminRole } = useAdmin()
  const items = ITEMS.filter((item) => !item.adminOnly || isAdminRole)

  return (
    <Card variant="flush" radius="xl">
      <div className="divide-y divide-border-subtle">
        {items.map((it) => (
          <button
            key={it.to}
            type="button"
            onClick={() => navigate(it.to)}
            className="w-full min-h-11 flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-elevated/60 active:bg-elevated focus-ring cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Icon name={it.icon} size={18} className="text-fg-dim shrink-0" />
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-medium text-fg leading-snug">{it.label}</span>
                <span className="text-xs text-fg-dim leading-snug truncate">{it.desc}</span>
              </div>
            </div>
            <Icon name="chevron-right" size={16} className="text-fg-dim shrink-0" />
          </button>
        ))}
      </div>
    </Card>
  )
}
