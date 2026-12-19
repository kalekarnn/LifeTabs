import { resolveDateBounds } from '../analytics/comparison.service';
import type { MemoryItem, MemorySearchQuery, MemorySortKey } from './memory.types';

const RECENTLY_VISITED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const RECENTLY_DISCOVERED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const FREQUENT_VISIT_MIN_COUNT = 3;

export function applyMemoryFilters(
  items: MemoryItem[],
  query: MemorySearchQuery,
  nowMs = Date.now()
): MemoryItem[] {
  const quick = query.quickFilter ?? 'all';
  const catFilter = query.categoryId && query.categoryId !== 'all' ? query.categoryId : null;
  const topicFilter = query.topicId && query.topicId !== 'all' ? query.topicId : null;
  const domainFilter = query.domain && query.domain !== 'all' ? query.domain.toLowerCase() : null;
  const tagFilter = query.tagId && query.tagId !== 'all' ? query.tagId : null;
  const collectionFilter =
    query.collectionId && query.collectionId !== 'all' ? query.collectionId : null;

  const dateBounds =
    query.dateRange && query.dateRange.preset !== 'all'
      ? resolveDateBounds(query.dateRange, nowMs)
      : null;

  return items.filter((item) => {
    if (quick === 'pinned' && !item.isPinned) return false;
    if (quick === 'saved' && !item.isSaved) return false;
    if (
      quick === 'recently_visited' &&
      item.lastVisitedAt < nowMs - RECENTLY_VISITED_WINDOW_MS
    ) {
      return false;
    }
    if (
      quick === 'frequently_revisited' &&
      item.visitCount < FREQUENT_VISIT_MIN_COUNT
    ) {
      return false;
    }
    if (
      quick === 'recently_discovered' &&
      item.firstVisitedAt < nowMs - RECENTLY_DISCOVERED_WINDOW_MS
    ) {
      return false;
    }

    if (catFilter && item.categoryId !== catFilter) return false;
    if (topicFilter && !item.topicIds.includes(topicFilter)) return false;
    if (domainFilter && item.domain.toLowerCase() !== domainFilter) return false;
    if (tagFilter && !item.tags.some((t) => t.id === tagFilter)) return false;
    if (collectionFilter && !item.collectionIds.includes(collectionFilter)) return false;

    if (dateBounds) {
      const refTime = quick === 'saved' || quick === 'pinned' ? item.savedAt ?? item.lastVisitedAt : item.lastVisitedAt;
      if (refTime < dateBounds.start || refTime > dateBounds.end) return false;
    }

    return true;
  });
}

export function sortMemoryItems(
  items: MemoryItem[],
  sortBy: MemorySortKey = 'relevance',
  hasSearch = false
): MemoryItem[] {
  const effectiveSort: MemorySortKey =
    sortBy === 'relevance' && !hasSearch ? 'newest' : sortBy;

  return [...items].sort((a, b) => {
    if (effectiveSort === 'relevance') {
      const scoreDiff = (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0);
      if (Math.abs(scoreDiff) > 0.01) return scoreDiff;
      return b.lastVisitedAt - a.lastVisitedAt;
    }
    if (effectiveSort === 'oldest') {
      return a.lastVisitedAt - b.lastVisitedAt;
    }
    if (effectiveSort === 'frequency') {
      const visitDiff = b.visitCount - a.visitCount;
      if (visitDiff !== 0) return visitDiff;
      return b.lastVisitedAt - a.lastVisitedAt;
    }
    // newest
    return b.lastVisitedAt - a.lastVisitedAt;
  });
}
