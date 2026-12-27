import { Card } from '../../../components/Card'
import Icon from '../../../components/Icon'

interface ChampionCardProps {
  label: string
  name: string
  subtitle?: string
}

export default function ChampionCard({ label, name, subtitle }: ChampionCardProps) {
  return (
    <Card padding="md" radius="xl" className="border-accent/40 flex items-center gap-3.5">
      <div className="w-12 h-12 rounded-xl bg-accent/12 border border-accent/30 flex items-center justify-center shrink-0">
        <Icon name="tournament" size={22} className="text-accent" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-accent">{label}</p>
        <p className="text-base font-bold text-fg truncate mt-0.5">{name}</p>
        {subtitle && (
          <p className="text-xs font-mono text-fg-dim tabular-nums mt-0.5">{subtitle}</p>
        )}
      </div>
    </Card>
  )
}
