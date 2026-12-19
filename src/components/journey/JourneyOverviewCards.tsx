import {
  Award,
  Bookmark,
  Compass,
  Flag,
  Flame,
  Layers,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { JourneyOverviewStats, StreakSummary } from '../../types/lifetabs';
import { Card, CardContent } from '../ui/Card';

interface JourneyOverviewCardsProps {
  overview: JourneyOverviewStats;
  streak: StreakSummary;
}

export function JourneyOverviewCards({ overview, streak }: JourneyOverviewCardsProps) {
  const cards = [
    {
      label: 'Current Streak',
      value: `${overview.currentStreak}d`,
      detail: streak.isPaused
        ? 'Tracking paused'
        : streak.todayQualified
        ? 'Active today'
        : `${streak.activeDaysLast7}/7 days this week`,
      tooltip: 'Consecutive local calendar days with meaningful topic exploration or saved memories.',
      icon: Flame,
      accent: overview.currentStreak > 0 ? 'text-amber-400' : 'text-zinc-500',
    },
    {
      label: 'Longest Streak',
      value: `${overview.longestStreak}d`,
      detail: `${streak.totalQualifyingDays} qualifying days total`,
      tooltip: 'Your personal record for consecutive days of balanced exploration.',
      icon: Trophy,
      accent: 'text-indigo-400',
    },
    {
      label: 'Topics Explored',
      value: String(overview.topicsExploredCount),
      detail: 'Distinct subjects recognized',
      tooltip: 'Total unique topics extracted from eligible browsing and saved memories.',
      icon: Compass,
      accent: 'text-sky-400',
    },
    {
      label: 'New Topics Discovered',
      value: String(overview.newTopicsDiscoveredCount),
      detail: 'In selected window',
      tooltip: 'Topics encountered for the first time during the active progress timeframe.',
      icon: Sparkles,
      accent: 'text-emerald-400',
    },
    {
      label: 'Categories Explored',
      value: String(overview.categoriesExploredCount),
      detail: 'Across 14 core domains',
      tooltip: 'Distinct non-Other knowledge categories visited across your exploration.',
      icon: Layers,
      accent: 'text-violet-400',
    },
    {
      label: 'Saved Memories',
      value: String(overview.savedMemoriesCount),
      detail: 'Preserved in My Memory',
      tooltip: 'Intentional bookmarks, notes, and references saved in your personal library.',
      icon: Bookmark,
      accent: 'text-teal-400',
    },
    {
      label: 'Achievements',
      value: `${overview.achievementsUnlockedCount}/${overview.achievementsTotalCount}`,
      detail: `${Math.round(
        (overview.achievementsUnlockedCount / Math.max(1, overview.achievementsTotalCount)) * 100
      )}% unlocked`,
      tooltip: 'Milestone badges earned through curiosity, depth, diversity, and consistency.',
      icon: Award,
      accent: 'text-amber-300',
    },
    {
      label: 'Personal Milestones',
      value: String(overview.milestonesCount),
      detail: 'Recorded turning points',
      tooltip: 'Key chronological moments across your local digital growth.',
      icon: Flag,
      accent: 'text-indigo-300',
    },
  ];

  return (
    <section aria-label="Journey overview metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.label} title={card.tooltip}>
            <CardContent className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-400 truncate">
                  {card.label}
                </span>
                <Icon className={`w-3.5 h-3.5 shrink-0 ${card.accent}`} />
              </div>
              <div className="text-2xl font-semibold tracking-tight text-zinc-100 font-mono tabular-nums">
                {card.value}
              </div>
              <p className="text-[11px] text-zinc-500 truncate">{card.detail}</p>
            </CardContent>
          </Card>
        );
      })}
    </section>
  );
}
