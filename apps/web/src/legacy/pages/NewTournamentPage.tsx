// src/pages/NewTournamentPage.tsx: choose tournament format.
import { useNavigate } from '../router'
import Icon from '../../components/Icon'
import { Card } from '../../components/Card'
import { t } from '../../i18n'

export default function NewTournamentPage() {
  const navigate = useNavigate()

  const options = [
    {
      format: 'classic' as const,
      title: t('legacy.newTournament.classicTitle'),
      desc: t('legacy.newTournament.classicDesc'),
      icon: 'tournament' as const,
      to: '/tournaments/new/classic',
    },
    {
      format: 'team' as const,
      title: t('legacy.newTournament.teamTitle'),
      desc: t('legacy.newTournament.teamDesc'),
      icon: 'players' as const,
      to: '/tournaments/new/team',
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-bold tracking-tight text-fg sm:text-xl">{t('legacy.newTournament.title')}</h1>
        <p className="text-xs text-fg-dim">{t('legacy.newTournament.subtitle')}</p>
      </div>

      <div className="flex flex-col gap-3">
        {options.map((o) => (
          <Card
            as="button"
            variant="interactive"
            padding="md"
            radius="xl"
            className="flex items-center gap-3.5 group"
            key={o.format}
            onClick={() => navigate(o.to)}
          >
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-elevated border border-border-subtle text-accent">
              <Icon name={o.icon} size={20} />
            </div>

            <div className="flex flex-col gap-0.5 flex-1 min-w-0">
              <span className="text-sm font-semibold text-fg leading-snug">
                {o.title}
              </span>
              <span className="text-xs text-fg-dim leading-snug">{o.desc}</span>
            </div>

            <Icon name="chevron-right" size={16} className="text-fg-dim group-hover:text-fg transition-colors shrink-0" />
          </Card>
        ))}
      </div>
    </div>
  )
}
