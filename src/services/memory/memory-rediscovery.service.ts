import { db, INITIAL_CATEGORIES } from '../../db/schema';
import { getTopicDefinitionById } from '../intelligence/topic-normalization.service';
import { buildMemoryItemFromSaved } from './memory.service';
import { getMemoryNotesMap } from './memory-notes.service';
import { getTagsByMemoryMap } from './memory-tags.service';
import type {
  MemoryItem,
  MemoryRediscoveryReport,
  RediscoveryItem,
  Visit,
} from './memory.types';

const DAY_MS = 24 * 60 * 60 * 1000;

interface PageAggregate {
  normalizedUrl: string;
  latest: Visit;
  firstVisitedAt: number;
  lastVisitedAt: number;
  visitCount: number;
  topicIds: Set<string>;
}

/**
 * Builds deterministic rediscovery shelves strictly from local visits and saved memories:
 * - Frequently revisited: >= 3 visits in the last 30 days
 * - Recently revisited: >= 2 visits in the last 7 days
 * - Forgotten gems: >= 3 total visits, not visited in >= 14 days
 * - Continue exploring: pages matching top/important topics or pinned categories not visited in >= 24 hours
 */
export function buildRediscoveryFromItems(
  items: MemoryItem[],
  importantTopicIds: Set<string>,
  nowMs = Date.now()
): MemoryRediscoveryReport {
  const cutoff30d = nowMs - 30 * DAY_MS;
  const cutoff7d = nowMs - 7 * DAY_MS;
  const cutoff14d = nowMs - 14 * DAY_MS;
  const cutoff24h = nowMs - DAY_MS;

  const usedUrls = new Set<string>();

  const frequentlyRevisited: RediscoveryItem[] = items
    .filter(
      (i) =>
        i.visitCount >= 3 &&
        i.lastVisitedAt >= cutoff30d &&
        i.lastVisitedAt > cutoff14d
    )
    .sort((a, b) => b.visitCount - a.visitCount || b.lastVisitedAt - a.lastVisitedAt)
    .slice(0, 4)
    .map((item) => {
      usedUrls.add(item.normalizedUrl);
      return {
        item,
        reason: `Revisited ${item.visitCount} times in your active 14-day window`,
        metricLabel: `${item.visitCount} visits`,
      };
    });

  const recentlyRevisited: RediscoveryItem[] = items
    .filter(
      (i) =>
        !usedUrls.has(i.normalizedUrl) &&
        i.visitCount >= 2 &&
        i.lastVisitedAt >= cutoff7d
    )
    .sort((a, b) => b.lastVisitedAt - a.lastVisitedAt || b.visitCount - a.visitCount)
    .slice(0, 4)
    .map((item) => {
      usedUrls.add(item.normalizedUrl);
      return {
        item,
        reason: `Returned to ${item.visitCount} times this week`,
        metricLabel: `${item.visitCount}× this week`,
      };
    });

  const forgottenGems: RediscoveryItem[] = items
    .filter(
      (i) =>
        !usedUrls.has(i.normalizedUrl) &&
        i.visitCount >= 3 &&
        i.lastVisitedAt <= cutoff14d
    )
    .sort((a, b) => b.visitCount - a.visitCount || a.lastVisitedAt - b.lastVisitedAt)
    .slice(0, 4)
    .map((item) => {
      usedUrls.add(item.normalizedUrl);
      const daysAgo = Math.max(14, Math.round((nowMs - item.lastVisitedAt) / DAY_MS));
      return {
        item,
        reason: `Visited ${item.visitCount} times earlier, untouched for ${daysAgo} days`,
        metricLabel: `${daysAgo}d ago`,
      };
    });

  // Collect core interests from important topics + pinned categories/topics
  const interestTopics = new Set<string>(importantTopicIds);
  const interestCategories = new Set<string>();
  for (const item of items) {
    if (item.isPinned || item.isSaved) {
      for (const tid of item.topicIds) interestTopics.add(tid);
      if (item.categoryId !== 'other') interestCategories.add(item.categoryId);
    }
  }
  // Fallback to top frequent topics if no pinned memories exist yet
  if (interestTopics.size === 0) {
    for (const item of items.slice(0, 12)) {
      for (const tid of item.topicIds) interestTopics.add(tid);
    }
  }

  const continueExploring: RediscoveryItem[] = items
    .filter((i) => {
      if (usedUrls.has(i.normalizedUrl)) return false;
      if (i.lastVisitedAt > cutoff24h) return false;
      const sharesTopic = i.topicIds.some((tid) => interestTopics.has(tid));
      const sharesCat = interestCategories.has(i.categoryId);
      return sharesTopic || sharesCat;
    })
    .sort((a, b) => {
      const aPinned = a.isPinned ? 2 : a.isSaved ? 1 : 0;
      const bPinned = b.isPinned ? 2 : b.isSaved ? 1 : 0;
      if (bPinned !== aPinned) return bPinned - aPinned;
      return b.visitCount - a.visitCount || b.lastVisitedAt - a.lastVisitedAt;
    })
    .slice(0, 4)
    .map((item) => {
      const matchedTopic = item.topicNames.find((_, idx) =>
        interestTopics.has(item.topicIds[idx])
      );
      return {
        item,
        reason: matchedTopic
          ? `Aligns with your recurring interest in ${matchedTopic}`
          : `Related to your ${item.categoryName} exploration`,
        metricLabel: matchedTopic ?? item.categoryName,
      };
    });

  return {
    frequentlyRevisited,
    recentlyRevisited,
    forgottenGems,
    continueExploring,
  };
}

