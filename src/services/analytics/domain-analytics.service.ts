import { db, INITIAL_CATEGORIES } from '../../db/schema';
import { formatDomainDisplayName, toLocalDateKey } from '../../utils/url';
import {
  getDomainIntelligenceSummaryFromDB,
  setDomainCategoryOverrideInDB,
} from '../intelligence/intelligence-orchestrator.service';
import type {
  DateRangeBounds,
  Domain,
  DomainDetailData,
  DomainSortKey,
  TopWebsiteItem,
  Visit,
} from './analytics.types';
import { groupVisitsIntoSessions } from './sessionService';

/**
 * Aggregates Top Websites for the active range and identifies newly discovered domains
 * (domains whose first recorded visit across all local history falls within `bounds`).
 */
export function buildTopWebsites(
  periodVisits: Visit[],
  domainRecordsMap: Map<string, Domain>,
  bounds: DateRangeBounds
): { topDomains: TopWebsiteItem[]; newDomainsCount: number } {
  const grouped = new Map<
    string,
    {
      count: number;
      firstInPeriod: number;
      lastInPeriod: number;
      categoryId: string;
    }
  >();

  let totalPeriodVisits = 0;
  for (const v of periodVisits) {
    if (v.isExcluded) continue;
    totalPeriodVisits += 1;
    const prev = grouped.get(v.domain);
    if (prev) {
      prev.count += 1;
      prev.firstInPeriod = Math.min(prev.firstInPeriod, v.visitTime);
      prev.lastInPeriod = Math.max(prev.lastInPeriod, v.visitTime);
    } else {
      grouped.set(v.domain, {
        count: 1,
        firstInPeriod: v.visitTime,
        lastInPeriod: v.visitTime,
        categoryId: v.categoryId || 'other',
      });
    }
  }

  let newDomainsCount = 0;
  const items: TopWebsiteItem[] = [];
  const safeTotal = Math.max(1, totalPeriodVisits);

  for (const [domain, stats] of grouped.entries()) {
    const stored = domainRecordsMap.get(domain);
    const firstEver = stored ? stored.firstVisitedAt : stats.firstInPeriod;
    const lastEver = stored ? Math.max(stored.lastVisitedAt, stats.lastInPeriod) : stats.lastInPeriod;
    const isNewInPeriod = firstEver >= bounds.start && firstEver <= bounds.end;

    if (isNewInPeriod) {
      newDomainsCount += 1;
    }

    items.push({
      domain,
      displayName: stored?.displayName ?? formatDomainDisplayName(domain),
      faviconUrl: stored?.faviconUrl,
      categoryId: stored?.categoryId ?? stats.categoryId,
      visitCount: stats.count,
      percentage: Math.round((stats.count / safeTotal) * 100),
      firstVisitedAt: firstEver,
      lastVisitedAt: lastEver,
      isNewInPeriod,
    });
  }

  items.sort((a, b) => b.visitCount - a.visitCount);
  return { topDomains: items, newDomainsCount };
}

export function sortTopWebsites(items: TopWebsiteItem[], sortBy: DomainSortKey): TopWebsiteItem[] {
  const copy = [...items];
  if (sortBy === 'recently_visited') {
    return copy.sort((a, b) => b.lastVisitedAt - a.lastVisitedAt);
  }
  if (sortBy === 'newly_discovered') {
    return copy.sort((a, b) => {
      if (a.isNewInPeriod !== b.isNewInPeriod) {
        return a.isNewInPeriod ? -1 : 1;
      }
      return b.firstVisitedAt - a.firstVisitedAt;
    });
  }
  return copy.sort((a, b) => b.visitCount - a.visitCount);
}

/**
 * Loads detailed analytics + explainable intelligence metadata for a single domain from IndexedDB.
 */
export async function getDomainDetailFromDB(
  domainName: string,
  bounds: DateRangeBounds,
  periodTotalVisits: number,
  sessionGapMinutes = 30
): Promise<DomainDetailData | null> {
  const storedDomain = await db.domains.get(domainName);
  const allDomainVisits = await db.visits
    .where('[domain+visitTime]')
    .between([domainName, 0], [domainName, Date.now()], true, true)
    .reverse()
    .toArray();

  if (!storedDomain && allDomainVisits.length === 0) {
    return null;
  }

  const periodVisitsList = allDomainVisits.filter(
    (v) => v.visitTime >= bounds.start && v.visitTime <= bounds.end
  );

  const dayCounts = new Map<string, number>();
  for (const v of periodVisitsList.length > 0 ? periodVisitsList : allDomainVisits.slice(0, 100)) {
    const key = toLocalDateKey(v.visitTime);
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
  }

  const dailyTrend = Array.from(dayCounts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, visits]) => ({
      date,
      label: date.slice(5),
      visits,
    }));

  const { sessions } = groupVisitsIntoSessions(allDomainVisits.slice(0, 200), sessionGapMinutes);
  const domainMeta: Domain = storedDomain ?? {
    id: domainName,
    domain: domainName,
    displayName: formatDomainDisplayName(domainName),
    categoryId: allDomainVisits[0]?.categoryId ?? 'other',
    firstVisitedAt: allDomainVisits[allDomainVisits.length - 1]?.visitTime ?? Date.now(),
    lastVisitedAt: allDomainVisits[0]?.visitTime ?? Date.now(),
    visitCount: allDomainVisits.length,
  };

  const catDef =
    INITIAL_CATEGORIES.find((c) => c.id === domainMeta.categoryId) ??
    INITIAL_CATEGORIES[INITIAL_CATEGORIES.length - 1];

  const intelSummary = await getDomainIntelligenceSummaryFromDB(
    domainName,
    allDomainVisits[0]?.title ?? ''
  );

  return {
    domain: domainMeta,
    periodVisits: periodVisitsList.length,
    totalStoredVisits: allDomainVisits.length,
    percentageOfPeriod:
      periodTotalVisits > 0
        ? Math.round((periodVisitsList.length / periodTotalVisits) * 100)
        : 0,
    dailyTrend,
    recentPages: allDomainVisits.slice(0, 15),
    relatedSessions: sessions.slice(-6).reverse(),
    categoryName: catDef.name,
    categoryColor: catDef.color,
    classification: intelSummary.classification,
    topics: intelSummary.topics,
  };
}

/**
 * Allows manual reclassification of a domain, persists a user override,
 * and recalculates affected visits, pageTopics, and daily stats.
 */
export async function updateDomainCategoryInDB(
  domainName: string,
  newCategoryId: string
): Promise<void> {
  await setDomainCategoryOverrideInDB(domainName, newCategoryId, { isConfirmed: false });
}
