import { Archive, Compass, RefreshCw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  DiscoverDashboardData,
  Discovery,
  DiscoveryFeedbackType,
  DiscoveryPreferences,
  SaveMemoryInput,
} from '../../types/lifetabs';
import { ConnectedInterestsCard } from './ConnectedInterestsCard';
import { DiscoveryCard } from './DiscoveryCard';
import { DiscoverSettingsModal } from './DiscoverSettingsModal';
import { MonthlyReportCard } from './MonthlyReportCard';
import { NewDiscoveryCard } from './NewDiscoveryCard';
import { RediscoveryCard } from './RediscoveryCard';
import { TrendingTopicCard } from './TrendingTopicCard';
import { WeeklyReportCard } from './WeeklyReportCard';

interface DiscoverViewProps {
  data: DiscoverDashboardData | null;
  loading: boolean;
  selectedWeekKey: string | null;
  selectedMonthKey: string | null;
  onSelectWeekKey: (key: string) => void;
  onSelectMonthKey: (key: string) => void;
  onRefresh: () => void;
  onMarkRead: (ids: string[]) => void;
  onFeedback: (discoveryId: string, feedbackType: DiscoveryFeedbackType) => void;
  onUpdatePreferences: (partial: Partial<DiscoveryPreferences>) => Promise<void>;
  onClearDiscoveryHistory: () => Promise<void>;
  onSaveToMemory: (input: SaveMemoryInput) => Promise<void>;
  onOpenMemoryDetail: (normalizedUrl: string) => void;
  onExploreTopic: (topicId: string) => void;
  onExploreCategory: (categoryId: string) => void;
  onGoToToday: () => void;
}

type DiscoverTab = 'feed' | 'reports' | 'dismissed';

