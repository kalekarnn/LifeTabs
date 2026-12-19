import { db, EMPTY_SYNC_STATE, INITIAL_CATEGORIES } from '../../db/schema';
import type {
  ActivityPageQuery,
  ActivityPageResult,
  CollectionStatus,
  DashboardSnapshot,
  DateFilterState,
  Domain,
  ExtensionSettings,
  SyncState,
} from '../../types/lifetabs';
import { buildInterestAnalysisFromDB } from '../intelligence/intelligence-orchestrator.service';
import { buildCategoryBreakdown } from './category-analytics.service';
import { computeComparison, resolveDateBounds } from './comparison.service';
import { getDailyStatsInRange } from './daily-stats.service';
import { buildTopWebsites } from './domain-analytics.service';
import { generateStructuredInsights } from './insights.service';
import { groupVisitsIntoSessions } from './sessionService';
import { buildTimelineSeries } from './timeline.service';

export interface BuildSnapshotOptions {
  dateFilter: DateFilterState;
  settings: ExtensionSettings;
  collectionStatus: CollectionStatus;
  hasHistoryPermission: boolean;
  syncState?: SyncState;
  categoryFilter?: string | null;
}

/**
 * Computes the complete Phase 3 + Phase 4 DashboardSnapshot from local IndexedDB records
 * using indexed range queries, cached aggregates, and incremental local intelligence.
 */
export async function buildDashboardSnapshotFromDB(
  options: BuildSnapshotOptions
): Promise<DashboardSnapshot> {
  const {
    dateFilter,
    settings,
    collectionStatus,
    hasHistoryPermission,
    syncState,
    categoryFilter,
  } = options;

  const [earliestVisit, totalStoredVisitsCount, categories] = await Promise.all([
    db.visits.orderBy('visitTime').first(),
    db.visits.count(),
    db.categories.toArray(),
  ]);

  const bounds = resolveDateBounds(dateFilter, Date.now(), earliestVisit?.visitTime);

  const [currentVisits, previousVisits, dailyStats, allDomainRecords] = await Promise.all([
    db.visits.where('visitTime').between(bounds.start, bounds.end, true, true).reverse().toArray(),
    bounds.hasComparison
      ? db.visits
          .where('visitTime')
          .between(bounds.prevStart, bounds.prevEnd, true, true)
          .toArray()
      : Promise.resolve([]),
    bounds.granularity === 'daily'
      ? getDailyStatsInRange(bounds.start, bounds.end)
      : Promise.resolve([]),
    db.domains.toArray(),
  ]);

  const domainMap = new Map<string, Domain>(allDomainRecords.map((d) => [d.domain, d]));
  const activeCategories = categories.length > 0 ? categories : INITIAL_CATEGORIES;

  const { topDomains, newDomainsCount } = buildTopWebsites(currentVisits, domainMap, bounds);

  const prevDomainSet = new Set<string>();
  let prevNewDomainsCount = 0;
  for (const pv of previousVisits) {
    if (!pv.isExcluded) prevDomainSet.add(pv.domain);
  }
  if (bounds.hasComparison) {
    for (const domName of prevDomainSet) {
      const rec = domainMap.get(domName);
      if (rec && rec.firstVisitedAt >= bounds.prevStart && rec.firstVisitedAt <= bounds.prevEnd) {
        prevNewDomainsCount += 1;
      }
    }
  }

  const categoryBreakdown = buildCategoryBreakdown(
    currentVisits,
    previousVisits,
    activeCategories,
    bounds.hasComparison
  );

  const timelineSeries = buildTimelineSeries(bounds, currentVisits, dailyStats);
  const { sessions } = groupVisitsIntoSessions(currentVisits, settings.sessionGapMinutes);

  const intelligence = await buildInterestAnalysisFromDB(bounds, currentVisits, categoryFilter);

  const insights = generateStructuredInsights({
    visits: currentVisits,
    previousVisitsCount: previousVisits.length,
    topDomains,
    newDomainsCount,
    categoryBreakdown,
    dailyStats,
    bounds,
    intelligence,
  });

  return {
    mode: 'extension',
    dateFilter,
    periodLabel: bounds.label,
    timelineGranularity: bounds.granularity,
    collectionStatus,
    hasHistoryPermission,
    totalStoredVisitsCount,
    totalVisits: currentVisits.length,
    visitsComparison: computeComparison(
      currentVisits.length,
      previousVisits.length,
      bounds.comparisonLabel,
      bounds.hasComparison
    ),
    uniqueDomains: topDomains.length,
    domainsComparison: computeComparison(
      topDomains.length,
      prevDomainSet.size,
      bounds.comparisonLabel,
      bounds.hasComparison
    ),
    newDomainsCount,
    newDomainsComparison: computeComparison(
      newDomainsCount,
      prevNewDomainsCount,
      bounds.comparisonLabel,
      bounds.hasComparison
    ),
    mostVisitedDomain: topDomains[0] ?? null,
    topCategory: categoryBreakdown[0] ?? null,
    sessionsCount: sessions.length,
    sessions: sessions.slice(-15).reverse(),
    topDomains,
    categoryBreakdown,
    timelineSeries,
    dailyTrend: dailyStats,
    recentVisits: currentVisits.slice(0, 25),
    insights,
    intelligence,
    syncState: syncState ?? { ...EMPTY_SYNC_STATE },
  };
}

/**
 * Paginated, multi-filtered activity feed query over IndexedDB.
 * Supports date window, domain, category, topicId, and text search without full history scans.
 */
export async function queryRecentActivityFromDB(
  query: ActivityPageQuery
): Promise<ActivityPageResult> {
  const earliest =
    query.range.preset === 'all' ? await db.visits.orderBy('visitTime').first() : undefined;
  const bounds = resolveDateBounds(query.range, Date.now(), earliest?.visitTime);

  const searchLower = query.search?.trim().toLowerCase() ?? '';
  const categoryFilter = query.categoryId && query.categoryId !== 'all' ? query.categoryId : null;
  const domainFilter = query.domain && query.domain !== 'all' ? query.domain.toLowerCase() : null;
  const topicFilter = query.topicId && query.topicId !== 'all' ? query.topicId : null;

  const collection = domainFilter
    ? db.visits
        .where('[domain+visitTime]')
        .between([domainFilter, bounds.start], [domainFilter, bounds.end], true, true)
        .reverse()
    : categoryFilter
    ? db.visits
        .where('[categoryId+visitTime]')
        .between([categoryFilter, bounds.start], [categoryFilter, bounds.end], true, true)
        .reverse()
    : db.visits.where('visitTime').between(bounds.start, bounds.end, true, true).reverse();

  const matches: ActivityPageResult['items'] = [];
  let totalMatching = 0;

  await collection.each((visit) => {
    if (visit.isExcluded) return;
    if (categoryFilter && visit.categoryId !== categoryFilter) return;
    if (domainFilter && visit.domain !== domainFilter) return;
    if (topicFilter && !(visit.topicIds ?? []).includes(topicFilter)) return;
    if (searchLower) {
      const hayTitle = visit.title.toLowerCase();
      const hayDom = visit.domain.toLowerCase();
      const hayUrl = visit.normalizedUrl.toLowerCase();
      if (
        !hayTitle.includes(searchLower) &&
        !hayDom.includes(searchLower) &&
        !hayUrl.includes(searchLower)
      ) {
        return;
      }
    }

    if (totalMatching >= query.offset && matches.length < query.limit) {
      matches.push(visit);
    }
    totalMatching += 1;
  });

  return {
    items: matches,
    totalMatching,
    hasMore: query.offset + matches.length < totalMatching,
  };
}
