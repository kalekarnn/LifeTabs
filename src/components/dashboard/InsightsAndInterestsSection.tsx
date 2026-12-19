import { SlidersHorizontal, Star, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { INITIAL_CATEGORIES } from '../../db/schema';
import type { InterestAnalysisReport, TopicSummaryItem } from '../../types/lifetabs';

interface InsightsAndInterestsSectionProps {
  intelligence: InterestAnalysisReport;
  periodLabel: string;
  selectedTopicId: string | null;
  selectedCategoryId: string | null;
  onSelectTopic: (topicId: string | null) => void;
  onToggleImportant: (topicId: string, important: boolean) => void;
  onOpenReview: () => void;
}

const CATEGORY_COLOR_MAP = new Map(INITIAL_CATEGORIES.map((c) => [c.id, c.color]));

interface BarTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: TopicSummaryItem }>;
}

function TopicBarTooltip({ active, payload }: BarTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="rounded-lg border border-white/[0.1] bg-[#12141E] px-3 py-2 shadow-xl space-y-0.5">
      <p className="text-xs font-medium text-zinc-100">{item.name}</p>
      <p className="text-[11px] font-mono tabular-nums text-zinc-400">
        {item.visitCount} visits · {item.uniqueDomains}{' '}
        {item.uniqueDomains === 1 ? 'website' : 'websites'}
      </p>
      {item.parentTopicName && (
        <p className="text-[11px] text-zinc-500">Part of {item.parentTopicName}</p>
      )}
    </div>
  );
}

interface TimelineTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{ value?: number; name?: string }>;
}

function TopicTimelineTooltip({ active, label, payload }: TimelineTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-white/[0.1] bg-[#12141E] px-3 py-2 shadow-xl space-y-0.5">
      <p className="text-[11px] font-mono text-zinc-400">{label}</p>
      {payload.map((entry) => (
        <p key={entry.name} className="text-xs text-zinc-200 font-mono tabular-nums">
          {entry.name}: {entry.value ?? 0}
        </p>
      ))}
    </div>
  );
}