export async function getMemoryRediscoveryFromDB(
  nowMs = Date.now()
): Promise<MemoryRediscoveryReport> {
  const [savedList, notesMap, tagsMap, categories, topics, domains, overrides] =
    await Promise.all([
      db.savedMemories.toArray(),
      getMemoryNotesMap(),
      getTagsByMemoryMap(),
      db.categories.toArray(),
      db.topics.toArray(),
      db.domains.toArray(),
      db.categoryOverrides.toArray(),
    ]);

  const excludedDomains = new Set(
    overrides.filter((o) => o.excludedFromIntelligence).map((o) => o.domain)
  );
  const activeCategories = categories.length > 0 ? categories : INITIAL_CATEGORIES;
  const catMap = new Map(activeCategories.map((c) => [c.id, { name: c.name, color: c.color }]));
  const topicNameMap = new Map(topics.map((t) => [t.id, t.name]));
  const importantTopics = new Set(topics.filter((t) => t.important).map((t) => t.id));
  const domainFaviconMap = new Map(domains.map((d) => [d.domain, d.faviconUrl]));

  // Stream bounded recent + historical sample (up to 8,000 most recent visits in reverse chronological order)
  const pageAgg = new Map<string, PageAggregate>();
  const recentVisits = await db.visits
    .orderBy('visitTime')
    .reverse()
    .limit(8000)
    .toArray();

  for (const v of recentVisits) {
    if (v.isExcluded || excludedDomains.has(v.domain)) continue;
    const cur = pageAgg.get(v.normalizedUrl);
    if (cur) {
      cur.visitCount += 1;
      cur.firstVisitedAt = Math.min(cur.firstVisitedAt, v.visitTime);
      cur.lastVisitedAt = Math.max(cur.lastVisitedAt, v.visitTime);
      for (const tid of v.topicIds ?? []) cur.topicIds.add(tid);
    } else {
      pageAgg.set(v.normalizedUrl, {
        normalizedUrl: v.normalizedUrl,
        latest: v,
        firstVisitedAt: v.visitTime,
        lastVisitedAt: v.visitTime,
        visitCount: 1,
        topicIds: new Set(v.topicIds ?? []),
      });
    }
  }

  const savedByUrl = new Map(
    savedList.filter((s) => !s.deletedAt).map((s) => [s.normalizedUrl, s])
  );
  const items: MemoryItem[] = [];

  for (const [normUrl, agg] of pageAgg.entries()) {
    const saved = savedByUrl.get(normUrl);
    if (saved) {
      const merged = buildMemoryItemFromSaved(saved, {
        note: notesMap.get(saved.id) ?? null,
        tags: tagsMap.get(saved.id) ?? [],
        categoryMap: catMap,
        topicNameMap,
      });
      merged.visitCount = Math.max(merged.visitCount, agg.visitCount);
      merged.firstVisitedAt = Math.min(merged.firstVisitedAt, agg.firstVisitedAt);
      merged.lastVisitedAt = Math.max(merged.lastVisitedAt, agg.lastVisitedAt);
      items.push(merged);
    } else {
      const v = agg.latest;
      const cat = catMap.get(v.categoryId) ?? { name: 'Other', color: '#94A3B8' };
      const tids = Array.from(agg.topicIds);
      items.push({
        id: `page::${normUrl}`,
        normalizedUrl: normUrl,
        url: v.url,
        title: v.title,
        domain: v.domain,
        faviconUrl: domainFaviconMap.get(v.domain),
        categoryId: v.categoryId,
        categoryName: cat.name,
        categoryColor: cat.color,
        topicIds: tids,
        topicNames: tids.map(
          (tid) => topicNameMap.get(tid) ?? getTopicDefinitionById(tid)?.name ?? tid
        ),
        firstVisitedAt: agg.firstVisitedAt,
        lastVisitedAt: agg.lastVisitedAt,
        visitCount: agg.visitCount,
        isSaved: false,
        isPinned: false,
        note: null,
        tags: [],
        collectionIds: [],
      });
    }
  }

  // Include any saved memories whose visits were pruned beyond 8k
  for (const saved of savedByUrl.values()) {
    if (pageAgg.has(saved.normalizedUrl)) continue;
    items.push(
      buildMemoryItemFromSaved(saved, {
        note: notesMap.get(saved.id) ?? null,
        tags: tagsMap.get(saved.id) ?? [],
        categoryMap: catMap,
        topicNameMap,
      })
    );
  }

  return buildRediscoveryFromItems(items, importantTopics, nowMs);
}
