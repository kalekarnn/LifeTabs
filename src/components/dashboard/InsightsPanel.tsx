import type { StructuredInsight } from '../../types/lifetabs';

interface InsightsPanelProps {
  insights: StructuredInsight[];
}

const CONFIDENCE_LABELS: Record<'high' | 'medium' | 'low', string> = {
  high: 'High evidence',
  medium: 'Moderate evidence',
  low: 'Early signal',
};

export function InsightsPanel({ insights }: InsightsPanelProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-zinc-100">Insights</h2>
        <span className="text-xs text-zinc-500">Grounded strictly in local records</span>
      </div>

      {insights.length === 0 ? (
        <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-5 py-6 text-xs text-zinc-400 leading-relaxed">
          Not enough visit volume in this period to surface reliable patterns yet. Explore at least 3 visits across websites or switch to 7D / 30D.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {insights.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-4 py-3.5 space-y-1.5"
            >
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-xs font-semibold text-zinc-100 leading-snug">
                  {item.title}
                </p>
                <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                  {item.confidence ? `${CONFIDENCE_LABELS[item.confidence]} · ` : ''}
                  {item.timePeriod}
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">{item.description}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