export function InsightsAndInterestsSection({
  intelligence,
  periodLabel,
  selectedTopicId,
  selectedCategoryId,
  onSelectTopic,
  onToggleImportant,
  onOpenReview,
}: InsightsAndInterestsSectionProps) {
  const categoryName = selectedCategoryId
    ? INITIAL_CATEGORIES.find((c) => c.id === selectedCategoryId)?.name
    : null;

  const topChartData = intelligence.topTopics.slice(0, 7);
  const hasTopicTimelineActivity = intelligence.topicTimeline.some((p) => p.topicVisits > 0);

  return (
    <section className="space-y-4 pt-2 border-t border-white/[0.06]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-100">
            Insights &amp; Interests
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Local topic extraction and interest patterns · {periodLabel}
            {categoryName ? ` · Filtered by ${categoryName}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {selectedTopicId && (
            <button
              type="button"
              onClick={() => onSelectTopic(null)}
              className="h-8 px-3 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25 transition-colors whitespace-nowrap shrink-0"
            >
              Clear topic filter
            </button>
          )}
          <button
            type="button"
            onClick={onOpenReview}
            className="h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
            <span>Review &amp; Correct</span>
          </button>
        </div>
      </div>

      {intelligence.insufficientData ? (
        <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-5 py-7 text-xs text-zinc-400 leading-relaxed">
          Not enough topic-indexed visits in this selection yet to surface reliable interest trends. Explore a few more pages or expand the date range to 7D or 30D.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Top Topics Horizontal Bar Chart + Topic Activity Over Time */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 rounded-xl border border-white/[0.07] bg-[#0E1017] p-5 flex flex-col">
              <div className="flex items-baseline justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">Top Topics</h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Select a bar to filter recent activity by topic
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-zinc-500">
                  {intelligence.totalTopicsCount} topics
                </span>
              </div>

              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                  >
                    <CartesianGrid stroke="rgba(255,255,255,0.05)" horizontal={false} />
                    <XAxis
                      type="number"
                      stroke="#52525B"
                      tick={{ fill: '#71717A', fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={132}
                      stroke="#52525B"
                      tick={{ fill: '#D4D4D8', fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      content={<TopicBarTooltip />}
                      cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                    />
                    <Bar
                      dataKey="visitCount"
                      radius={[0, 4, 4, 0]}
                      className="cursor-pointer"
                      onClick={(entry) => {
                        const tid = (entry as unknown as TopicSummaryItem)?.id;
                        if (tid) {
                          onSelectTopic(selectedTopicId === tid ? null : tid);
                        }
                      }}
                    >
                      {topChartData.map((item) => {
                        const baseColor = CATEGORY_COLOR_MAP.get(item.categoryId) ?? '#6366F1';
                        const dimmed = selectedTopicId !== null && selectedTopicId !== item.id;
                        return (
                          <Cell
                            key={item.id}
                            fill={baseColor}
                            fillOpacity={dimmed ? 0.25 : 0.9}
                          />
                        );
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-white/[0.07] bg-[#0E1017] p-5 flex flex-col">
              <div className="flex items-baseline justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">Topic Activity Over Time</h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Visits with extracted topics · {intelligence.explorationBreadth.label} breadth
                  </p>
                </div>
                <span
                  className="text-xs font-mono tabular-nums text-zinc-400"
                  title="Shannon diversity score across active topics (0–100)"
                >
                  Diversity {intelligence.explorationBreadth.entropyScore}/100
                </span>
              </div>

              {!hasTopicTimelineActivity ? (
                <div className="flex-1 flex items-center justify-center text-xs text-zinc-500">
                  No topic activity timestamps in this window.
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={intelligence.topicTimeline}
                      margin={{ top: 6, right: 10, left: -24, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="topicTrendFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        stroke="rgba(255,255,255,0.05)"
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        stroke="#52525B"
                        tick={{ fill: '#71717A', fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        stroke="#52525B"
                        tick={{ fill: '#71717A', fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip content={<TopicTimelineTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="topicVisits"
                        name="Topic Visits"
                        stroke="#38BDF8"
                        strokeWidth={2}
                        fill="url(#topicTrendFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Emerging & Recurring Interests + Topic Relationships + Discovered Topics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Emerging & Recurring Interests */}
            <div className="lg:col-span-5 rounded-xl border border-white/[0.07] bg-[#0E1017] p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Emerging &amp; Recurring Interests
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {intelligence.explorationBreadth.explanation}
                </p>
              </div>

              <div className="divide-y divide-white/[0.05]">
                {(intelligence.emergingInterests.length > 0 ||
                  intelligence.recurringInterests.length > 0) ? (
                  [...intelligence.emergingInterests, ...intelligence.recurringInterests]
                    .filter((item, idx, arr) => arr.findIndex((x) => x.id === item.id) === idx)
                    .slice(0, 6)
                    .map((topic) => (
                      <div
                        key={topic.id}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onSelectTopic(selectedTopicId === topic.id ? null : topic.id)
                          }
                          className="text-left min-w-0 flex-1 group"
                        >
                          <p className="font-medium text-zinc-200 group-hover:text-indigo-300 truncate transition-colors">
                            {topic.name}
                          </p>
                          <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
                            {topic.status === 'emerging' ? 'Emerging' : 'Recurring'} ·{' '}
                            {topic.visitCount} visits · {topic.trendLabel}
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => onToggleImportant(topic.id, !topic.important)}
                          aria-label={
                            topic.important
                              ? `Unmark ${topic.name} as important`
                              : `Mark ${topic.name} as important`
                          }
                          title={
                            topic.important
                              ? 'Important topic (click to unmark)'
                              : 'Mark topic as important'
                          }
                          className={`p-1.5 rounded-md transition-colors shrink-0 ${
                            topic.important
                              ? 'text-amber-300 bg-amber-500/10'
                              : 'text-zinc-600 hover:text-zinc-300'
                          }`}
                        >
                          <Star
                            className="w-3.5 h-3.5"
                            fill={topic.important ? 'currentColor' : 'none'}
                          />
                        </button>
                      </div>
                    ))
                ) : (
                  <p className="py-4 text-xs text-zinc-500">
                    Visit topics repeatedly across days or websites to establish recurring baselines.
                  </p>
                )}
              </div>

              {intelligence.decliningInterests.length > 0 && (
                <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                  <p className="text-[11px] font-medium text-zinc-400 flex items-center gap-1.5">
                    <TrendingUp className="w-3 h-3 text-zinc-500 rotate-180" />
                    <span>Lower activity vs prior baseline</span>
                  </p>
                  {intelligence.decliningInterests.slice(0, 2).map((d) => (
                    <p key={d.id} className="text-[11px] text-zinc-500">
                      {d.name} · {d.visitCount} visits vs {d.previousVisitCount} previously
                    </p>
                  ))}
                </div>
              )}
            </div>

            {/* Related Topic Pairs (2D Relationship Preview) */}
            <div className="lg:col-span-4 rounded-xl border border-white/[0.07] bg-[#0E1017] p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">Related Topics</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Topics frequently explored together on the same pages
                </p>
              </div>

              {intelligence.relatedTopicPairs.length === 0 ? (
                <p className="py-6 text-xs text-zinc-500">
                  No multi-topic page co-occurrences recorded in this range yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {intelligence.relatedTopicPairs.slice(0, 6).map((pair) => (
                    <div
                      key={`${pair.sourceId}-${pair.targetId}`}
                      className="space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-zinc-200 truncate">
                          {pair.sourceName}{' '}
                          <span className="text-zinc-500" aria-hidden="true">
                            ↔
                          </span>{' '}
                          {pair.targetName}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-zinc-400 shrink-0">
                          {pair.coOccurrenceCount}×
                        </span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-white/[0.05] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-indigo-500/80"
                          style={{ width: `${Math.max(12, Math.round(pair.strength * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recently Discovered Topics & Revisit Patterns */}
            <div className="lg:col-span-3 rounded-xl border border-white/[0.07] bg-[#0E1017] p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">Discovered Topics</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  First observed during {periodLabel.toLowerCase()}
                </p>
              </div>

              {intelligence.discoveredTopics.length === 0 ? (
                <p className="text-xs text-zinc-500 py-2">
                  No newly discovered topics in this selection.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.05]">
                  {intelligence.discoveredTopics.slice(0, 5).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTopic(selectedTopicId === t.id ? null : t.id)}
                      className="w-full text-left py-2 flex items-center justify-between gap-2 text-xs hover:text-indigo-300 transition-colors"
                    >
                      <span className="text-zinc-200 truncate">{t.name}</span>
                      <span className="font-mono tabular-nums text-[11px] text-zinc-500 shrink-0">
                        {t.visitCount}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {intelligence.revisitPatterns.length > 0 && (
                <div className="pt-2 border-t border-white/[0.06] space-y-2">
                  <p className="text-[11px] font-medium text-zinc-400">Revisit Patterns</p>
                  <div className="space-y-1.5">
                    {intelligence.revisitPatterns.slice(0, 3).map((pat, idx) => (
                      <div key={`${pat.kind}-${idx}`} className="text-[11px]">
                        <p className="text-zinc-300 truncate">{pat.label}</p>
                        <p className="text-zinc-500 font-mono truncate">
                          {pat.subtitle} · {pat.count}×
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
