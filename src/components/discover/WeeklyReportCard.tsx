import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { WeeklyIntelligenceReport } from '../../types/lifetabs';

interface WeeklyReportCardProps {
  reports: WeeklyIntelligenceReport[];
  selectedPeriodKey: string | null;
  onSelectPeriod: (periodKey: string) => void;
  onSelectTopic?: (topicId: string) => void;
  onOpenPage?: (normalizedUrl: string) => void;
}

export function WeeklyReportCard({
  reports,
  selectedPeriodKey,
  onSelectPeriod,
  onSelectTopic,
  onOpenPage,
}: WeeklyReportCardProps) {
  if (reports.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-6 text-xs text-zinc-400">
        Weekly Intelligence Reports are currently disabled in Discover settings.
      </div>
    );
  }

  const currentIdx = Math.max(
    0,
    reports.findIndex((r) => r.periodKey === selectedPeriodKey)
  );
  const report = reports[currentIdx] ?? reports[0];
  const hasOlder = currentIdx < reports.length - 1;
  const hasNewer = currentIdx > 0;

  return (
    <section className="rounded-xl border border-white/[0.07] bg-[#0E1017] overflow-hidden">
      {/* Header with Week Stepper */}
      <div className="px-6 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-indigo-400">
            Weekly Intelligence Report
          </p>
          <h2 className="text-base font-semibold text-zinc-100 mt-0.5">
            {report.label}
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!hasOlder}
            onClick={() => hasOlder && onSelectPeriod(reports[currentIdx + 1].periodKey)}
            aria-label="Previous week report"
            className="h-8 w-8 rounded-lg border border-white/[0.08] bg-[#11131B] flex items-center justify-center text-zinc-300 hover:bg-white/[0.06] disabled:opacity-35 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2.5 text-xs font-mono tabular-nums text-zinc-400">
            {currentIdx === 0 ? 'Current Week' : `${currentIdx}w ago`}
          </span>
          <button
            type="button"
            disabled={!hasNewer}
            onClick={() => hasNewer && onSelectPeriod(reports[currentIdx - 1].periodKey)}
            aria-label="Next week report"
            className="h-8 w-8 rounded-lg border border-white/[0.08] bg-[#11131B] flex items-center justify-center text-zinc-300 hover:bg-white/[0.06] disabled:opacity-35 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {report.insufficientData ? (
        <div className="p-6 text-xs text-zinc-400">
          Not enough local activity recorded during {report.label} to summarize weekly topic shifts.
        </div>
      ) : (
        <div className="p-6 space-y-6">
          {/* 4 Tabular KPI Cells */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pb-5 border-b border-white/[0.06]">
            <div>
              <p className="text-[11px] text-zinc-500">Topics Explored</p>
              <p className="text-xl font-mono tabular-nums font-semibold text-zinc-100 mt-1">
                {report.topicsExploredCount}
              </p>
              <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
                {report.topicsComparison.displayLabel}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">New Topics</p>
              <p className="text-xl font-mono tabular-nums font-semibold text-zinc-100 mt-1">
                {report.newTopicsCount}
              </p>
              <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
                {report.newTopicsComparison.displayLabel}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">Categories Active</p>
              <p className="text-xl font-mono tabular-nums font-semibold text-zinc-100 mt-1">
                {report.categoriesExploredCount}
              </p>
              <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
                {report.activeDaysCount} active {report.activeDaysCount === 1 ? 'day' : 'days'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-zinc-500">Memories Saved</p>
              <p className="text-xl font-mono tabular-nums font-semibold text-zinc-100 mt-1">
                {report.savedMemoriesCount}
              </p>
              <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
                {report.memoriesComparison.displayLabel}
              </p>
            </div>
          </div>

          {/* Two-column Intelligence Details */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Category Mix + Key Highlights */}
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Category Mix
                </h3>
                {report.categoryMix.length === 0 ? (
                  <p className="text-xs text-zinc-500 mt-2">No categorized activity.</p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {report.categoryMix.map((cat) => (
                      <div key={cat.categoryId} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-200 flex items-center gap-2">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span>{cat.name}</span>
                          </span>
                          <span className="font-mono tabular-nums text-zinc-400">
                            {cat.percentage}% ({cat.visits})
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/[0.05] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(4, cat.percentage)}%`,
                              backgroundColor: cat.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {report.highlights.length > 0 && (
                <div className="pt-3 border-t border-white/[0.06] space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Grounded Summary
                  </h3>
                  <ul className="space-y-1.5 text-xs text-zinc-300 leading-relaxed">
                    {report.highlights.map((line) => (
                      <li key={line} className="flex items-start gap-2">
                        <span className="text-indigo-400 mt-0.5">·</span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Top Topics, Emerging & Rediscovery */}
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Top & Emerging Topics
                </h3>
                {report.topTopics.length === 0 ? (
                  <p className="text-xs text-zinc-500 mt-2">No distinct topics detected.</p>
                ) : (
                  <div className="mt-2 divide-y divide-white/[0.05] border-t border-white/[0.06]">
                    {report.topTopics.map((topic) => (
                      <div
                        key={topic.id}
                        className="py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectTopic?.(topic.id)}
                          className="text-zinc-200 hover:text-indigo-300 truncate text-left transition-colors"
                        >
                          {topic.name}
                        </button>
                        <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                          {topic.trendPercent !== null && (
                            <span
                              className={
                                topic.trendPercent >= 0 ? 'text-emerald-400' : 'text-zinc-500'
                              }
                            >
                              {topic.trendPercent >= 0 ? `+${topic.trendPercent}%` : `${topic.trendPercent}%`}
                            </span>
                          )}
                          <span className="text-zinc-400">{topic.visits} visits</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {report.rediscoveryHighlights.length > 0 && (
                <div className="pt-3 border-t border-white/[0.06] space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Worth Revisiting
                  </h3>
                  <div className="space-y-1.5">
                    {report.rediscoveryHighlights.map((item) => (
                      <button
                        key={item.normalizedUrl}
                        type="button"
                        onClick={() => onOpenPage?.(item.normalizedUrl)}
                        className="w-full text-left py-1.5 border-b border-white/[0.05] last:border-none hover:text-indigo-300 transition-colors"
                      >
                        <p className="text-xs text-zinc-200 truncate">{item.title}</p>
                        <p className="text-[11px] font-mono text-zinc-500 truncate">{item.reason}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {report.milestonesUnlocked.length > 0 && (
                <div className="pt-3 border-t border-white/[0.06]">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Milestones Reached
                  </p>
                  <p className="text-xs text-zinc-200 mt-1">
                    {report.milestonesUnlocked.join(' · ')}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
