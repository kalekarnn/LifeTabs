import { db, INITIAL_CATEGORIES } from '../../db/schema';
import { resolveDateBounds } from '../analytics/comparison.service';
import { getTopicDefinitionById } from '../intelligence/topic-normalization.service';
import { applyMemoryFilters, sortMemoryItems } from './memory-filters.service';
import { normalizeSearchTokens, scoreMemoryCandidate } from './memory-ranking.service';
import { findRelatedMemoriesFromDB } from './memory-related.service';
import {
  buildMemoryItemFromSaved,
  listCollectionsFromDB,
  registerMemoryServiceCacheInvalidator,
} from './memory.service';
import { getMemoryNotesMap, registerNotesCacheInvalidator } from './memory-notes.service';
import { getTagsByMemoryMap, registerTagsCacheInvalidator } from './memory-tags.service';
import type {
  MemoryDetailData,
  MemoryItem,
  MemorySearchQuery,
  MemorySearchResult,
  Visit,
} from './memory.types';

const SEARCH_CACHE_MAX_ENTRIES = 12;

interface CacheEntry {
  items: MemoryItem[];
  totalSavedCount: number;
  totalPinnedCount: number;
  totalHistoryPagesCount: number;
}

const searchResultCache = new Map<string, CacheEntry>();

export function invalidateMemorySearchCache(): void {
  searchResultCache.clear();
}

registerNotesCacheInvalidator(invalidateMemorySearchCache);
registerTagsCacheInvalidator(invalidateMemorySearchCache);
registerMemoryServiceCacheInvalidator(invalidateMemorySearchCache);

function makeQueryCacheKey(query: MemorySearchQuery): string {
  return JSON.stringify({
    search: (query.search ?? '').trim().toLowerCase(),
    quickFilter: query.quickFilter ?? 'all',
    categoryId: query.categoryId ?? 'all',
    topicId: query.topicId ?? 'all',
    domain: query.domain ?? 'all',
    tagId: query.tagId ?? 'all',
    collectionId: query.collectionId ?? 'all',
    dateRange: query.dateRange ?? { preset: 'all' },
    sortBy: query.sortBy ?? 'relevance',
  });
}

function writeCache(key: string, entry: CacheEntry): void {
  if (searchResultCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
    const oldestKey = searchResultCache.keys().next().value;
    if (oldestKey) searchResultCache.delete(oldestKey);
  }
  searchResultCache.set(key, entry);
}

interface PageVisitAggregator {
  latest: Visit;
  firstVisitedAt: number;
  lastVisitedAt: number;
  visitCount: number;
  topicIds: Set<string>;
}

/**
 * Local indexed search & paginated query over saved memories + browsing history.
 * Uses selective Dexie indexes, bounded chunk iteration, result caching, and page-level
 * deduplication so React never holds the full browsing database in state.
 */
