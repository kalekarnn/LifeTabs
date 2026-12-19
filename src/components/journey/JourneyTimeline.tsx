import {
  Award,
  Bookmark,
  Compass,
  Flag,
  History,
  Layers,
  RotateCcw,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { JourneyEvent, JourneyEventType } from '../../types/lifetabs';
import { Button } from '../ui/Button';
import { Card, CardContent } from '../ui/Card';

interface JourneyTimelineProps {
  events: JourneyEvent[];
}

type EventFilter = 'all' | JourneyEventType;

const FILTER_OPTIONS: Array<{ id: EventFilter; label: string }> = [
  { id: 'all', label: 'All Events' },
  { id: 'milestone_reached', label: 'Milestones' },
  { id: 'achievement_unlocked', label: 'Achievements' },
  { id: 'first_topic', label: 'New Topics' },
  { id: 'new_category', label: 'Categories' },
  { id: 'first_memory', label: 'Memories' },
  { id: 'topic_return', label: 'Returns' },
];

function EventIcon({ type }: { type: JourneyEventType }) {
  switch (type) {
    case 'achievement_unlocked':
      return <Award className="w-3.5 h-3.5 text-amber-300" />;
    case 'milestone_reached':
      return <Flag className="w-3.5 h-3.5 text-indigo-400" />;
    case 'new_category':
      return <Layers className="w-3.5 h-3.5 text-violet-400" />;
    case 'first_memory':
      return <Bookmark className="w-3.5 h-3.5 text-teal-400" />;
    case 'topic_return':
      return <RotateCcw className="w-3.5 h-3.5 text-sky-400" />;
    case 'first_topic':
    default:
      return <Compass className="w-3.5 h-3.5 text-emerald-400" />;
  }
}

export function JourneyTimeline({ events }: JourneyTimelineProps) {
  const [filter, setFilter] = useState<EventFilter>('all');
  const [limit, setLimit] = useState(12);

  const filtered = useMemo(() => {
    if (filter === 'all') return events;
    return events.filter((e) => e.eventType === filter);
  }, [events, filter]);

  const visible = filtered.slice(0, limit);

  return (
    <Card>
      <CardContent className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-zinc-100">Exploration Timeline</h2>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Chronological highlights of topic discoveries, milestones, and return visits
            </p>
          </div>

          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as EventFilter);
              setLimit(12);
            }}
            aria-label="Filter journey timeline events"
            className="h-8 px-2.5 rounded-lg bg-[#141722] border border-white/[0.1] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            {FILTER_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {visible.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-500">
            No timeline highlights recorded for this filter yet.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
            {visible.map((ev) => (
              <div key={ev.id} className="py-3 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-[#141722] border border-white/[0.07] flex items-center justify-center shrink-0 mt-0.5">
                    <EventIcon type={ev.eventType} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-zinc-100">{ev.title}</p>
                    <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">{ev.description}</p>
                    {ev.supportingEvidence && (
                      <p className="text-[11px] text-zinc-500 mt-1 truncate">
                        {ev.supportingEvidence}
                      </p>
                    )}
                  </div>
                </div>
                <span className="text-[11px] text-zinc-500 font-mono tabular-nums shrink-0 mt-0.5">
                  {ev.eventDate}
                </span>
              </div>
            ))}
          </div>
        )}

        {filtered.length > visible.length && (
          <div className="pt-1 flex justify-center">
            <Button variant="secondary" onClick={() => setLimit((n) => n + 15)}>
              Show more ({filtered.length - visible.length} remaining)
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
