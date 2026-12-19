import { ExternalLink } from 'lucide-react';
import type { Discovery } from '../../types/lifetabs';
import { formatRelativeTime } from '../shared/Formatters';

interface DiscoveryEvidencePanelProps {
  discovery: Discovery;
  onOpenPage?: (normalizedUrl: string) => void;
}

export function DiscoveryEvidencePanel({
  discovery,
  onOpenPage,
}: DiscoveryEvidencePanelProps) {
  const { evidence } = discovery;

  return (
    <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-3 text-xs">
      <div className="space-y-1">
        <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          Reasoning & Local Signal
        </p>
        <p className="text-zinc-300 leading-relaxed">{discovery.whyShown}</p>
        <p className="text-[11px] text-zinc-500 font-mono">
          {evidence.timeframeLabel}
          {evidence.comparisonText ? ` · ${evidence.comparisonText}` : ''}
          {` · Rule: ${evidence.ruleSummary}`}
        </p>
      </div>

      {evidence.metrics.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {evidence.metrics.map((m) => (
            <div key={m.label} className="border-l border-white/[0.08] pl-2.5">
              <p className="text-[11px] text-zinc-500 truncate">{m.label}</p>
              <p className="text-xs font-mono tabular-nums font-semibold text-zinc-100 mt-0.5">
                {m.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {evidence.samplePages.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Supporting Local Pages
          </p>
          <div className="divide-y divide-white/[0.05] border-t border-white/[0.05]">
            {evidence.samplePages.map((page) => (
              <div
                key={page.normalizedUrl}
                className="py-1.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenPage?.(page.normalizedUrl)}
                    className="text-xs text-zinc-200 hover:text-indigo-300 truncate block text-left transition-colors"
                  >
                    {page.title}
                  </button>
                  <p className="text-[11px] text-zinc-500 font-mono truncate">
                    {page.domain} · {formatRelativeTime(page.lastVisitedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                    {page.visitCount}×
                  </span>
                  {onOpenPage && (
                    <button
                      type="button"
                      onClick={() => onOpenPage(page.normalizedUrl)}
                      aria-label={`Inspect ${page.title}`}
                      className="text-zinc-500 hover:text-zinc-200 transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