export function DiscoverView({
  data,
  loading,
  selectedWeekKey,
  selectedMonthKey,
  onSelectWeekKey,
  onSelectMonthKey,
  onRefresh,
  onMarkRead,
  onFeedback,
  onUpdatePreferences,
  onClearDiscoveryHistory,
  onSaveToMemory,
  onOpenMemoryDetail,
  onExploreTopic,
  onExploreCategory,
  onGoToToday,
}: DiscoverViewProps) {
  const [activeTab, setActiveTab] = useState<DiscoverTab>('feed');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const availableCategories = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, string>();
    for (const d of data.discoveries) {
      d.relatedCategoryIds.forEach((cid, idx) => {
        if (cid && cid !== 'other' && !map.has(cid)) {
          map.set(cid, d.relatedCategoryNames[idx] ?? cid);
        }
      });
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [data]);

  const filterList = (list: Discovery[]): Discovery[] => {
    if (categoryFilter === 'all') return list;
    return list.filter((d) => d.relatedCategoryIds.includes(categoryFilter));
  };

  const handleSaveMemoryFromDiscovery = (d: Discovery) => {
    const page = d.evidence.samplePages[0];
    const normalizedUrl = d.actionTarget.normalizedUrl ?? page?.normalizedUrl;
    const url = d.actionTarget.url ?? normalizedUrl;
    const domain = d.actionTarget.domain ?? page?.domain ?? d.relatedDomains[0];
    const title = d.actionTarget.title ?? page?.title ?? d.title;
    if (!normalizedUrl || !domain) return;

    void (async () => {
      await onSaveToMemory({
        normalizedUrl,
        url,
        title,
        domain,
        categoryId: d.relatedCategoryIds[0],
        topicIds: d.relatedTopicIds,
      });
      onFeedback(d.id, 'save_memory');
    })();
  };

  const handlePrimaryAction = (d: Discovery) => {
    const target = d.actionTarget;
    if ((target.kind === 'memory' || target.kind === 'page') && target.normalizedUrl) {
      onOpenMemoryDetail(target.normalizedUrl);
      return;
    }
    if (target.kind === 'topic' && target.topicId) {
      onExploreTopic(target.topicId);
      return;
    }
    if (target.kind === 'category' && target.categoryId) {
      onExploreCategory(target.categoryId);
      return;
    }
    if (d.evidence.samplePages[0]?.normalizedUrl) {
      onOpenMemoryDetail(d.evidence.samplePages[0].normalizedUrl);
      return;
    }
    onGoToToday();
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-16 rounded-xl border border-white/[0.06] bg-[#0E1017]" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-xl border border-white/[0.06] bg-[#0E1017]" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const todayFiltered = filterList(data.sections.today);
  const trendingFiltered = filterList(data.sections.trending);
  const newFiltered = filterList(data.sections.newDiscoveries);
  const rediscoverFiltered = filterList(data.sections.rediscover);
  const connectedFiltered = filterList(data.sections.connected);
  const highlightsFiltered = filterList(data.sections.weeklyHighlights);

  const visibleCount =
    todayFiltered.length +
    trendingFiltered.length +
    newFiltered.length +
    rediscoverFiltered.length +
    connectedFiltered.length +
    highlightsFiltered.length;

  return (
    <div className="space-y-6">
      {/* Editorial Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.07]">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
            Discover
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Local curiosity signals, resurfaced gems, and weekly intelligence — computed privately on your device
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented View Switch */}
          <div className="flex items-center p-1 rounded-lg bg-[#11131B] border border-white/[0.07]">
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'feed'
                  ? 'bg-white/[0.1] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Feed
              {data.unreadCount > 0 && (
                <span className="ml-1.5 font-mono text-[11px] text-indigo-300">
                  {data.unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'reports'
                  ? 'bg-white/[0.1] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Weekly & Monthly Reports
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dismissed')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'dismissed'
                  ? 'bg-white/[0.1] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Archive className="w-3 h-3" />
              <span>Dismissed</span>
              <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                {data.dismissedDiscoveries.length}
              </span>
            </button>
          </div>

          {activeTab === 'feed' && availableCategories.length > 0 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter discoveries by category"
              className="h-9 px-3 rounded-lg bg-[#11131B] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="all">All Categories</option>
              {availableCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="h-9 px-3 rounded-lg border border-white/[0.08] bg-[#11131B] hover:bg-white/[0.06] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="h-9 px-3 rounded-lg border border-white/[0.08] bg-[#11131B] hover:bg-white/[0.06] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
            <span>Preferences</span>
          </button>
        </div>
      </div>

      {/* Disabled Banner */}
      {!data.preferences.enabled && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-amber-200">Discover Feed is Paused</p>
            <p className="text-xs text-amber-100/80 mt-0.5">
              Personal discovery generation is turned off in your local preferences. Weekly and monthly report archives remain accessible.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onUpdatePreferences({ enabled: true })}
            className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold transition-colors"
          >
            Enable Discover
          </button>
        </div>
      )}

      {/* Feed View */}
      {activeTab === 'feed' && data.preferences.enabled && (
        <>
          {data.insufficientData ? (
            <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-10 text-center max-w-xl mx-auto space-y-3">
              <div className="w-10 h-10 rounded-lg bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center mx-auto">
                <Compass className="w-5 h-5 text-indigo-400" />
              </div>
              <h2 className="text-base font-semibold text-zinc-100">
                Building Your Discovery Signals
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                LifeTabs waits for genuine multi-visit patterns before surfacing trends or topic connections. Continue browsing normally or explore your recent pages in Today.
              </p>
              <div className="pt-2 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onGoToToday}
                  className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
                >
                  Open Today Analytics
                </button>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="h-9 px-4 rounded-lg border border-white/[0.08] bg-[#11131B] hover:bg-white/[0.06] text-zinc-200 text-xs font-medium transition-colors"
                >
                  Check Again
                </button>
              </div>
            </div>
          ) : visibleCount === 0 ? (
            <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-8 text-center space-y-3">
              <p className="text-sm font-medium text-zinc-200">
                No discoveries match the current filter
              </p>
              <p className="text-xs text-zinc-400">
                Try clearing the category filter, restoring dismissed cards, or adjusting Discovery Signal Types in Preferences.
              </p>
              {categoryFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className="h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.12] text-xs text-zinc-100"
                >
                  Show All Categories
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-8">
              {/* Section 1: Today's Discoveries */}
              {todayFiltered.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-indigo-400" />
                      <h2 className="text-sm font-semibold text-zinc-100">
                        Today&apos;s Discoveries
                      </h2>
                    </div>
                    <span className="text-[11px] font-mono text-zinc-500">
                      Highest relevance & freshness
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {todayFiltered.map((d) => (
                      <DiscoveryCard
                        key={`today-${d.id}`}
                        discovery={d}
                        onMarkRead={(id) => onMarkRead([id])}
                        onFeedback={onFeedback}
                        onSaveMemory={handleSaveMemoryFromDiscovery}
                        onPrimaryAction={handlePrimaryAction}
                        onOpenPage={onOpenMemoryDetail}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Section 2: Trending Interests */}
              {trendingFiltered.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-100">
                      Trending Interests
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                      {trendingFiltered.length} signals
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {trendingFiltered.map((d) => (
                      <TrendingTopicCard
                        key={d.id}
                        discovery={d}
                        onMarkRead={(id) => onMarkRead([id])}
                        onFeedback={onFeedback}
                        onSaveMemory={handleSaveMemoryFromDiscovery}
                        onPrimaryAction={handlePrimaryAction}
                        onOpenPage={onOpenMemoryDetail}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Section 3: New Discoveries */}
              {newFiltered.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-100">
                      New Discoveries
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                      {newFiltered.length} signals
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {newFiltered.map((d) => (
                      <NewDiscoveryCard
                        key={d.id}
                        discovery={d}
                        onMarkRead={(id) => onMarkRead([id])}
                        onFeedback={onFeedback}
                        onSaveMemory={handleSaveMemoryFromDiscovery}
                        onPrimaryAction={handlePrimaryAction}
                        onOpenPage={onOpenMemoryDetail}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Section 4: Rediscover */}
              {rediscoverFiltered.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-100">
                      Rediscover
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                      {rediscoverFiltered.length} saved & high-value pages
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {rediscoverFiltered.map((d) => (
                      <RediscoveryCard
                        key={d.id}
                        discovery={d}
                        onMarkRead={(id) => onMarkRead([id])}
                        onFeedback={onFeedback}
                        onSaveMemory={handleSaveMemoryFromDiscovery}
                        onPrimaryAction={handlePrimaryAction}
                        onOpenPage={onOpenMemoryDetail}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Section 5: Connected Interests */}
              {connectedFiltered.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-100">
                      Connected Interests
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                      {connectedFiltered.length} patterns
                    </span>
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {connectedFiltered.map((d) => (
                      <ConnectedInterestsCard
                        key={d.id}
                        discovery={d}
                        onMarkRead={(id) => onMarkRead([id])}
                        onFeedback={onFeedback}
                        onSaveMemory={handleSaveMemoryFromDiscovery}
                        onPrimaryAction={handlePrimaryAction}
                        onOpenPage={onOpenMemoryDetail}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Section 6: Weekly Highlights + Embedded Latest Weekly Intelligence Preview */}
              {(highlightsFiltered.length > 0 || data.weeklyReports.length > 0) && (
                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-zinc-100">
                      Weekly Highlights & Intelligence
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('reports')}
                      className="text-xs text-indigo-300 hover:text-indigo-200 transition-colors"
                    >
                      Open Full Reports →
                    </button>
                  </div>

                  {highlightsFiltered.length > 0 && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {highlightsFiltered.map((d) => (
                        <DiscoveryCard
                          key={d.id}
                          discovery={d}
                          onMarkRead={(id) => onMarkRead([id])}
                          onFeedback={onFeedback}
                          onSaveMemory={handleSaveMemoryFromDiscovery}
                          onPrimaryAction={() => setActiveTab('reports')}
                          onOpenPage={onOpenMemoryDetail}
                        />
                      ))}
                    </div>
                  )}

                  {data.weeklyReports.length > 0 && (
                    <WeeklyReportCard
                      reports={data.weeklyReports}
                      selectedPeriodKey={selectedWeekKey}
                      onSelectPeriod={onSelectWeekKey}
                      onSelectTopic={onExploreTopic}
                      onOpenPage={onOpenMemoryDetail}
                    />
                  )}
                </section>
              )}
            </div>
          )}
        </>
      )}

      {/* Weekly & Monthly Reports Dedicated View */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <WeeklyReportCard
            reports={data.weeklyReports}
            selectedPeriodKey={selectedWeekKey}
            onSelectPeriod={onSelectWeekKey}
            onSelectTopic={onExploreTopic}
            onOpenPage={onOpenMemoryDetail}
          />
          <MonthlyReportCard
            reports={data.monthlyReports}
            selectedPeriodKey={selectedMonthKey}
            onSelectPeriod={onSelectMonthKey}
            onSelectTopic={onExploreTopic}
          />
        </div>
      )}

      {/* Dismissed Discoveries Archive (Undo Dismissal) */}
      {activeTab === 'dismissed' && (
        <section className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Dismissed Discoveries</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Restore any dismissed discovery back to your active feed
            </p>
          </div>
          {data.dismissedDiscoveries.length === 0 ? (
            <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-8 text-center text-xs text-zinc-400">
              No dismissed discoveries.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {data.dismissedDiscoveries.map((d) => (
                <DiscoveryCard
                  key={d.id}
                  discovery={d}
                  onMarkRead={(id) => onMarkRead([id])}
                  onFeedback={onFeedback}
                  onPrimaryAction={handlePrimaryAction}
                  onOpenPage={onOpenMemoryDetail}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <DiscoverSettingsModal
        open={settingsOpen}
        preferences={data.preferences}
        onClose={() => setSettingsOpen(false)}
        onUpdatePreferences={onUpdatePreferences}
        onClearDiscoveryHistory={onClearDiscoveryHistory}
      />
    </div>
  );
}
