import { db } from '../../db/schema';
import { formatDomainDisplayName, toLocalDateKey } from '../../utils/url';
import { classifyVisit } from '../categorization/localCategorizer';
import type { DailyStats, Domain, Visit } from './analytics.types';

/**
 * Incrementally merges a batch of newly persisted visits into DailyStats rows.
 */
export async function updateDailyStatsIncremental(visits: Visit[]): Promise<void> {
  if (visits.length === 0) return;

  const byDate = new Map<string, Visit[]>();
  for (const v of visits) {
    if (v.isExcluded) continue;
    const key = toLocalDateKey(v.visitTime);
    const list = byDate.get(key) ?? [];
    list.push(v);
    byDate.set(key, list);
  }

  if (byDate.size === 0) return;

  const dateKeys = Array.from(byDate.keys());
  const existingRows = await db.dailyStats.bulkGet(dateKeys);
  const updates: DailyStats[] = [];

  for (let i = 0; i < dateKeys.length; i++) {
    const dateKey = dateKeys[i];
    const batchVisits = byDate.get(dateKey)!;
    const existing = existingRows[i];

    const catDist: Record<string, number> = { ...(existing?.categoryDistribution ?? {}) };
    const hourly =
      existing?.hourlyDistribution?.length === 24
        ? [...existing.hourlyDistribution]
        : new Array<number>(24).fill(0);
    const domainCounts = new Map<string, number>();
    for (const d of existing?.topDomains ?? []) {
      domainCounts.set(d.domain, d.visits);
    }

    for (const v of batchVisits) {
      catDist[v.categoryId] = (catDist[v.categoryId] ?? 0) + 1;
      const hr = new Date(v.visitTime).getHours();
      hourly[hr] = (hourly[hr] ?? 0) + 1;
      domainCounts.set(v.domain, (domainCounts.get(v.domain) ?? 0) + 1);
    }

    const topDomains = Array.from(domainCounts.entries())
      .map(([domain, count]) => ({ domain, visits: count }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 10);

    updates.push({
      date: dateKey,
      totalVisits: (existing?.totalVisits ?? 0) + batchVisits.length,
      uniqueDomains: domainCounts.size,
      categoryDistribution: catDist,
      topDomains,
      hourlyDistribution: hourly,
    });
  }

  await db.dailyStats.bulkPut(updates);
}

/**
 * Rebuilds DailyStats strictly for specific local dates (e.g. after deletion or reclassification).
 */
export async function recalculateDailyStatsForDates(dates: string[]): Promise<void> {
  const uniqueDates = Array.from(new Set(dates));
  for (const dateKey of uniqueDates) {
    const [year, month, day] = dateKey.split('-').map(Number);
    const start = new Date(year, month - 1, day, 0, 0, 0, 0).getTime();
    const end = new Date(year, month - 1, day, 23, 59, 59, 999).getTime();

    const dayVisits = await db.visits
      .where('visitTime')
      .between(start, end, true, true)
      .toArray();

    if (dayVisits.length === 0) {
      await db.dailyStats.delete(dateKey);
      continue;
    }

    const catDist: Record<string, number> = {};
    const hourly = new Array<number>(24).fill(0);
    const domainCounts = new Map<string, number>();

    for (const v of dayVisits) {
      if (v.isExcluded) continue;
      catDist[v.categoryId] = (catDist[v.categoryId] ?? 0) + 1;
      hourly[new Date(v.visitTime).getHours()] += 1;
      domainCounts.set(v.domain, (domainCounts.get(v.domain) ?? 0) + 1);
    }

    const topDomains = Array.from(domainCounts.entries())
      .map(([domain, visits]) => ({ domain, visits }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 10);

    await db.dailyStats.put({
      date: dateKey,
      totalVisits: dayVisits.filter((v) => !v.isExcluded).length,
      uniqueDomains: domainCounts.size,
      categoryDistribution: catDist,
      topDomains,
      hourlyDistribution: hourly,
    });
  }
}

/**
 * Reads cached DailyStats rows for a local date window.
 */
export async function getDailyStatsInRange(startMs: number, endMs: number): Promise<DailyStats[]> {
  const startKey = toLocalDateKey(startMs);
  const endKey = toLocalDateKey(endMs);
  return db.dailyStats.where('date').between(startKey, endKey, true, true).toArray();
}

/**
 * Rebuilds all DailyStats and Domain aggregates deterministically from source `db.visits`
 * using bounded cursor paging so large datasets do not exhaust memory.
 */
export async function rebuildAllAggregatesFromVisits(): Promise<{
  rebuiltDays: number;
  rebuiltDomains: number;
}> {
  const CHUNK_SIZE = 1000;
  const dailyMap = new Map<
    string,
    {
      totalVisits: number;
      catDist: Record<string, number>;
      hourly: number[];
      domainCounts: Map<string, number>;
    }
  >();
  const domainMap = new Map<string, Domain>();

  let lastId = 0;
  while (true) {
    const chunk = await db.visits.where('id').above(lastId).limit(CHUNK_SIZE).toArray();
    if (chunk.length === 0) break;

    for (const v of chunk) {
      if (v.isExcluded) continue;
      const dateKey = toLocalDateKey(v.visitTime);
      let day = dailyMap.get(dateKey);
      if (!day) {
        day = {
          totalVisits: 0,
          catDist: {},
          hourly: new Array<number>(24).fill(0),
          domainCounts: new Map(),
        };
        dailyMap.set(dateKey, day);
      }
      day.totalVisits += 1;
      day.catDist[v.categoryId] = (day.catDist[v.categoryId] ?? 0) + 1;
      day.hourly[new Date(v.visitTime).getHours()] += 1;
      day.domainCounts.set(v.domain, (day.domainCounts.get(v.domain) ?? 0) + 1);

      const dom = domainMap.get(v.domain);
      if (dom) {
        dom.visitCount += 1;
        dom.firstVisitedAt = Math.min(dom.firstVisitedAt, v.visitTime);
        dom.lastVisitedAt = Math.max(dom.lastVisitedAt, v.visitTime);
      } else {
        domainMap.set(v.domain, {
          id: v.domain,
          domain: v.domain,
          displayName: formatDomainDisplayName(v.domain),
          categoryId: v.categoryId || classifyVisit(v.domain, v.title),
          firstVisitedAt: v.visitTime,
          lastVisitedAt: v.visitTime,
          visitCount: 1,
        });
      }
    }

    if (chunk.length < CHUNK_SIZE) break;
    const nextLastId = chunk[chunk.length - 1].id;
    if (nextLastId === undefined || nextLastId <= lastId) break;
    lastId = nextLastId;
  }

  const dailyRecords: DailyStats[] = Array.from(dailyMap.entries()).map(([date, d]) => ({
    date,
    totalVisits: d.totalVisits,
    uniqueDomains: d.domainCounts.size,
    categoryDistribution: d.catDist,
    topDomains: Array.from(d.domainCounts.entries())
      .map(([domain, visits]) => ({ domain, visits }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 10),
    hourlyDistribution: d.hourly,
  }));

  const domainRecords = Array.from(domainMap.values());

  await db.transaction('rw', [db.dailyStats, db.domains], async () => {
    await db.dailyStats.clear();
    await db.domains.clear();
    if (dailyRecords.length > 0) await db.dailyStats.bulkPut(dailyRecords);
    if (domainRecords.length > 0) await db.domains.bulkPut(domainRecords);
  });

  return {
    rebuiltDays: dailyRecords.length,
    rebuiltDomains: domainRecords.length,
  };
}
