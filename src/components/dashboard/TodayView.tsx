import { Calendar, Database, RefreshCw, ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { INITIAL_CATEGORIES } from '../../db/schema';
import type {
  ActivityPageResult,
  DashboardSnapshot,
  DateFilterState,
  DomainSortKey,
  ImportProgress,
  Visit,
} from '../../types/lifetabs';
import { formatMinutes, formatRelativeTime, formatTimeOfDay } from '../shared/Formatters';
import { ActivityCharts } from './ActivityCharts';
import { InsightsAndInterestsSection } from './InsightsAndInterestsSection';
import { InsightsPanel } from './InsightsPanel';
import { RecentActivityPanel } from './RecentActivityPanel';
import { TopWebsitesPanel } from './TopWebsitesPanel';

interface TodayViewProps {
  snapshot: DashboardSnapshot;
  searchQuery: string;
  selectedCategoryId: string | null;
  selectedDomainFilter: string | null;
  selectedTopicId: string | null;
  domainSortBy: DomainSortKey;
  activityPage: ActivityPageResult;
  loadingActivity: boolean;
  importProgress: ImportProgress | null;
  reducedMotion: boolean;
  syncing: boolean;
  onSync: () => void;
  onRequestPermission: () => Promise<boolean>;
  onOpenOnboarding: () => void;
  onChangeDateFilter: (filter: DateFilterState) => void;
  onSelectCategory: (categoryId: string | null) => void;
  onSelectTopic: (topicId: string | null) => void;
  onToggleTopicImportant: (topicId: string, important: boolean) => void;
  onOpenClassificationReview: () => void;
  onClearDomainFilter: () => void;
  onClearSearch: () => void;
  onChangeDomainSort: (sortBy: DomainSortKey) => void;
  onOpenDomainDetail: (domain: string) => void;
  onLoadMoreActivity: () => void;
  onSaveToMemory?: (visit: Visit) => void;
  onOpenMemoryDetail?: (normalizedUrl: string) => void;
}

const CATEGORY_NAME_MAP = new Map(INITIAL_CATEGORIES.map((c) => [c.id, c.name]));

export function TodayView({
  snapshot,
  searchQuery,
  selectedCategoryId,
  selectedDomainFilter,
  selectedTopicId,
  domainSortBy,
  activityPage,
  loadingActivity,
  importProgress,
  reducedMotion,
  syncing,
  onSync,
  onRequestPermission,
  onOpenOnboarding,
  onChangeDateFilter,
  onSelectCategory,
  onSelectTopic,
  onToggleTopicImportant,
  onOpenClassificationReview,
  onClearDomainFilter,
  onClearSearch,
  onChangeDomainSort,
  onOpenDomainDetail,
  onLoadMoreActivity,
  onSaveToMemory,
  onOpenMemoryDetail,
}: TodayViewProps) {
  if (snapshot.mode === 'extension' && !snapshot.hasHistoryPermission) {
    return (
      <div className="rounded-xl border border-amber-500/25 bg-[#0E1017] p-10 text-center max-w-xl mx-auto mt-8 space-y-4">
        <div className="w-11 h-11 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-5 h-5 text-amber-400" />
        </div>
        <h1 className="text-lg font-semibold text-zinc-100">
          Chrome history permission is required
        </h1>
        <p className="text-sm text-zinc-400 leading-relaxed">
          LifeTabs needs access to Chrome browsing history to compute local analytics and organize your personal browsing memory on this device.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => void onRequestPermission()}
            className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
          >
            Grant History Permission
          </button>
          <button
            type="button"
            onClick={onOpenOnboarding}
            className="h-9 px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 text-xs font-medium transition-colors"
          >
            Open Setup
          </button>
        </div>
      </div>
    );
  }

  if (snapshot.collectionStatus === 'importing') {
    const pct = importProgress?.percent ?? 15;
    return (
      <div className="rounded-xl border border-indigo-500/25 bg-[#0E1017] p-10 max-w-xl mx-auto mt-8 space-y-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-zinc-100">Importing local browsing history</span>
          <span className="font-mono tabular-nums text-indigo-300">{pct}%</span>
        </div>
        <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className="h-full bg-indigo-500 transition-all duration-300"
            style={{ width: `${Math.max(4, pct)}%` }}
          />
        </div>
        <p className="text-xs text-zinc-400">
          {importProgress?.statusText ?? 'Normalizing URLs and updating local analytics aggregates...'}
        </p>
      </div>
    );
  }

  if (snapshot.totalStoredVisitsCount === 0) {
    return (
      <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-12 text-center max-w-xl mx-auto mt-8">
        <div className="w-11 h-11 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto mb-5">
          <Database className="w-5 h-5 text-indigo-400" />
        </div>
        <h1 className="text-lg font-semibold text-zinc-100 text-balance">
          Your digital journey starts here.
        </h1>
        <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
          {snapshot.mode === 'extension'
            ? 'No local visits have been indexed yet. Synchronize your Chrome history or configure your import window to build your personal analytics.'
            : 'Preview dataset was cleared. Restore the sample browsing history or run preview onboarding to inspect the dashboard.'}
        </p>
        <div className="flex items-center justify-center gap-3 mt-6">
          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Browser History'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenOnboarding}
            className="h-9 px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 text-xs font-medium transition-colors"
          >
            Import Options
          </button>
        </div>
      </div>
    );
  }

  if (snapshot.totalVisits === 0) {
    const emptyHeading =
      snapshot.dateFilter.preset === 'today'
        ? 'No visits recorded today.'
        : `No visits recorded for ${snapshot.periodLabel.toLowerCase()}.`;

    return (
      <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-12 text-center max-w-xl mx-auto mt-8 space-y-4">
        <div className="w-11 h-11 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto">
          <Calendar className="w-5 h-5 text-zinc-400" />
        </div>
        <h1 className="text-lg font-semibold text-zinc-100">{emptyHeading}</h1>
        <p className="text-sm text-zinc-400 leading-relaxed">
          You have{' '}
          <span className="font-mono tabular-nums text-zinc-200">
            {snapshot.totalStoredVisitsCount}
          </span>{' '}
          visits stored locally across earlier dates. Expand the date range or sync recent visits.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => onChangeDateFilter({ preset: '7d' })}
            className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
          >
            View Last 7 Days
          </button>
          <button
            type="button"
            onClick={() => onChangeDateFilter({ preset: '30d' })}
            className="h-9 px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 text-xs font-medium transition-colors"
          >
            View Last 30 Days
          </button>
          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            className="h-9 px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 text-xs font-medium inline-flex items-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        </div>
      </div>
    );
  }

  const metrics = [
    {
      label: 'Total Visits',
      value: String(snapshot.totalVisits),
      detail: snapshot.visitsComparison.displayLabel,
    },
    {
      label: 'Unique Websites',
      value: String(snapshot.uniqueDomains),
      detail: snapshot.domainsComparison.displayLabel,
    },
    {
      label: 'Most Visited Domain',
      value: snapshot.mostVisitedDomain?.displayName ?? '—',
      detail: snapshot.mostVisitedDomain
        ? `${snapshot.mostVisitedDomain.domain} · ${snapshot.mostVisitedDomain.visitCount} visits`
        : 'Insufficient data',
    },
    {
      label: 'Most Explored Category',
      value: snapshot.topCategory?.name ?? '—',
      detail: snapshot.topCategory
        ? `${snapshot.topCategory.percentage}% of recorded activity`
        : 'Insufficient data',
    },
    {
      label: 'New Domains Discovered',
      value: String(snapshot.newDomainsCount),
      detail: snapshot.newDomainsComparison.displayLabel,
    },
    {
      label: 'Browsing Sessions',
      value: String(snapshot.sessionsCount),
      detail: 'Grouped by 30m inactivity gap',
    },
  ];

  const Wrapper = reducedMotion ? 'div' : motion.div;
  const wrapperProps = reducedMotion
    ? { className: 'space-y-6' }
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] as const },
        className: 'space-y-6',
      };

  return (
    <Wrapper {...wrapperProps}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
            {snapshot.periodLabel}
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Personal browsing analytics &amp; local intelligence · Processed on device
          </p>
        </div>
        <span className="text-xs font-mono text-zinc-500">
          Last synced {formatRelativeTime(snapshot.syncState.lastSuccessfulSyncTimestamp)}
        </span>
      </div>

      {/* 6 Daily Overview Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-4 py-4"
          >
            <p className="text-[11px] font-medium text-zinc-400 truncate">{metric.label}</p>
            <p className="text-xl font-semibold text-zinc-100 font-mono tabular-nums mt-1.5 tracking-tight truncate">
              {metric.value}
            </p>
            <p className="text-[11px] text-zinc-500 mt-1.5 truncate">{metric.detail}</p>
          </div>
        ))}
      </section>

      {/* Timeline & Category Donut */}
      <ActivityCharts
        timelineSeries={snapshot.timelineSeries}
        timelineGranularity={snapshot.timelineGranularity}
        periodLabel={snapshot.periodLabel}
        categoryBreakdown={snapshot.categoryBreakdown}
        selectedCategoryId={selectedCategoryId}
        onSelectCategory={onSelectCategory}
      />

      {/* Phase 4 Insights & Interests */}
      <InsightsAndInterestsSection
        intelligence={snapshot.intelligence}
        periodLabel={snapshot.periodLabel}
        selectedTopicId={selectedTopicId}
        selectedCategoryId={selectedCategoryId}
        onSelectTopic={onSelectTopic}
        onToggleImportant={onToggleTopicImportant}
        onOpenReview={onOpenClassificationReview}
      />

      {/* Structured Insights & Browsing Sessions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <InsightsPanel insights={snapshot.insights} />
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">Browsing Sessions</h2>
            <span className="text-xs text-zinc-500">Estimated span · 30m gap</span>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] divide-y divide-white/[0.05]">
            {snapshot.sessions.length === 0 ? (
              <p className="px-4 py-6 text-xs text-zinc-500 text-center">
                No grouped sessions in this window.
              </p>
            ) : (
              snapshot.sessions.slice(0, 5).map((sess) => {
                const spanMins = Math.max(
                  1,
                  Math.round((sess.endTime - sess.startTime) / 60_000)
                );
                return (
                  <div
                    key={sess.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="text-zinc-200 font-medium truncate">
                        {CATEGORY_NAME_MAP.get(sess.primaryCategory) ?? 'Other'} ·{' '}
                        {sess.domains.length} {sess.domains.length === 1 ? 'domain' : 'domains'}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        {formatTimeOfDay(sess.startTime)} · {sess.visitCount} visits
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                      ~{formatMinutes(spanMins)} est.
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Top Websites & Paginated Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5">
          <TopWebsitesPanel
            domains={snapshot.topDomains}
            sortBy={domainSortBy}
            onChangeSort={onChangeDomainSort}
            selectedCategoryId={selectedCategoryId}
            searchQuery={searchQuery}
            onOpenDomain={onOpenDomainDetail}
          />
        </div>

        <div className="lg:col-span-7">
          <RecentActivityPanel
            activityPage={activityPage}
            loading={loadingActivity}
            searchQuery={searchQuery}
            selectedCategoryId={selectedCategoryId}
            selectedDomainFilter={selectedDomainFilter}
            selectedTopicId={selectedTopicId}
            onClearSearch={onClearSearch}
            onClearCategory={() => onSelectCategory(null)}
            onClearDomain={onClearDomainFilter}
            onClearTopic={() => onSelectTopic(null)}
            onLoadMore={onLoadMoreActivity}
            onSaveToMemory={onSaveToMemory}
            onOpenMemoryDetail={onOpenMemoryDetail}
          />
        </div>
      </section>
    </Wrapper>
  );
}
