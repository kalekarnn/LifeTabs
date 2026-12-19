import { Flag } from 'lucide-react';
import type { JourneyMilestone } from '../../types/lifetabs';
import { Card, CardContent } from '../ui/Card';

interface MilestonesPanelProps {
  milestones: JourneyMilestone[];
}

export function MilestonesPanel({ milestones }: MilestonesPanelProps) {
  return (
    <Card>
      <CardContent className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Flag className="w-4 h-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-zinc-100">Personal Milestones</h2>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Significant turning points across your exploration and knowledge curation
            </p>
          </div>
          <span className="text-xs text-zinc-400 font-mono tabular-nums">
            {milestones.length} reached
          </span>
        </div>

        {milestones.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-500">
            Milestones appear automatically as you explore topics, cross categories, and save memories.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {milestones.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-white/[0.06] bg-[#11131B] p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-zinc-100">{m.title}</h3>
                  <span className="text-[11px] text-zinc-500 font-mono tabular-nums shrink-0">
                    {m.dateKey}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">{m.description}</p>
                <p className="text-[11px] text-indigo-300/90 font-mono tabular-nums">
                  {Object.entries(m.supportingMetrics)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ')}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
