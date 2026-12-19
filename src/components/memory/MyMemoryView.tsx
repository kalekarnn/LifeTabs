import {
  Bookmark,
  Compass,
  FolderOpen,
  History,
  Pin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_CATEGORIES } from '../../db/schema';
import type {
  DateRangePreset,
  InterestAnalysisReport,
  MemoryCollection,
  MemoryItem,
  MemoryQuickFilter,
  MemoryRediscoveryReport,
  MemorySearchQuery,
  MemorySearchResult,
  MemorySortKey,
  MemoryTagWithCount,
  RediscoveryItem,
  SaveMemoryInput,
  TopWebsiteItem,
} from '../../types/lifetabs';
import { formatRelativeTime, formatShortDate } from '../shared/Formatters';
import { SiteFavicon } from './SiteFavicon';

interface MyMemoryViewProps {
  query: MemorySearchQuery;
  result: MemorySearchResult;
  loading: boolean;
  rediscovery: MemoryRediscoveryReport | null;
  tags: MemoryTagWithCount[];
  collections: MemoryCollection[];
  intelligence: InterestAnalysisReport;
  topDomains: TopWebsiteItem[];
  onChangeQuery: (partial: Partial<MemorySearchQuery>, reload?: boolean) => Promise<void>;
  onResetFilters: () => Promise<void>;
  onLoadMore: () => Promise<void>;
  onOpenDetail: (normalizedUrl: string) => Promise<void>;
  onSaveMemory: (input: SaveMemoryInput) => Promise<void>;
  onTogglePin: (memoryId: string, isPinned: boolean) => Promise<void>;
  onOpenTagManager: () => void;
  onGoToToday: () => void;
}

const QUICK_FILTERS: Array<{ id: MemoryQuickFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pinned', label: 'Pinned' },
  { id: 'saved', label: 'Saved' },
  { id: 'recently_visited', label: 'Recently Visited' },
  { id: 'frequently_revisited', label: 'Frequently Revisited' },
  { id: 'recently_discovered', label: 'Recently Discovered' },
];

const SORT_OPTIONS: Array<{ id: MemorySortKey; label: string }> = [
  { id: 'relevance', label: 'Relevance' },
  { id: 'newest', label: 'Newest' },
  { id: 'oldest', label: 'Oldest' },
  { id: 'frequency', label: 'Most Visited' },
];

const DATE_PRESETS: Array<{ id: Exclude<DateRangePreset, 'custom'>; label: string }> = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '90d', label: 'Last 90 Days' },
];

