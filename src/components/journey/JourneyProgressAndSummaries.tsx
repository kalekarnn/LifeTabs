import {
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  JourneyInsight,
  JourneyProgressPeriod,
  JourneySummaryPeriod,
  JourneyTrendPoint,
} from '../../types/lifetabs';
import { Card, CardContent } from '../ui/Card';

interface JourneyProgressAndSummariesProps {
  progressPeriod: JourneyProgressPeriod;
  progressTrend: JourneyTrendPoint[];
  weeklySummaries: JourneySummaryPeriod[];
  monthlySummaries: JourneySummaryPeriod[];
  insights: JourneyInsight[];
  reducedMotion: boolean;
  onChangePeriod: (period: JourneyProgressPeriod) => void;
}

const PERIOD_OPTIONS: Array<{ id: JourneyProgressPeriod; label: string }> = [
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: 'all', label: 'All Time' },
];

function SummaryCard({
  title,
  summaries,
}: {
  title: string;
  summaries: JourneySummaryPeriod[];
}) {
  const [index, setIndex] = useState(0);
  const clampedIdx = Math.min(index, Math.max(0, summaries.length - 1));
  const summary = summaries[clampedIdx];

  if (!summary) {
    return (
      <div className="rounded-xl border border-white/[0.06] bg-[#11131B] p-4">
        <p className="text-xs font-semibold text-zinc-200">{title}</p>
        <p className="text-xs text-zinc-500 mt-2">No summary data available yet.</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/[0.06] bg-[#11131B] p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-zinc-100">{title}</p>
          <p className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
            {summary.label}
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={clampedIdx >= summaries.length - 1}
            onClick={() => setIndex((i) => Math.min(summaries.length - 1, i + 1))}
            aria-label={`Older ${title}`}
            className="p-1.5 rounded-md border border-white/[0.08] bg-[#141722] text-zinc-300 hover:text-white disabled:opacity-35 disabled:pointer-events-none"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={clampedIdx <= 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            aria-label={`Newer ${title}`}
            className="p-1.5 rounded-md border border-white/[0.08] bg-[#141722] text-zinc-300 hover:text-white disabled:opacity-35 disabled:pointer-events-none"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {summary.insufficientData ? (
        <p className="text-xs text-zinc-500 py-3">
          Limited qualifying exploration recorded during this period.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg border border-white/[0.05] bg-[#0E1017] p-2.5">
              <p className="text-[10px] text-zinc-500">Qualifying Days</p>
              <p className="text-sm font-semibold text-zinc-100 font-mono tabular-nums mt-0.5">
                {summary.qualifyingDays}
              </p>
              <p className="text-[10px] text-zinc-500 truncate mt-0.5">
                {summary.qualifyingDaysComparison.displayLabel}
              </p>
            </div>

            <div className="rounded-lg border border-white/[0.05] bg-[#0E1017] p-2.5">
              <p className="text-[10px] text-zinc-500">Topics Explored</p>
              <p className="text-sm font-semibold text-sky-300 font-mono tabular-nums mt-0.5">
                {summary.topicsExplored}
              </p>
              <p className="text-[10px] text-zinc-500 truncate mt-0.5">
                {summary.topicsComparison.displayLabel}
              </p>
            </div>

            <div className="rounded-lg border border-white/[0.05] bg-[#0E1017] p-2.5">
              <p className="text-[10px] text-zinc-500">New Topics</p>
              <p className="text-sm font-semibold text-emerald-300 font-mono tabular-nums mt-0.5">
                {summary.newTopicsDiscovered}
              </p>
              <p className="text-[10px] text-zinc-500 mt-0.5">First-time finds</p>
            </div>

            <div className="rounded-lg border border-white/[0.05] bg-[#0E1017] p-2.5">
              <p className="text-[10px] text-zinc-500">Saved Memories</p>
              <p className="text-sm font-semibold text-indigo-300 font-mono tabular-nums mt-0.5">
                {summary.savedMemories}
              </p>
              <p className="text-[10px] text-zinc-500 font-mono tabular-nums mt-0.5">
                {summary.categoriesExplored} categories
              </p>
            </div>
          </div>

          <div className="space-y-1.5 pt-1 text-xs">
            {summary.topCategories.length > 0 && (
              <p className="text-zinc-400">
                <span className="text-zinc-500">Top categories: </span>
                <span className="text-zinc-200">
                  {summary.topCategories.map((c) => `${c.name} (${c.count})`).join(' · ')}
                </span>
              </p>
            )}
            {summary.topTopics.length > 0 && (
              <p className="text-zinc-400">
                <span className="text-zinc-500">Top topics: </span>
                <span className="text-zinc-200">
                  {summary.topTopics.map((t) => t.name).join(' · ')}
                </span>
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function JourneyProgressAndSummaries({
  progressPeriod,
  progressTrend,
  weeklySummaries,
  monthlySummaries,
  insights,
  reducedMotion,
  onChangePeriod,
}: JourneyProgressAndSummariesProps) {
  return (
    <div className="space-y-5">
      {/* Discovery & Exploration Trend Chart */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Topic Discovery & Exploration Growth
                </h2>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Daily unique topics explored vs new subjects discovered for the first time
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-white/[0.07] bg-[#11131B] p-1">
              {PERIOD_OPTIONS.map((opt) => {
                const active = progressPeriod === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangePeriod(opt.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      active
                        ? 'bg-indigo-500/20 text-indigo-200'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-60 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={progressTrend}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="journeyUniqueTopicsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366F1" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#6366F1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="journeyNewTopicsGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#34D399" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#34D399" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#71717A', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#71717A', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#141722',
                    borderColor: 'rgba(255,255,255,0.12)',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                    color: '#E4E4E7',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="uniqueTopics"
                  name="Unique Topics"
                  stroke="#818CF8"
                  strokeWidth={2}
                  fill="url(#journeyUniqueTopicsGrad)"
                  isAnimationActive={!reducedMotion}
                />
                <Area
                  type="monotone"
                  dataKey="newTopics"
                  name="New Topics Discovered"
                  stroke="#34D399"
                  strokeWidth={2}
                  fill="url(#journeyNewTopicsGrad)"
                  isAnimationActive={!reducedMotion}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Weekly & Monthly Summaries */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SummaryCard title="Weekly Summary" summaries={weeklySummaries} />
        <SummaryCard title="Monthly Summary" summaries={monthlySummaries} />
      </div>

      {/* Data-Grounded Journey Insights */}
      <Card>
        <CardContent className="p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Exploration Reflections</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {insights.map((insight) => (
              <div
                key={insight.id}
                className="rounded-xl border border-white/[0.06] bg-[#11131B] p-4 space-y-2"
              >
                <h3 className="text-xs font-semibold text-zinc-100">{insight.title}</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{insight.description}</p>
                <p className="text-[11px] text-zinc-500 font-mono tabular-nums pt-0.5">
                  {Object.entries(insight.supportingMetrics)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ')}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
