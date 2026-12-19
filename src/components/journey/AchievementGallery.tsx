import { Award, CheckCircle2, Lock } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  AchievementCategory,
  AchievementStatus,
  AchievementTier,
  AchievementViewItem,
} from '../../types/lifetabs';
import { Card, CardContent } from '../ui/Card';

interface AchievementGalleryProps {
  achievements: AchievementViewItem[];
}

type CategoryFilter = 'all' | AchievementCategory;
type StatusFilter = 'all' | AchievementStatus;

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'discovery', label: 'Discovery' },
  { id: 'learning', label: 'Learning' },
  { id: 'diversity', label: 'Diversity' },
  { id: 'memory', label: 'Memory' },
  { id: 'consistency', label: 'Consistency' },
];

const TIER_COLORS: Record<AchievementTier, string> = {
  bronze: 'text-amber-400',
  silver: 'text-zinc-200',
  gold: 'text-yellow-300',
  platinum: 'text-sky-300',
};

export function AchievementGallery({ achievements }: AchievementGalleryProps) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const unlockedCount = useMemo(
    () => achievements.filter((a) => a.status === 'unlocked').length,
    [achievements]
  );

  const filtered = useMemo(() => {
    return achievements
      .filter((a) => {
        if (categoryFilter !== 'all' && a.definition.category !== categoryFilter) return false;
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const order = { unlocked: 0, in_progress: 1, locked: 2 };
        const diff = order[a.status] - order[b.status];
        if (diff !== 0) return diff;
        if (a.status === 'unlocked' && b.status === 'unlocked') {
          return (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0);
        }
        return b.percent - a.percent;
      });
  }, [achievements, categoryFilter, statusFilter]);

  return (
    <Card>
      <CardContent className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-300" />
              <h2 className="text-sm font-semibold text-zinc-100">Achievement Gallery</h2>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Earned through curiosity, topic depth, category diversity, and intentional saving.
            </p>
          </div>
          <span className="text-xs text-zinc-300 font-mono tabular-nums">
            {unlockedCount} / {achievements.length} unlocked
          </span>
        </div>

        {/* Category & Status Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Achievement categories">
            {CATEGORY_TABS.map((tab) => {
              const active = categoryFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/35'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Filter achievements by status"
            className="h-8 px-2.5 rounded-lg bg-[#141722] border border-white/[0.1] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All States</option>
            <option value="unlocked">Unlocked</option>
            <option value="in_progress">In Progress</option>
            <option value="locked">Locked</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-500">
            No achievements match the selected filters.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filtered.map((item) => {
              const { definition: def } = item;
              const isUnlocked = item.status === 'unlocked';
              return (
                <div
                  key={def.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                    isUnlocked
                      ? 'border-indigo-500/30 bg-[#121521]'
                      : 'border-white/[0.06] bg-[#101219] opacity-85'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium capitalize text-zinc-500">
                          <span className={TIER_COLORS[def.tier]}>{def.tier}</span>
                          {' · '}
                          <span>{def.category}</span>
                        </p>
                        <h3 className="text-sm font-semibold text-zinc-100 mt-0.5 truncate">
                          {def.title}
                        </h3>
                      </div>
                      {isUnlocked ? (
                        <CheckCircle2
                          className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                          aria-label="Unlocked"
                        />
                      ) : (
                        <Lock
                          className="w-3.5 h-3.5 text-zinc-600 shrink-0 mt-0.5"
                          aria-label="Locked"
                        />
                      )}
                    </div>

                    <p className="text-xs text-zinc-400 leading-relaxed">{def.description}</p>
                  </div>

                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] text-zinc-500">{def.conditionText}</p>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className={isUnlocked ? 'text-emerald-400' : 'text-zinc-400'}>
                        {item.progress} / {item.target}
                      </span>
                      <span className="text-zinc-500">
                        {isUnlocked && item.unlockedAt
                          ? `Unlocked ${new Date(item.unlockedAt).toLocaleDateString()}`
                          : `${item.percent}%`}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isUnlocked ? 'bg-emerald-400' : 'bg-indigo-500/80'
                        }`}
                        style={{ width: `${item.percent}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
