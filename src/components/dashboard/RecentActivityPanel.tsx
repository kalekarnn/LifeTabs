import { ArrowUpRight, Bookmark, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useState } from 'react';
import { INITIAL_CATEGORIES } from '../../db/schema';
import { getTopicDefinitionById } from '../../services/intelligence/topic-normalization.service';
import type { ActivityPageResult, Visit } from '../../types/lifetabs';
import { formatDateTime, formatTimeOfDay } from '../shared/Formatters';
import { isSafeHttpUrl } from '../../utils/url';

interface RecentActivityPanelProps {
  activityPage: ActivityPageResult;
  loading: boolean;
  searchQuery: string;
  selectedCategoryId: string | null;
  selectedDomainFilter: string | null;
  selectedTopicId: string | null;
  onClearSearch: () => void;
  onClearCategory: () => void;
  onClearDomain: () => void;
  onClearTopic: () => void;
  onLoadMore: () => void;
  onSaveToMemory?: (visit: Visit) => void;
  onOpenMemoryDetail?: (normalizedUrl: string) => void;
}

const CATEGORY_NAME_MAP = new Map(INITIAL_CATEGORIES.map((c) => [c.id, c.name]));

export function RecentActivityPanel({
  activityPage,
  loading,
  searchQuery,
  selectedCategoryId,
  selectedDomainFilter,
  selectedTopicId,
  onClearSearch,
  onClearCategory,
  onClearDomain,
  onClearTopic,
  onLoadMore,
  onSaveToMemory,
  onOpenMemoryDetail,
}: RecentActivityPanelProps) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const hasFilters = Boolean(
    searchQuery.trim() || selectedCategoryId || selectedDomainFilter || selectedTopicId
  );

  const toggleExpand = (visit: Visit) => {
    setExpandedKey((prev) => (prev === visit.visitKey ? null : visit.visitKey));
  };

  const selectedTopicLabel = selectedTopicId
    ? getTopicDefinitionById(selectedTopicId)?.name ?? selectedTopicId
    : null;

  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] overflow-hidden flex flex-col">
      <div className="px-5 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">Recent Activity</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Newest first · Select a row to inspect classification &amp; topics
          </p>
        </div>

        <span className="text-xs font-mono tabular-nums text-zinc-400">
          Showing {activityPage.items.length} of {activityPage.totalMatching}
        </span>
      </div>

      {/* Active Filter Controls */}
      {hasFilters && (
        <div className="px-5 py-2.5 border-b border-white/[0.05] bg-[#10121B] flex flex-wrap items-center gap-2 text-xs">
          <span className="text-zinc-500">Filters:</span>
          {selectedCategoryId && (
            <button
              type="button"
              onClick={onClearCategory}
              className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 inline-flex items-center gap-1 hover:bg-indigo-500/25"
            >
              <span>{CATEGORY_NAME_MAP.get(selectedCategoryId) ?? selectedCategoryId}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {selectedTopicId && (
            <button
              type="button"
              onClick={onClearTopic}
              className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 inline-flex items-center gap-1 hover:bg-emerald-500/25"
            >
              <span>Topic: {selectedTopicLabel}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {selectedDomainFilter && (
            <button
              type="button"
              onClick={onClearDomain}
              className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 inline-flex items-center gap-1 hover:bg-sky-500/25"
            >
              <span className="font-mono">{selectedDomainFilter}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {searchQuery.trim() && (
            <button
              type="button"
              onClick={onClearSearch}
              className="px-2 py-0.5 rounded bg-white/[0.06] border border-white/[0.1] text-zinc-200 inline-flex items-center gap-1 hover:bg-white/[0.1]"
            >
              <span>&quot;{searchQuery.trim()}&quot;</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      <div className="divide-y divide-white/[0.05]">
        {activityPage.items.length === 0 ? (
          <p className="px-5 py-10 text-xs text-zinc-500 text-center">
            {loading
              ? 'Loading local activity...'
              : hasFilters
              ? 'No visits match your active search, topic, or category filters.'
              : 'No visits recorded in this date window.'}
          </p>
        ) : (
          activityPage.items.map((visit) => {
            const isExpanded = expandedKey === visit.visitKey;
            const catName = CATEGORY_NAME_MAP.get(visit.categoryId) ?? 'Other';
            const topicNames = (visit.topicIds ?? []).map(
              (tid) => getTopicDefinitionById(tid)?.name ?? tid
            );

            return (
              <div key={visit.visitKey} className="transition-colors">
                <button
                  type="button"
                  onClick={() => toggleExpand(visit)}
                  aria-expanded={isExpanded}
                  className="w-full text-left px-5 py-3 flex items-start justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium text-zinc-200 truncate">
                      {visit.title}
                    </p>
                    <p className="text-[11px] text-zinc-500 truncate">
                      {visit.domain} · {catName}
                      {topicNames.length > 0 ? ` · ${topicNames.slice(0, 2).join(', ')}` : ''} ·{' '}
                      {formatTimeOfDay(visit.visitTime)}
                    </p>
                  </div>
                  {isExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5 text-zinc-500 shrink-0 mt-0.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-600 shrink-0 mt-0.5" />
                  )}
                </button>

                {isExpanded && (
                  <div className="px-5 pb-3.5 pt-2 bg-[#0B0C12] border-t border-white/[0.04] space-y-2 text-[11px]">
                    <p className="font-mono text-zinc-400 break-all">
                      {visit.normalizedUrl}
                    </p>
                    {visit.classificationReason && (
                      <p className="text-zinc-400">
                        {visit.classificationReason}
                        {visit.classificationConfidence !== undefined && (
                          <span className="font-mono text-zinc-500">
                            {' '}
                            · {Math.round(visit.classificationConfidence * 100)}% confidence
                          </span>
                        )}
                      </p>
                    )}
                    {topicNames.length > 0 && (
                      <p className="text-zinc-500">
                        Topics: <span className="text-zinc-300">{topicNames.join(' · ')}</span>
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-3 text-zinc-500">
                      <span>
                        {formatDateTime(visit.visitTime)} · Transition: {visit.transitionType}
                        {visit.sessionId ? ` · Session ${visit.sessionId}` : ''}
                      </span>
                      <div className="flex items-center gap-3">
                        {onSaveToMemory && (
                          <button
                            type="button"
                            onClick={() => onSaveToMemory(visit)}
                            className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium"
                          >
                            <Bookmark className="w-3 h-3" />
                            <span>Save to Memory</span>
                          </button>
                        )}
                        {onOpenMemoryDetail && (
                          <button
                            type="button"
                            onClick={() => onOpenMemoryDetail(visit.normalizedUrl)}
                            className="text-zinc-300 hover:text-white font-medium"
                          >
                            Memory Details
                          </button>
                        )}
                        {isSafeHttpUrl(visit.url) && (
                          <a
                            href={visit.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300 font-medium"
                          >
                            <span>Open URL</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {activityPage.hasMore && (
        <div className="p-3 border-t border-white/[0.06] bg-[#0B0C12] flex justify-center">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loading}
            className="h-8 px-4 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-200 disabled:opacity-50 transition-colors"
          >
            {loading ? 'Loading...' : 'Load More Visits'}
          </button>
        </div>
      )}
    </div>
  );
}
