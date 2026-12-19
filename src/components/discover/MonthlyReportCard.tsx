import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { MonthlyIntelligenceReport } from '../../types/lifetabs';

interface MonthlyReportCardProps {
  reports: MonthlyIntelligenceReport[];
  selectedPeriodKey: string | null;
  onSelectPeriod: (periodKey: string) => void;
  onSelectTopic?: (topicId: string) => void;
}

export function MonthlyReportCard({
  reports,
  selectedPeriodKey,
  onSelectPeriod,
  onSelectTopic,
}: MonthlyReportCardProps) {
  if (reports.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-6 text-xs text-zinc-400">
        Monthly Intelligence Reports are currently disabled in Discover settings.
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
      <div className="px-6 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-sky-400">
            Monthly Intelligence Report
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
            aria-label="Previous month report"
            className="h-8 w-8 rounded-lg border border-white/[0.08] bg-[#11131B] flex items-center justify-center text-zinc-300 hover:bg-white/[0.06] disabled:opacity-35 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2.5 text-xs font-mono tabular-nums text-zinc-400">
            {currentIdx === 0 ? 'Current Month' : `${currentIdx}m ago`}
          </span>
          <button
            type="button"
            disabled={!hasNewer}
            onClick={() => hasNewer && onSelectPeriod(reports[currentIdx - 1].periodKey)}
            aria-label="Next month report"
            className="h-8 w-8 rounded-lg border border-white/[0.08] bg-[#11131B] flex items-center justify-center text-zinc-300 hover:bg-white/[0.06] disabled:opacity-35 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {report.insufficientData ? (
        <div className="p-6 text-xs text-zinc-400">
          Not enough local browsing records in {report.label} to build a monthly report.
        </div>
      ) : (
        <div className="p-6 space-y-6">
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
              <p className="text-[11px] text-zinc-500">Active Days</p>
              <p className="text-xl font-mono tabular-nums font-semibold text-zinc-100 mt-1">
                {report.activeDaysCount}
              </p>
              <p className="text-[11px] font-mono text-zinc-500 mt-0.5">
                {report.categoriesExploredCount} categories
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

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Monthly Category Distribution
              </h3>
              <div className="space-y-2.5">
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
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Long-Horizon Topic Shifts
              </h3>
              {report.topTopics.length > 0 && (
                <div className="divide-y divide-white/[0.05] border-t border-white/[0.06]">
                  {report.topTopics.slice(0, 5).map((t) => (
                    <div key={t.id} className="py-2 flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectTopic?.(t.id)}
                        className="text-zinc-200 hover:text-indigo-300 truncate text-left transition-colors"
                      >
                        {t.name}
                      </button>
                      <span className="font-mono tabular-nums text-zinc-400">
                        {t.visits} visits · {t.uniqueDomains} domains
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {report.decliningTopics.length > 0 && (
                <div className="pt-2 border-t border-white/[0.06]">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Cooled Down This Month
                  </p>
                  <p className="text-xs text-zinc-400 mt-1">
                    {report.decliningTopics
                      .map((t) => `${t.name} (${t.previousVisits} -> ${t.visits})`)
                      .join(' · ')}
                  </p>
                </div>
              )}

              {report.highlights.length > 0 && (
                <ul className="pt-2 border-t border-white/[0.06] space-y-1 text-xs text-zinc-300">
                  {report.highlights.map((line) => (
                    <li key={line} className="flex items-start gap-2">
                      <span className="text-sky-400 mt-0.5">·</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
