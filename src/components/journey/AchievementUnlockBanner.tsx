import { Sparkles, X } from 'lucide-react';
import type { AchievementViewItem } from '../../types/lifetabs';

interface AchievementUnlockBannerProps {
  achievements: AchievementViewItem[];
  onAcknowledge: (ids: string[]) => void;
}

export function AchievementUnlockBanner({
  achievements,
  onAcknowledge,
}: AchievementUnlockBannerProps) {
  if (achievements.length === 0) return null;

  const ids = achievements.map((a) => a.definition.id);
  const first = achievements[0];

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-4 py-3 flex items-start justify-between gap-4"
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center shrink-0 mt-0.5">
          <Sparkles className="w-4 h-4 text-indigo-300" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-indigo-100">
            {achievements.length === 1
              ? `New Achievement Unlocked: ${first.definition.title}`
              : `${achievements.length} New Achievements Unlocked`}
          </p>
          <p className="text-xs text-indigo-200/85 mt-0.5 leading-relaxed">
            {achievements.length === 1
              ? `${first.definition.description} (${first.definition.conditionText})`
              : achievements.map((a) => a.definition.title).join(' · ')}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onAcknowledge(ids)}
        aria-label="Acknowledge unlocked achievements"
        className="px-2.5 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-xs font-medium text-indigo-100 inline-flex items-center gap-1.5 shrink-0 transition-colors"
      >
        <span>Acknowledge</span>
        <X className="w-3 h-3" />
      </button>
    </div>
  );
}