export function MyMemoryView({
  query,
  result,
  loading,
  rediscovery,
  tags,
  collections,
  intelligence,
  topDomains,
  onChangeQuery,
  onResetFilters,
  onLoadMore,
  onOpenDetail,
  onSaveMemory,
  onTogglePin,
  onOpenTagManager,
  onGoToToday,
}: MyMemoryViewProps) {
  const [searchDraft, setSearchDraft] = useState(query.search ?? '');
  const [showRediscovery, setShowRediscovery] = useState(true);
  const firstSearchMount = useRef(true);

  useEffect(() => {
    setSearchDraft(query.search ?? '');
  }, [query.search]);

  useEffect(() => {
    if (firstSearchMount.current) {
      firstSearchMount.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      if ((query.search ?? '') !== searchDraft) {
        void onChangeQuery({ search: searchDraft });
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchDraft, query.search, onChangeQuery]);

  const topicOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of intelligence.topTopics) map.set(t.id, t.name);
    for (const item of result.items) {
      item.topicIds.forEach((tid, idx) => {
        if (!map.has(tid)) map.set(tid, item.topicNames[idx] ?? tid);
      });
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [intelligence.topTopics, result.items]);

  const domainOptions = useMemo(() => {
    const set = new Set<string>();
    for (const d of topDomains) set.add(d.domain);
    for (const item of result.items) set.add(item.domain);
    if (query.domain && query.domain !== 'all') set.add(query.domain);
    return Array.from(set).sort();
  }, [topDomains, result.items, query.domain]);

  const hasFacetFilters = Boolean(
    (query.categoryId && query.categoryId !== 'all') ||
      (query.topicId && query.topicId !== 'all') ||
      (query.domain && query.domain !== 'all') ||
      (query.tagId && query.tagId !== 'all') ||
      (query.collectionId && query.collectionId !== 'all') ||
      (query.dateRange && query.dateRange.preset !== 'all')
  );

  const hasAnyFilterOrSearch = Boolean(
    (query.search ?? '').trim() ||
      (query.quickFilter && query.quickFilter !== 'all') ||
      hasFacetFilters
  );

  const rediscoveryShelves: Array<{
    title: string;
    subtitle: string;
    items: RediscoveryItem[];
  }> = useMemo(() => {
    if (!rediscovery) return [];
    return [
      {
        title: 'Frequently Revisited',
        subtitle: '3+ visits in 30 days',
        items: rediscovery.frequentlyRevisited,
      },
      {
        title: 'Recently Revisited',
        subtitle: 'Returned to this week',
        items: rediscovery.recentlyRevisited,
      },
      {
        title: 'Forgotten Gems',
        subtitle: '3+ visits, untouched 14d+',
        items: rediscovery.forgottenGems,
      },
      {
        title: 'Continue Exploring',
        subtitle: 'Aligned with top interests',
        items: rediscovery.continueExploring,
      },
    ].filter((s) => s.items.length > 0);
  }, [rediscovery]);

  const handleSaveCard = async (item: MemoryItem) => {
    await onSaveMemory({
      normalizedUrl: item.normalizedUrl,
      url: item.url,
      title: item.title,
      domain: item.domain,
      faviconUrl: item.faviconUrl,
      categoryId: item.categoryId,
      topicIds: item.topicIds,
      firstVisitedAt: item.firstVisitedAt,
      lastVisitedAt: item.lastVisitedAt,
      visitCount: item.visitCount,
    });
  };

  const renderEmptyState = () => {
    if (loading) {
      return (
        <div className="space-y-3 animate-pulse">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 rounded-xl border border-white/[0.06] bg-[#0E1017]"
            />
          ))}
        </div>
      );
    }

    if (result.totalHistoryPagesCount === 0 && result.totalSavedCount === 0) {
      return (
        <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-10 text-center max-w-xl mx-auto space-y-3.5">
          <div className="w-10 h-10 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto">
            <History className="w-5 h-5 text-indigo-400" />
          </div>
          <h2 className="text-base font-semibold text-zinc-100">
            No browsing history indexed yet
          </h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Sync your local Chrome browsing history from the Today view to search visited pages, save key references, and organize notes locally.
          </p>
          <button
            type="button"
            onClick={onGoToToday}
            className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
          >
            Go to Today &amp; Sync
          </button>
        </div>
      );
    }

    if (query.quickFilter === 'pinned' && result.totalPinnedCount === 0) {
      return (
        <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-10 text-center max-w-xl mx-auto space-y-3.5">
          <div className="w-10 h-10 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto">
            <Pin className="w-5 h-5 text-amber-300" />
          </div>
          <h2 className="text-base font-semibold text-zinc-100">
            No pinned memories yet
          </h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Pin important documentation, papers, or project references from your saved memories to keep them one click away.
          </p>
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void onChangeQuery({ quickFilter: 'saved' })}
              className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
            >
              Browse Saved Memories
            </button>
            <button
              type="button"
              onClick={() => void onChangeQuery({ quickFilter: 'all' })}
              className="h-8 px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-200"
            >
              View All Pages
            </button>
          </div>
        </div>
      );
    }

    if (query.quickFilter === 'saved' && result.totalSavedCount === 0) {
      return (
        <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-10 text-center max-w-xl mx-auto space-y-3.5">
          <div className="w-10 h-10 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto">
            <Bookmark className="w-5 h-5 text-indigo-400" />
          </div>
          <h2 className="text-base font-semibold text-zinc-100">
            No saved memories yet
          </h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Browse your indexed history under &ldquo;All&rdquo; and save pages you want to annotate with notes, tags, and collections.
          </p>
          <button
            type="button"
            onClick={() => void onChangeQuery({ quickFilter: 'all' })}
            className="h-8 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
          >
            Browse Indexed Pages
          </button>
        </div>
      );
    }

    if ((query.search ?? '').trim()) {
      return (
        <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-10 text-center max-w-xl mx-auto space-y-3.5">
          <div className="w-10 h-10 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto">
            <Search className="w-5 h-5 text-zinc-400" />
          </div>
          <h2 className="text-base font-semibold text-zinc-100">
            No memories match &ldquo;{query.search?.trim()}&rdquo;
          </h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Try searching by another domain, extracted topic, personal tag, or clear active facet filters.
          </p>
          <div className="flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSearchDraft('');
                void onChangeQuery({ search: '' });
              }}
              className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
            >
              Clear Search
            </button>
            {hasFacetFilters && (
              <button
                type="button"
                onClick={() => void onResetFilters()}
                className="h-8 px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-200"
              >
                Reset All Filters
              </button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-10 text-center max-w-xl mx-auto space-y-3.5">
        <div className="w-10 h-10 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto">
          <Compass className="w-5 h-5 text-zinc-400" />
        </div>
        <h2 className="text-base font-semibold text-zinc-100">
          No items match the active filters
        </h2>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Broaden the date window or clear your category, topic, domain, or tag selection.
        </p>
        <button
          type="button"
          onClick={() => {
            setSearchDraft('');
            void onResetFilters();
          }}
          className="h-8 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
        >
          Reset Filters
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">My Memory</h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Personal browsing knowledge base · Search, annotate, and rediscover locally
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-mono tabular-nums text-zinc-400">
            {result.totalSavedCount} saved · {result.totalPinnedCount} pinned ·{' '}
            {result.totalHistoryPagesCount} pages
          </span>
          <button
            type="button"
            onClick={onOpenTagManager}
            className="h-9 px-3.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
            <span>Tags &amp; Backup</span>
          </button>
        </div>
      </div>

      {/* Search Bar & Facets Panel */}
      <section className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search titles, domains, URLs, extracted topics, tags, or notes..."
              aria-label="Search personal browsing memory"
              className="w-full h-10 pl-10 pr-9 rounded-lg bg-[#090A0F] border border-white/[0.09] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500/70"
            />
            {searchDraft && (
              <button
                type="button"
                onClick={() => {
                  setSearchDraft('');
                  void onChangeQuery({ search: '' });
                }}
                aria-label="Clear memory search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="memory-sort-select" className="text-xs text-zinc-400 whitespace-nowrap">
              Sort
            </label>
            <select
              id="memory-sort-select"
              value={query.sortBy ?? 'relevance'}
              onChange={(e) => void onChangeQuery({ sortBy: e.target.value as MemorySortKey })}
              className="h-10 px-3 rounded-lg bg-[#090A0F] border border-white/[0.09] text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Filter Buttons */}
        <div
          role="group"
          aria-label="Memory quick filters"
          className="flex flex-wrap items-center gap-1.5"
        >
          {QUICK_FILTERS.map((qf) => {
            const active = (query.quickFilter ?? 'all') === qf.id;
            return (
              <button
                key={qf.id}
                type="button"
                onClick={() => void onChangeQuery({ quickFilter: qf.id })}
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-zinc-300'
                }`}
              >
                {qf.label}
              </button>
            );
          })}
        </div>

        {/* Facet Dropdowns */}
        <div className="pt-2 border-t border-white/[0.05] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <select
            aria-label="Filter by category"
            value={query.categoryId ?? 'all'}
            onChange={(e) => void onChangeQuery({ categoryId: e.target.value })}
            className="h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Categories</option>
            {INITIAL_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by topic"
            value={query.topicId ?? 'all'}
            onChange={(e) => void onChangeQuery({ topicId: e.target.value })}
            className="h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Topics</option>
            {topicOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by domain"
            value={query.domain ?? 'all'}
            onChange={(e) => void onChangeQuery({ domain: e.target.value })}
            className="h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Domains</option>
            {domainOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by personal tag"
            value={query.tagId ?? 'all'}
            onChange={(e) => void onChangeQuery({ tagId: e.target.value })}
            className="h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Tags</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.usageCount})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by collection"
            value={query.collectionId ?? 'all'}
            onChange={(e) => void onChangeQuery({ collectionId: e.target.value })}
            className="h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Collections</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by date range"
            value={query.dateRange?.preset ?? 'all'}
            onChange={(e) =>
              void onChangeQuery({
                dateRange: { preset: e.target.value as Exclude<DateRangePreset, 'custom'> },
              })
            }
            className="h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            {DATE_PRESETS.map((dp) => (
              <option key={dp.id} value={dp.id}>
                {dp.label}
              </option>
            ))}
          </select>
        </div>

        {hasAnyFilterOrSearch && (
          <div className="flex items-center justify-between pt-1 text-xs">
            <span className="font-mono tabular-nums text-zinc-400">
              {result.totalMatching} {result.totalMatching === 1 ? 'match' : 'matches'}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchDraft('');
                void onResetFilters();
              }}
              className="text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1 font-medium"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset filters</span>
            </button>
          </div>
        )}
      </section>

      {/* Rediscovery Shelves */}
      {rediscoveryShelves.length > 0 && !hasAnyFilterOrSearch && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-zinc-100">Rediscover</h2>
              <span className="text-xs text-zinc-500">
                Computed locally from visit recurrence and gaps
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowRediscovery((v) => !v)}
              className="text-xs text-zinc-400 hover:text-zinc-200"
            >
              {showRediscovery ? 'Hide shelves' : 'Show shelves'}
            </button>
          </div>

          {showRediscovery && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {rediscoveryShelves.map((shelf) => (
                <div
                  key={shelf.title}
                  className="rounded-xl border border-white/[0.07] bg-[#0E1017] overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-white/[0.06] flex items-baseline justify-between gap-2">
                    <h3 className="text-xs font-semibold text-zinc-200">{shelf.title}</h3>
                    <span className="text-[11px] text-zinc-500">{shelf.subtitle}</span>
                  </div>
                  <div className="divide-y divide-white/[0.05]">
                    {shelf.items.slice(0, 3).map((entry) => (
                      <button
                        key={entry.item.normalizedUrl}
                        type="button"
                        onClick={() => void onOpenDetail(entry.item.normalizedUrl)}
                        className="w-full text-left px-4 py-2.5 hover:bg-white/[0.03] transition-colors flex items-start justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <SiteFavicon
                            domain={entry.item.domain}
                            faviconUrl={entry.item.faviconUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-zinc-200 truncate">
                              {entry.item.title}
                            </p>
                            <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                              {entry.item.domain} · {entry.reason}
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-indigo-300 shrink-0">
                          {entry.metricLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Results List */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-zinc-100">
            {query.quickFilter === 'pinned'
              ? 'Pinned Memories'
              : query.quickFilter === 'saved'
              ? 'Saved Memories'
              : 'Memory & History Index'}
          </h2>
          <span className="text-xs font-mono tabular-nums text-zinc-500">
            Showing {result.items.length} of {result.totalMatching}
          </span>
        </div>

        {result.items.length === 0 ? (
          renderEmptyState()
        ) : (
          <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] divide-y divide-white/[0.05]">
            {result.items.map((item) => {
              const collectionNames = item.collectionIds
                .filter((cid) => cid !== 'default')
                .map((cid) => collections.find((c) => c.id === cid)?.name)
                .filter((n): n is string => Boolean(n));

              return (
                <div
                  key={item.normalizedUrl}
                  className="px-5 py-4 hover:bg-white/[0.02] transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <SiteFavicon domain={item.domain} faviconUrl={item.faviconUrl} />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <button
                          type="button"
                          onClick={() => void onOpenDetail(item.normalizedUrl)}
                          className="text-left text-sm font-medium text-zinc-100 hover:text-indigo-300 transition-colors break-words"
                        >
                          {item.title}
                        </button>
                        {item.isPinned && (
                          <span className="text-[11px] font-medium text-amber-300 inline-flex items-center gap-1 shrink-0">
                            <Pin className="w-3 h-3" />
                            <span>Pinned</span>
                          </span>
                        )}
                        {!item.isPinned && item.isSaved && (
                          <span className="text-[11px] font-medium text-emerald-400 shrink-0">
                            Saved
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-zinc-400 truncate">
                        <span className="font-mono text-zinc-300">{item.domain}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{item.categoryName}</span>
                        {item.topicNames.length > 0 && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span className="text-zinc-300">
                              {item.topicNames.slice(0, 3).join(', ')}
                            </span>
                          </>
                        )}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>Last visited {formatRelativeTime(item.lastVisitedAt)}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {item.visitCount} {item.visitCount === 1 ? 'visit' : 'visits'}
                        </span>
                      </p>

                      {item.note?.content && (
                        <p className="text-xs text-zinc-300 bg-[#090A0F] border border-white/[0.06] rounded-lg px-3 py-2 line-clamp-2">
                          {item.note.content}
                        </p>
                      )}

                      {(item.tags.length > 0 ||
                        collectionNames.length > 0 ||
                        (item.matchedFields && item.matchedFields.length > 0)) && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {item.tags.map((tag) => (
                            <button
                              key={tag.id}
                              type="button"
                              onClick={() => void onChangeQuery({ tagId: tag.id })}
                              className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-indigo-500/20 border border-white/[0.08] text-[11px] text-zinc-300 hover:text-indigo-200 transition-colors"
                            >
                              #{tag.name}
                            </button>
                          ))}
                          {collectionNames.map((cname) => (
                            <span
                              key={cname}
                              className="text-[11px] text-zinc-500 inline-flex items-center gap-1"
                            >
                              <FolderOpen className="w-3 h-3" />
                              <span>{cname}</span>
                            </span>
                          ))}
                          {item.matchedFields && item.matchedFields.length > 0 && (
                            <span className="text-[11px] text-indigo-400">
                              Matched: {item.matchedFields.join(', ')}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Actions */}
                  <div className="flex items-center gap-2 shrink-0 sm:pt-0.5">
                    {!item.isSaved || !item.memoryId ? (
                      <button
                        type="button"
                        onClick={() => void handleSaveCard(item)}
                        className="h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-indigo-600 border border-white/[0.08] hover:border-indigo-500 text-xs font-medium text-zinc-200 hover:text-white inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onTogglePin(item.memoryId!, !item.isPinned)}
                        aria-label={item.isPinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
                        className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                          item.isPinned
                            ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                            : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                        <span>{item.isPinned ? 'Unpin' : 'Pin'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void onOpenDetail(item.normalizedUrl)}
                      className="h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-200 transition-colors"
                    >
                      Details
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {result.hasMore && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => void onLoadMore()}
              disabled={loading}
              className="h-9 px-5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 disabled:opacity-50 transition-colors"
            >
              {loading ? 'Loading...' : `Load More (${result.totalMatching - result.items.length} remaining)`}
            </button>
          </div>
        )}
      </section>

      {result.items.length > 0 && (
        <p className="text-[11px] text-zinc-600 text-right font-mono">
          Indexed locally through {formatShortDate(Date.now())}
        </p>
      )}
    </div>
  );
}