export async function queryMemoriesFromDB(
  query: MemorySearchQuery
): Promise<MemorySearchResult> {
  const offset = Math.max(0, query.offset ?? 0);
  const limit = Math.max(1, Math.min(100, query.limit ?? 24));
  const cacheKey = makeQueryCacheKey(query);

  const cached = searchResultCache.get(cacheKey);
  if (cached) {
    const pageSlice = cached.items.slice(offset, offset + limit);
    return {
      items: pageSlice,
      totalMatching: cached.items.length,
      hasMore: offset + pageSlice.length < cached.items.length,
      totalSavedCount: cached.totalSavedCount,
      totalPinnedCount: cached.totalPinnedCount,
      totalHistoryPagesCount: cached.totalHistoryPagesCount,
    };
  }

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

  const activeSaved = savedList.filter((m) => !m.deletedAt);
  const totalSavedCount = activeSaved.length;
  const totalPinnedCount = activeSaved.filter((m) => m.isPinned).length;

  const excludedDomains = new Set(
    overrides.filter((o) => o.excludedFromIntelligence).map((o) => o.domain)
  );
  const activeCategories = categories.length > 0 ? categories : INITIAL_CATEGORIES;
  const catMap = new Map(activeCategories.map((c) => [c.id, { name: c.name, color: c.color }]));
  const topicNameMap = new Map(topics.map((t) => [t.id, t.name]));
  const domainFaviconMap = new Map(domains.map((d) => [d.domain, d.faviconUrl]));

  const savedByUrl = new Map<string, MemoryItem>();
  for (const saved of activeSaved) {
    const item = buildMemoryItemFromSaved(saved, {
      note: notesMap.get(saved.id) ?? null,
      tags: tagsMap.get(saved.id) ?? [],
      categoryMap: catMap,
      topicNameMap,
    });
    if (!item.faviconUrl) {
      item.faviconUrl = domainFaviconMap.get(saved.domain);
    }
    savedByUrl.set(saved.normalizedUrl, item);
  }

  const quick = query.quickFilter ?? 'all';
  const savedOnlyMode =
    quick === 'saved' ||
    quick === 'pinned' ||
    Boolean(query.tagId && query.tagId !== 'all') ||
    Boolean(query.collectionId && query.collectionId !== 'all');

  const combinedItems: MemoryItem[] = [];
  let totalHistoryPagesCount = savedByUrl.size;

  if (savedOnlyMode) {
    combinedItems.push(...savedByUrl.values());
  } else {
    const nowMs = Date.now();
    const catFilter =
      query.categoryId && query.categoryId !== 'all' ? query.categoryId : null;
    const topicFilter =
      query.topicId && query.topicId !== 'all' ? query.topicId : null;
    const domainFilter =
      query.domain && query.domain !== 'all' ? query.domain.toLowerCase() : null;

    const effectiveBounds =
      query.dateRange && query.dateRange.preset !== 'all'
        ? resolveDateBounds(query.dateRange, nowMs)
        : quick === 'recently_visited' || quick === 'recently_discovered'
        ? resolveDateBounds({ preset: '7d' }, nowMs)
        : null;

    const rangeStart = effectiveBounds?.start ?? 0;
    const rangeEnd = effectiveBounds?.end ?? nowMs + 60_000;

    // Stream visits in a single IndexedDB cursor pass using the most selective Dexie index
    const pageAgg = new Map<string, PageVisitAggregator>();

    const collection = domainFilter
      ? db.visits
          .where('[domain+visitTime]')
          .between([domainFilter, rangeStart], [domainFilter, rangeEnd], true, true)
          .reverse()
      : catFilter
      ? db.visits
          .where('[categoryId+visitTime]')
          .between([catFilter, rangeStart], [catFilter, rangeEnd], true, true)
          .reverse()
      : topicFilter
      ? db.visits.where('topicIds').equals(topicFilter)
      : effectiveBounds
      ? db.visits
          .where('visitTime')
          .between(rangeStart, rangeEnd, true, true)
          .reverse()
      : db.visits.orderBy('visitTime').reverse();

    await collection.each((v) => {
      if (v.isExcluded || excludedDomains.has(v.domain)) return;
      if (effectiveBounds && (v.visitTime < rangeStart || v.visitTime > rangeEnd)) return;
      if (catFilter && v.categoryId !== catFilter) return;
      if (domainFilter && v.domain.toLowerCase() !== domainFilter) return;
      if (topicFilter && !(v.topicIds ?? []).includes(topicFilter)) return;

      const cur = pageAgg.get(v.normalizedUrl);
      if (cur) {
        cur.visitCount += 1;
        cur.firstVisitedAt = Math.min(cur.firstVisitedAt, v.visitTime);
        if (v.visitTime >= cur.lastVisitedAt) {
          cur.lastVisitedAt = v.visitTime;
          cur.latest = v;
        }
        for (const tid of v.topicIds ?? []) cur.topicIds.add(tid);
      } else {
        pageAgg.set(v.normalizedUrl, {
          latest: v,
          firstVisitedAt: v.visitTime,
          lastVisitedAt: v.visitTime,
          visitCount: 1,
          topicIds: new Set(v.topicIds ?? []),
        });
      }
    });

    totalHistoryPagesCount = pageAgg.size;

    for (const [normUrl, agg] of pageAgg.entries()) {
      const saved = savedByUrl.get(normUrl);
      if (saved) {
        combinedItems.push({
          ...saved,
          visitCount: Math.max(saved.visitCount, agg.visitCount),
          firstVisitedAt: Math.min(saved.firstVisitedAt, agg.firstVisitedAt),
          lastVisitedAt: Math.max(saved.lastVisitedAt, agg.lastVisitedAt),
        });
      } else {
        const v = agg.latest;
        const cat = catMap.get(v.categoryId) ?? { name: 'Other', color: '#94A3B8' };
        const tids = Array.from(agg.topicIds);
        combinedItems.push({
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

    // Ensure saved memories without recent visits in the indexed slice still participate
    for (const [normUrl, savedItem] of savedByUrl.entries()) {
      if (!pageAgg.has(normUrl)) {
        combinedItems.push(savedItem);
      }
    }
  }

  const filtered = applyMemoryFilters(combinedItems, query);
  const rawSearch = query.search?.trim() ?? '';
  const tokens = normalizeSearchTokens(rawSearch);
  const hasSearch = tokens.length > 0;

  let matchedItems = filtered;
  if (hasSearch) {
    const scored: MemoryItem[] = [];
    for (const item of filtered) {
      const res = scoreMemoryCandidate(item, rawSearch, tokens);
      if (res.score > 0) {
        scored.push({
          ...item,
          relevanceScore: res.score,
          matchedFields: res.matchedFields,
        });
      }
    }
    matchedItems = scored;
  }

  const sorted = sortMemoryItems(matchedItems, query.sortBy ?? 'relevance', hasSearch);

  writeCache(cacheKey, {
    items: sorted,
    totalSavedCount,
    totalPinnedCount,
    totalHistoryPagesCount,
  });

  const pageSlice = sorted.slice(offset, offset + limit);
  return {
    items: pageSlice,
    totalMatching: sorted.length,
    hasMore: offset + pageSlice.length < sorted.length,
    totalSavedCount,
    totalPinnedCount,
    totalHistoryPagesCount,
  };
}

export async function getMemoryDetailFromDB(
  normalizedUrl: string
): Promise<MemoryDetailData | null> {
  const [saved, visits, collections, categories, topics, domains] = await Promise.all([
    db.savedMemories.where('normalizedUrl').equals(normalizedUrl).first(),
    db.visits.where('normalizedUrl').equals(normalizedUrl).toArray(),
    listCollectionsFromDB(),
    db.categories.toArray(),
    db.topics.toArray(),
    db.domains.toArray(),
  ]);

  if (!saved && visits.length === 0) {
    return null;
  }

  const activeCategories = categories.length > 0 ? categories : INITIAL_CATEGORIES;
  const catMap = new Map(activeCategories.map((c) => [c.id, { name: c.name, color: c.color }]));
  const topicNameMap = new Map(topics.map((t) => [t.id, t.name]));
  const domainFaviconMap = new Map(domains.map((d) => [d.domain, d.faviconUrl]));

  let item: MemoryItem;
  if (saved && !saved.deletedAt) {
    const [notesMap, tagsMap] = await Promise.all([
      getMemoryNotesMap([saved.id]),
      getTagsByMemoryMap(),
    ]);
    item = buildMemoryItemFromSaved(saved, {
      note: notesMap.get(saved.id) ?? null,
      tags: tagsMap.get(saved.id) ?? [],
      categoryMap: catMap,
      topicNameMap,
    });
    if (visits.length > 0) {
      item.visitCount = Math.max(item.visitCount, visits.length);
      item.firstVisitedAt = Math.min(
        item.firstVisitedAt,
        ...visits.map((v) => v.visitTime)
      );
      item.lastVisitedAt = Math.max(
        item.lastVisitedAt,
        ...visits.map((v) => v.visitTime)
      );
    }
    if (!item.faviconUrl) {
      item.faviconUrl = domainFaviconMap.get(item.domain);
    }
  } else {
    const sortedVisits = [...visits].sort((a, b) => b.visitTime - a.visitTime);
    const latest = sortedVisits[0];
    const earliest = sortedVisits[sortedVisits.length - 1];
    const topicSet = new Set<string>();
    for (const v of visits) {
      for (const tid of v.topicIds ?? []) topicSet.add(tid);
    }
    const tids = Array.from(topicSet);
    const cat = catMap.get(latest.categoryId) ?? { name: 'Other', color: '#94A3B8' };

    item = {
      id: `page::${normalizedUrl}`,
      normalizedUrl,
      url: latest.url,
      title: latest.title,
      domain: latest.domain,
      faviconUrl: domainFaviconMap.get(latest.domain),
      categoryId: latest.categoryId,
      categoryName: cat.name,
      categoryColor: cat.color,
      topicIds: tids,
      topicNames: tids.map(
        (tid) => topicNameMap.get(tid) ?? getTopicDefinitionById(tid)?.name ?? tid
      ),
      firstVisitedAt: earliest.visitTime,
      lastVisitedAt: latest.visitTime,
      visitCount: visits.length,
      isSaved: false,
      isPinned: false,
      note: null,
      tags: [],
      collectionIds: [],
    };
  }

  const relatedMemories = await findRelatedMemoriesFromDB(item, 6);
  return {
    item,
    relatedMemories,
    collections,
  };
}
