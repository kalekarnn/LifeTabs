import { db } from '../../db/schema';
import type { Domain, Visit } from '../../types/lifetabs';
import { formatDomainDisplayName } from '../../utils/url';
import { classifyVisit } from '../categorization/localCategorizer';

/**
 * Efficient incremental domain aggregation.
 * Updates only domains touched by an incoming batch instead of rescanning the full visits table.
 */
export async function upsertDomainsIncremental(visits: Visit[]): Promise<void> {
  if (visits.length === 0) return;

  const grouped = new Map<
    string,
    { count: number; minTime: number; maxTime: number; categoryId: string }
  >();

  for (const v of visits) {
    if (v.isExcluded || !v.domain) continue;
    const prev = grouped.get(v.domain);
    if (prev) {
      prev.count += 1;
      prev.minTime = Math.min(prev.minTime, v.visitTime);
      prev.maxTime = Math.max(prev.maxTime, v.visitTime);
    } else {
      grouped.set(v.domain, {
        count: 1,
        minTime: v.visitTime,
        maxTime: v.visitTime,
        categoryId: v.categoryId,
      });
    }
  }

  if (grouped.size === 0) return;

  const domainKeys = Array.from(grouped.keys());
  const existingRows = await db.domains.bulkGet(domainKeys);
  const nextRows: Domain[] = [];

  domainKeys.forEach((domain, index) => {
    const delta = grouped.get(domain)!;
    const existing = existingRows[index];
    if (existing) {
      nextRows.push({
        ...existing,
        firstVisitedAt: Math.min(existing.firstVisitedAt, delta.minTime),
        lastVisitedAt: Math.max(existing.lastVisitedAt, delta.maxTime),
        visitCount: existing.visitCount + delta.count,
      });
    } else {
      nextRows.push({
        id: domain,
        domain,
        displayName: formatDomainDisplayName(domain),
        categoryId: delta.categoryId,
        firstVisitedAt: delta.minTime,
        lastVisitedAt: delta.maxTime,
        visitCount: delta.count,
      });
    }
  });

  await db.domains.bulkPut(nextRows);
}

/**
 * Recalculates domain aggregates strictly for affected domains (e.g., after Chrome history deletion).
 */
export async function recalculateDomains(affectedDomains: string[]): Promise<void> {
  const unique = Array.from(new Set(affectedDomains.filter(Boolean)));
  if (unique.length === 0) return;

  for (const domain of unique) {
    const remainingVisits = await db.visits.where('domain').equals(domain).toArray();
    if (remainingVisits.length === 0) {
      await db.domains.delete(domain);
      continue;
    }

    let firstVisitedAt = Infinity;
    let lastVisitedAt = 0;
    const categoryCounts = new Map<string, number>();

    for (const v of remainingVisits) {
      firstVisitedAt = Math.min(firstVisitedAt, v.visitTime);
      lastVisitedAt = Math.max(lastVisitedAt, v.visitTime);
      categoryCounts.set(v.categoryId, (categoryCounts.get(v.categoryId) ?? 0) + 1);
    }

    let topCategory = classifyVisit(domain);
    let topCount = -1;
    for (const [catId, count] of categoryCounts.entries()) {
      if (count > topCount) {
        topCount = count;
        topCategory = catId;
      }
    }

    await db.domains.put({
      id: domain,
      domain,
      displayName: formatDomainDisplayName(domain),
      categoryId: topCategory,
      firstVisitedAt,
      lastVisitedAt,
      visitCount: remainingVisits.length,
    });
  }
}
