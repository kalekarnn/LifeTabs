import type {
  AssistantQueryPlan,
  AssistantSortOrder,
  MemoryItem,
} from '../../types/lifetabs';
import {
  normalizeSearchTokens,
  scoreMemoryCandidate,
} from '../memory/memory-ranking.service';
import { isDomainExcluded } from '../privacy/urlProcessor';

export interface RankedCandidateItem {
  item: MemoryItem;
  score: number;
  matchedFields: NonNullable<MemoryItem['matchedFields']>;
}

/**
 * Ranks and deduplicates candidate pages/memories using Phase 5 multi-field scoring
 * enhanced with structured topic/category/domain exact matches from the AssistantQueryPlan.
 */
export function rankAndFilterCandidates(options: {
  items: MemoryItem[];
  plan: AssistantQueryPlan;
  excludedDomains: string[];
  excludedIntelligenceDomains?: Set<string>;
  includeNotesInMatching?: boolean;
}): RankedCandidateItem[] {
  const {
    items,
    plan,
    excludedDomains,
    excludedIntelligenceDomains,
    includeNotesInMatching = true,
  } = options;

  const dedupedByUrl = new Map<string, MemoryItem>();
  for (const item of items) {
    if (!item.normalizedUrl || !item.domain) continue;
    if (isDomainExcluded(item.domain, excludedDomains)) continue;
    if (excludedIntelligenceDomains?.has(item.domain.toLowerCase())) continue;
    if (plan.filters.savedOnly && !item.isSaved) continue;
    if (plan.filters.pinnedOnly && !item.isPinned) continue;

    if (plan.dateRange) {
      if (item.lastVisitedAt < plan.dateRange.start || item.lastVisitedAt > plan.dateRange.end) {
        // Saved memories without visits inside the window still match in MEMORY_SEARCH unless dateRange is explicit
        if (!(plan.intent === 'MEMORY_SEARCH' && !plan.dateRange.isExplicit && item.isSaved)) {
          continue;
        }
      }
    }

    const existing = dedupedByUrl.get(item.normalizedUrl);
    if (!existing || item.lastVisitedAt > existing.lastVisitedAt) {
      dedupedByUrl.set(item.normalizedUrl, item);
    }
  }

  const queryTermString = plan.searchTerms.join(' ');
  const tokens = normalizeSearchTokens(queryTermString);
  const topicIdSet = new Set(plan.topicIds);
  const categoryIdSet = new Set(plan.categoryIds);
  const domainSet = new Set(plan.domains.map((d) => d.toLowerCase()));

  const hasSpecificCriteria =
    topicIdSet.size > 0 ||
    categoryIdSet.size > 0 ||
    domainSet.size > 0 ||
    tokens.length > 0;

  const scored: RankedCandidateItem[] = [];

  for (const item of dedupedByUrl.values()) {
    const candidateForScoring: MemoryItem = includeNotesInMatching
      ? item
      : { ...item, note: null };

    let score = 0;
    const matchedFields = new Set<NonNullable<MemoryItem['matchedFields']>[number]>();

    // Exact structured topic match
    const topicOverlap = item.topicIds.filter((tid) => topicIdSet.has(tid)).length;
    if (topicOverlap > 0) {
      score += topicOverlap * 95;
      matchedFields.add('topic');
    }

    // Exact structured category match
    if (categoryIdSet.has(item.categoryId)) {
      score += 45;
      matchedFields.add('category');
    }

    // Exact or subdomain match
    const itemDom = item.domain.toLowerCase();
    const domMatch = Array.from(domainSet).some(
      (d) => itemDom === d || itemDom.endsWith(`.${d}`)
    );
    if (domMatch) {
      score += 110;
      matchedFields.add('domain');
    }

    // Text relevance via Phase 5 memory-ranking engine
    if (tokens.length > 0) {
      const textRes = scoreMemoryCandidate(candidateForScoring, queryTermString, tokens);
      if (textRes.score > 0) {
        score += textRes.score;
        for (const mf of textRes.matchedFields) matchedFields.add(mf);
      }
    }

    // For broad summary / analysis / rediscovery / domain queries without keyword filters
    if (!hasSpecificCriteria) {
      score += Math.min(40, Math.log2(Math.max(1, item.visitCount)) * 10);
      if (item.isPinned) score += 12;
      else if (item.isSaved) score += 6;
    } else if (score === 0) {
      continue;
    } else {
      // Subtle frequency & saved tie-breaker
      score += Math.min(18, Math.log2(Math.max(1, item.visitCount)) * 4);
      if (item.isPinned) score += 8;
      else if (item.isSaved) score += 4;
    }

    scored.push({
      item,
      score: Math.round(score * 100) / 100,
      matchedFields: Array.from(matchedFields),
    });
  }

  return sortRankedCandidates(scored, plan.sortBy).slice(0, plan.limit);
}

export function sortRankedCandidates(
  candidates: RankedCandidateItem[],
  sortBy: AssistantSortOrder
): RankedCandidateItem[] {
  return [...candidates].sort((a, b) => {
    if (sortBy === 'frequency') {
      return (
        b.item.visitCount - a.item.visitCount ||
        b.score - a.score ||
        b.item.lastVisitedAt - a.item.lastVisitedAt
      );
    }
    if (sortBy === 'recency') {
      return b.item.lastVisitedAt - a.item.lastVisitedAt || b.score - a.score;
    }
    if (sortBy === 'oldest') {
      return a.item.lastVisitedAt - b.item.lastVisitedAt || b.item.visitCount - a.item.visitCount;
    }
    return (
      b.score - a.score ||
      b.item.visitCount - a.item.visitCount ||
      b.item.lastVisitedAt - a.item.lastVisitedAt
    );
  });
}
