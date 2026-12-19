import { Ban, Check, Pencil, Plus, RefreshCw, RotateCcw, Star, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { INITIAL_CATEGORIES } from '../../db/schema';
import type { ClassificationMethod, InterestAnalysisReport } from '../../types/lifetabs';

interface ClassificationReviewModalProps {
  open: boolean;
  intelligence: InterestAnalysisReport;
  onClose: () => void;
  onUpdateDomainCategory: (domain: string, categoryId: string) => Promise<void>;
  onResetDomainOverride: (domain: string) => Promise<void>;
  onToggleExcludeDomain: (domain: string, excluded: boolean) => Promise<void>;
  onAddCustomTopic: (domain: string, topicName: string, categoryId?: string) => Promise<void>;
  onRemoveTopic: (domain: string, topicId: string) => Promise<void>;
  onRenameTopic: (domain: string, oldTopicId: string, newTopicName: string) => Promise<void>;
  onToggleTopicImportant: (topicId: string, important: boolean) => Promise<void>;
  onReprocessAll: () => Promise<void>;
}

const METHOD_LABELS: Record<ClassificationMethod, string> = {
  manual_override: 'Manual override',
  confirmed_history: 'Confirmed rule',
  domain_and_title: 'Domain + title keywords',
  domain_rule: 'Domain rule',
  title_keyword: 'Title keywords',
  fallback: 'Fallback',
};

export function ClassificationReviewModal({
  open,
  intelligence,
  onClose,
  onUpdateDomainCategory,
  onResetDomainOverride,
  onToggleExcludeDomain,
  onAddCustomTopic,
  onRemoveTopic,
  onRenameTopic,
  onToggleTopicImportant,
  onReprocessAll,
}: ClassificationReviewModalProps) {
  const [filterText, setFilterText] = useState('');
  const [topicInputs, setTopicInputs] = useState<Record<string, string>>({});
  const [editingTopic, setEditingTopic] = useState<{
    domain: string;
    topicId: string;
    draft: string;
  } | null>(null);
  const [reprocessing, setReprocessing] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const q = filterText.trim().toLowerCase();
  const items = intelligence.domainFeedbackItems.filter(
    (d) =>
      !q ||
      d.domain.toLowerCase().includes(q) ||
      d.displayName.toLowerCase().includes(q) ||
      d.topics.some((t) => t.name.toLowerCase().includes(q))
  );

  const handleAddTopicSubmit = async (domain: string, categoryId: string) => {
    const val = (topicInputs[domain] ?? '').trim();
    if (!val) return;
    await onAddCustomTopic(domain, val, categoryId);
    setTopicInputs((prev) => ({ ...prev, [domain]: '' }));
  };

  const handleRenameSubmit = async () => {
    if (!editingTopic || !editingTopic.draft.trim()) return;
    await onRenameTopic(editingTopic.domain, editingTopic.topicId, editingTopic.draft.trim());
    setEditingTopic(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Review and correct classifications and topics"
    >
      <div
        className="w-full max-w-3xl max-h-[85vh] rounded-xl border border-white/[0.1] bg-[#0B0C13] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              Review Classifications &amp; Topics
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Corrections persist locally in IndexedDB and take precedence over automatic rules.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={reprocessing}
              onClick={async () => {
                setReprocessing(true);
                await onReprocessAll();
                setReprocessing(false);
              }}
              className="h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reprocessing ? 'animate-spin' : ''}`} />
              <span>Reprocess</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close review modal"
              className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-6 py-3 border-b border-white/[0.06] bg-[#0E1017]">
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter by website domain or extracted topic..."
            aria-label="Filter websites or topics"
            className="w-full h-9 px-3 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500/60"
          />
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
          {items.length === 0 ? (
            <p className="px-6 py-12 text-center text-xs text-zinc-500">
              No classified websites match your filter in this period.
            </p>
          ) : (
            items.map((item) => (
              <div key={item.domain} className="px-6 py-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-medium text-zinc-100">
                        {item.displayName}
                      </span>
                      <span className="text-xs font-mono text-zinc-500">{item.domain}</span>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {METHOD_LABELS[item.classificationMethod]} ·{' '}
                      <span className="font-mono tabular-nums">
                        {Math.round(item.classificationConfidence * 100)}% confidence
                      </span>{' '}
                      · {item.visitCount} visits
                    </p>
                    <p className="text-[11px] text-zinc-500">{item.classificationReason}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`Category for ${item.domain}`}
                      value={item.categoryId}
                      onChange={(e) =>
                        void onUpdateDomainCategory(item.domain, e.target.value)
                      }
                      className="h-8 px-2.5 rounded-lg bg-[#12141E] border border-white/[0.1] text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                    >
                      {INITIAL_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>

                    {item.isManualOverride && (
                      <button
                        type="button"
                        onClick={() => void onResetDomainOverride(item.domain)}
                        title="Reset manual category override"
                        className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-[11px] text-zinc-300 inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        void onToggleExcludeDomain(
                          item.domain,
                          !item.excludedFromIntelligence
                        )
                      }
                      title="Exclude domain from intelligence processing"
                      className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.08] hover:border-red-500/30 text-[11px] text-zinc-400 hover:text-red-300 inline-flex items-center gap-1 transition-colors"
                    >
                      <Ban className="w-3 h-3" />
                      <span>Exclude</span>
                    </button>
                  </div>
                </div>

                {/* Topics Feedback Row */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {item.topics.map((topic) => {
                    const isEditing =
                      editingTopic?.domain === item.domain &&
                      editingTopic?.topicId === topic.id;

                    if (isEditing) {
                      return (
                        <div
                          key={topic.id}
                          className="inline-flex items-center gap-1 rounded-md border border-indigo-500/40 bg-[#12141E] px-2 py-1"
                        >
                          <input
                            type="text"
                            value={editingTopic.draft}
                            onChange={(e) =>
                              setEditingTopic((prev) =>
                                prev ? { ...prev, draft: e.target.value } : prev
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleRenameSubmit();
                              if (e.key === 'Escape') setEditingTopic(null);
                            }}
                            aria-label="Rename topic"
                            className="w-28 bg-transparent text-xs text-zinc-100 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleRenameSubmit()}
                            aria-label="Confirm topic rename"
                            className="text-emerald-400 hover:text-emerald-300"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTopic(null)}
                            aria-label="Cancel topic rename"
                            className="text-zinc-500 hover:text-zinc-300"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={topic.id}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#12141E] px-2.5 py-1 text-xs text-zinc-200"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void onToggleTopicImportant(topic.id, !topic.important)
                          }
                          aria-label={
                            topic.important
                              ? `Unmark ${topic.name} important`
                              : `Mark ${topic.name} important`
                          }
                          className={
                            topic.important ? 'text-amber-300' : 'text-zinc-600 hover:text-zinc-300'
                          }
                        >
                          <Star
                            className="w-3 h-3"
                            fill={topic.important ? 'currentColor' : 'none'}
                          />
                        </button>
                        <span>{topic.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingTopic({
                              domain: item.domain,
                              topicId: topic.id,
                              draft: topic.name,
                            })
                          }
                          aria-label={`Correct topic ${topic.name}`}
                          className="text-zinc-500 hover:text-zinc-200"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRemoveTopic(item.domain, topic.id)}
                          aria-label={`Remove topic ${topic.name}`}
                          className="text-zinc-500 hover:text-red-300"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAddTopicSubmit(item.domain, item.categoryId);
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={topicInputs[item.domain] ?? ''}
                      onChange={(e) =>
                        setTopicInputs((prev) => ({
                          ...prev,
                          [item.domain]: e.target.value,
                        }))
                      }
                      placeholder="+ Custom topic"
                      aria-label={`Add custom topic for ${item.domain}`}
                      className="h-7 w-32 px-2 rounded-md bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500/60"
                    />
                    <button
                      type="submit"
                      aria-label={`Add topic to ${item.domain}`}
                      className="h-7 w-7 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-zinc-300"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            ))
          )}

          {intelligence.excludedDomains.length > 0 && (
            <div className="px-6 py-4 bg-[#090A0F] space-y-2">
              <p className="text-xs font-medium text-zinc-400">
                Domains excluded from local intelligence
              </p>
              <div className="flex flex-wrap gap-2">
                {intelligence.excludedDomains.map((dom) => (
                  <button
                    key={dom}
                    type="button"
                    onClick={() => void onToggleExcludeDomain(dom, false)}
                    className="px-2.5 py-1 rounded-md border border-white/[0.08] bg-[#12141E] text-xs font-mono text-zinc-300 hover:text-white inline-flex items-center gap-1.5"
                  >
                    <span>{dom}</span>
                    <span className="text-[10px] text-indigo-400">Restore</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
