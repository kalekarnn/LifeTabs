import { BookmarkPlus, Eye, RotateCcw, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import type { Discovery, DiscoveryFeedbackType } from '../../types/lifetabs';

interface DiscoveryFeedbackControlsProps {
  discovery: Discovery;
  showEvidence: boolean;
  onToggleEvidence: () => void;
  onFeedback: (discoveryId: string, feedbackType: DiscoveryFeedbackType) => void;
  onSaveMemory?: (discovery: Discovery) => void;
  onPrimaryAction: (discovery: Discovery) => void;
}

export function DiscoveryFeedbackControls({
  discovery,
  showEvidence,
  onToggleEvidence,
  onFeedback,
  onSaveMemory,
  onPrimaryAction,
}: DiscoveryFeedbackControlsProps) {
  const isDismissed = discovery.status === 'dismissed';
  const canSaveAsMemory =
    Boolean(onSaveMemory) &&
    Boolean(discovery.actionTarget.normalizedUrl || discovery.evidence.samplePages[0]?.normalizedUrl) &&
    discovery.type !== 'REDISCOVER_MEMORY';

  return (
    <div className="pt-3 mt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {!isDismissed && (
          <>
            <button
              type="button"
              onClick={() => onPrimaryAction(discovery)}
              className="h-7 px-2.5 rounded-md bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-zinc-100 transition-colors whitespace-nowrap"
            >
              {discovery.actionTarget.label}
            </button>

            {canSaveAsMemory && (
              <button
                type="button"
                onClick={() => onSaveMemory?.(discovery)}
                className="h-7 px-2.5 rounded-md border border-white/[0.08] hover:bg-white/[0.06] text-xs text-zinc-300 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-indigo-400" />
                <span>Save Memory</span>
              </button>
            )}
          </>
        )}

        <button
          type="button"
          onClick={onToggleEvidence}
          aria-expanded={showEvidence}
          className={`h-7 px-2.5 rounded-md border text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            showEvidence
              ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200'
              : 'border-white/[0.07] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{showEvidence ? 'Hide Evidence' : 'Why This?'}</span>
        </button>
      </div>

      <div className="flex items-center gap-1">
        {isDismissed ? (
          <button
            type="button"
            onClick={() => onFeedback(discovery.id, 'restore')}
            className="h-7 px-2.5 rounded-md border border-indigo-500/35 bg-indigo-500/10 hover:bg-indigo-500/20 text-xs font-medium text-indigo-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Restore</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onFeedback(discovery.id, 'useful')}
              aria-label="Mark discovery useful"
              title="Useful"
              className={`h-7 px-2 rounded-md text-xs inline-flex items-center gap-1 transition-colors ${
                discovery.userFeedback === 'useful'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
              }`}
            >
              <ThumbsUp className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Useful</span>
            </button>

            <button
              type="button"
              onClick={() => onFeedback(discovery.id, 'not_relevant')}
              aria-label="Mark discovery not relevant"
              title="Not relevant"
              className={`h-7 px-2 rounded-md text-xs inline-flex items-center gap-1 transition-colors ${
                discovery.userFeedback === 'not_relevant'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
              }`}
            >
              <ThumbsDown className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onFeedback(discovery.id, 'dismiss')}
              aria-label="Dismiss discovery"
              title="Dismiss"
              className="h-7 px-2 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.06] inline-flex items-center transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
