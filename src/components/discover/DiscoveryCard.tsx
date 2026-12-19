import { useState } from 'react';
import type { Discovery, DiscoveryFeedbackType, DiscoveryType } from '../../types/lifetabs';
import { DiscoveryEvidencePanel } from './DiscoveryEvidencePanel';
import { DiscoveryFeedbackControls } from './DiscoveryFeedbackControls';

export interface SpecializedDiscoveryCardProps {
  discovery: Discovery;
  onMarkRead: (id: string) => void;
  onFeedback: (id: string, feedbackType: DiscoveryFeedbackType) => void;
  onSaveMemory?: (discovery: Discovery) => void;
  onPrimaryAction: (discovery: Discovery) => void;
  onOpenPage?: (normalizedUrl: string) => void;
}

const TYPE_LABELS: Record<DiscoveryType, string> = {
  TRENDING_TOPIC: 'Trending Topic',
  NEW_TOPIC: 'New Topic',
  RECURRING_INTEREST: 'Recurring Interest',
  INTEREST_SHIFT: 'Interest Shift',
  CONNECTED_INTERESTS: 'Connected Interests',
  REDISCOVER_PAGE: 'Rediscover Page',
  REDISCOVER_MEMORY: 'Rediscover Memory',
  CATEGORY_EXPLORATION: 'Category Exploration',
  TOPIC_DIVERSITY: 'Exploration Breadth',
  WEEKLY_HIGHLIGHT: 'Weekly Highlight',
  MONTHLY_HIGHLIGHT: 'Monthly Highlight',
};

const CONFIDENCE_TEXT: Record<Discovery['confidence'], string> = {
  high: 'text-emerald-400',
  medium: 'text-indigo-300',
  low: 'text-zinc-400',
};

export function DiscoveryCard({
  discovery,
  onMarkRead,
  onFeedback,
  onSaveMemory,
  onPrimaryAction,
  onOpenPage,
}: SpecializedDiscoveryCardProps) {
  const [showEvidence, setShowEvidence] = useState(false);

  const handleToggleEvidence = () => {
    const next = !showEvidence;
    setShowEvidence(next);
    if (next && discovery.status === 'unread') {
      onMarkRead(discovery.id);
    }
  };

  return (
    <article
      className={`rounded-xl border bg-[#0E1017] p-5 transition-colors ${
        discovery.status === 'unread'
          ? 'border-indigo-500/30'
          : 'border-white/[0.07]'
      }`}
    >
      {/* Inline metadata header — no static pill boxes */}
      <div className="flex items-center justify-between gap-3 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          {discovery.status === 'unread' && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0"
              aria-label="Unread discovery"
            />
          )}
          <span className="font-mono uppercase tracking-wider text-zinc-400 truncate">
            {TYPE_LABELS[discovery.type]}
          </span>
          {discovery.relatedCategoryNames[0] && (
            <>
              <span className="text-zinc-600" aria-hidden="true">·</span>
              <span className="text-zinc-400 truncate">{discovery.relatedCategoryNames[0]}</span>
            </>
          )}
        </div>

        <span className={`font-mono shrink-0 ${CONFIDENCE_TEXT[discovery.confidence]}`}>
          {discovery.confidence} confidence
        </span>
      </div>

      {/* Editorial headline + explanation */}
      <div className="mt-2.5 space-y-1.5">
        <h3 className="text-[15px] font-semibold text-zinc-100 leading-snug">
          {discovery.title}
        </h3>
        <p className="text-xs font-mono tabular-nums text-indigo-300/90">
          {discovery.subtitle}
        </p>
        <p className="text-xs text-zinc-400 leading-relaxed">
          {discovery.explanation}
        </p>
      </div>

      {/* Compact inline metrics strip */}
      {discovery.evidence.metrics.length > 0 && (
        <div className="mt-3 pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-x-5 gap-y-2">
          {discovery.evidence.metrics.slice(0, 3).map((m) => (
            <div key={m.label} className="flex items-baseline gap-1.5">
              <span className="text-[11px] text-zinc-500">{m.label}:</span>
              <span className="text-xs font-mono tabular-nums font-medium text-zinc-200">
                {m.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {showEvidence && (
        <DiscoveryEvidencePanel discovery={discovery} onOpenPage={onOpenPage} />
      )}

      <DiscoveryFeedbackControls
        discovery={discovery}
        showEvidence={showEvidence}
        onToggleEvidence={handleToggleEvidence}
        onFeedback={onFeedback}
        onSaveMemory={onSaveMemory}
        onPrimaryAction={(d) => {
          if (d.status === 'unread') onMarkRead(d.id);
          onPrimaryAction(d);
        }}
      />
    </article>
  );
}
