import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import AchievementDetailModal from './AchievementDetailModal'
import type { AchievementRow } from '../../queries/endpoints'
import { medalTierName } from '../../utils/achievementBadge'
import { t } from '../../../i18n'

const milestone: AchievementRow = {
  key: 'medal:sessions',
  kind: 'milestone',
  title: 'Regular',
  detail: 'Attend 10 sessions.',
  earnedAt: '2026-10-01T10:00:00Z',
  tierLevel: 3,
  thresholds: [5, 10, 20, 40, 80],
}

const event: AchievementRow = {
  key: 'tournament:champion',
  kind: 'event',
  title: 'Piala Kota',
  detail: 'Tournament medal',
  earnedAt: '2026-10-12T10:00:00Z',
  tierLevel: 1,
}

describe('AchievementDetailModal', () => {
  it('draws the milestone ladder as one medal per rung, with no header labels', () => {
    render(<AchievementDetailModal achievement={milestone} onClose={vi.fn()} />)

    const rungs = [1, 2, 3, 4, 5].map((level) =>
      screen.getByRole('group', { name: `${medalTierName(level)} ${milestone.thresholds?.[level - 1]}` }),
    )
    expect(rungs).toHaveLength(5)
    for (const rung of rungs) {
      expect(rung.querySelector('svg')).not.toBeNull()
    }

    expect(screen.queryByText(t('legacy.achievement.milestoneLadder'))).toBeNull()
    expect(screen.queryByText(t('legacy.achievement.completed', { level: 3, total: 5 }))).toBeNull()
  })

  it('shows no subtitle under the title and no tournament id row', () => {
    render(<AchievementDetailModal achievement={milestone} onClose={vi.fn()} />)

    expect(screen.queryByText(t('legacy.achievement.tierPill', { tier: medalTierName(3), level: 3, total: 5 }))).toBeNull()
    expect(screen.queryByText(t('legacy.achievement.tournamentId'))).toBeNull()
    expect(screen.getByText(t('legacy.achievement.earnedOn'))).toBeInTheDocument()
  })

  it('has no "Next" progress box under the ladder', () => {
    render(<AchievementDetailModal achievement={milestone} onClose={vi.fn()} />)

    expect(screen.queryByText(/Next/)).toBeNull()
  })

  it('shows a tournament medal with no "Tournament medal" label and no tournament id', () => {
    render(<AchievementDetailModal achievement={event} onClose={vi.fn()} />)

    expect(screen.getByText('Piala Kota')).toBeInTheDocument()
    expect(screen.queryByText(t('legacy.achievement.tournamentMedal'))).toBeNull()
    expect(screen.queryByText('Tournament medal')).toBeNull()
    expect(screen.queryByText(t('legacy.achievement.tournamentId'))).toBeNull()
  })
})
