import { db, INITIAL_CATEGORIES } from '../../db/schema';
import type {
  AssistantFollowUpContext,
  AssistantPrivacyPreferences,
  AssistantQueryPlan,
  Category,
  CategoryOverrideRecord,
  Domain,
  MemoryItem,
  PageTopicRecord,
  Topic,
  TopicOverrideRecord,
  Visit,
} from '../../types/lifetabs';
import { buildCategoryBreakdown } from '../analytics/category-analytics.service';
import { resolveDateBounds } from '../analytics/comparison.service';
import { localIntelligenceProvider } from '../intelligence/LocalRuleBasedProvider';
import { getTopicDefinitionById } from '../intelligence/topic-normalization.service';
import { buildMemoryItemFromSaved } from '../memory/memory.service';
import { getMemoryNotesMap } from '../memory/memory-notes.service';
import { buildRediscoveryFromItems } from '../memory/memory-rediscovery.service';
import { scoreRelatedCandidates } from '../memory/memory-related.service';
import { queryMemoriesFromDB } from '../memory/memory-search.service';
import { getTagsByMemoryMap } from '../memory/memory-tags.service';
import { isDomainExcluded } from '../privacy/urlProcessor';
import { rankAndFilterCandidates, type RankedCandidateItem } from './answer-ranking.service';
import type {
  AssistantRetrievalResult,
  AssistantRetrievalStats,
  AssistantSourceRecordsSnapshot,
} from './assistant.types';
import { buildVerifiedSourceReferences } from './source-linking.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BOUNDED_HISTORY_SCAN = 8000;

function aggregateVisitsIntoMemoryItems(options: {
  visits: Visit[];
  savedByUrl: Map<string, MemoryItem>;
  catMap: Map<string, { name: string; color: string }>;
  topicNameMap: Map<string, string>;
  domainFaviconMap: Map<string, string | undefined>;
  excludedDomains: string[];
  excludedIntelDomains: Set<string>;
}): MemoryItem[] {
  const {
    visits,
    savedByUrl,
    catMap,
    topicNameMap,
    domainFaviconMap,
    excludedDomains,
    excludedIntelDomains,
  } = options;

  const pageAgg = new Map<
    string,
    { latest: Visit; first: number; last: number; count: number; topics: Set<string> }
  >();

  for (const v of visits) {
    if (v.isExcluded) continue;
    if (isDomainExcluded(v.domain, excludedDomains)) continue;
    if (excludedIntelDomains.has(v.domain.toLowerCase())) continue;

    const cur = pageAgg.get(v.normalizedUrl);
    if (cur) {
      cur.count += 1;
      cur.first = Math.min(cur.first, v.visitTime);
      if (v.visitTime >= cur.last) {
        cur.last = v.visitTime;
        cur.latest = v;
      }
      for (const tid of v.topicIds ?? []) cur.topics.add(tid);
    } else {
      pageAgg.set(v.normalizedUrl, {
        latest: v,
        first: v.visitTime,
        last: v.visitTime,
        count: 1,
        topics: new Set(v.topicIds ?? []),
      });
    }
  }

  const items: MemoryItem[] = [];
  for (const [normUrl, agg] of pageAgg.entries()) {
    const saved = savedByUrl.get(normUrl);
    if (saved) {
      items.push({
        ...saved,
        visitCount: Math.max(saved.visitCount, agg.count),
        firstVisitedAt: Math.min(saved.firstVisitedAt, agg.first),
        lastVisitedAt: Math.max(saved.lastVisitedAt, agg.last),
      });
    } else {
      const v = agg.latest;
      const cat = catMap.get(v.categoryId) ?? { name: 'Other', color: '#94A3B8' };
      const tids = Array.from(agg.topics);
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
        firstVisitedAt: agg.first,
        lastVisitedAt: agg.last,
        visitCount: agg.count,
        isSaved: false,
        isPinned: false,
        note: null,
        tags: [],
        collectionIds: [],
      });
    }
  }

  return items;
}

function buildStatsSummary(options: {
  plan: AssistantQueryPlan;
  matchingVisits: Visit[];
  ranked: RankedCandidateItem[];
  categories: Category[];
  pageTopicsCurrent: PageTopicRecord[];
  pageTopicsPrevious: PageTopicRecord[];
  topicsCatalog: Topic[];
  domainsCatalog: Domain[];
  categoryOverrides: CategoryOverrideRecord[];
  topicOverrides: TopicOverrideRecord[];
  nowMs: number;
}): AssistantRetrievalStats {
  const {
    plan,
    matchingVisits,
    ranked,
    categories,
    pageTopicsCurrent,
    pageTopicsPrevious,
    topicsCatalog,
    domainsCatalog,
    categoryOverrides,
    topicOverrides,
    nowMs,
  } = options;

  const domainCounts = new Map<string, number>();
  const topicCounts = new Map<string, { id: string; name: string; visits: number }>();
  const topicNameLookup = new Map(topicsCatalog.map((t) => [t.id, t.name]));

  if (matchingVisits.length > 0 && !plan.filters.savedOnly) {
    for (const v of matchingVisits) {
      domainCounts.set(v.domain, (domainCounts.get(v.domain) ?? 0) + 1);
      for (const tid of v.topicIds ?? []) {
        const cur = topicCounts.get(tid);
        const label = topicNameLookup.get(tid) ?? getTopicDefinitionById(tid)?.name ?? tid;
        if (cur) cur.visits += 1;
        else topicCounts.set(tid, { id: tid, name: label, visits: 1 });
      }
    }
  } else {
    for (const r of ranked) {
      domainCounts.set(
        r.item.domain,
        (domainCounts.get(r.item.domain) ?? 0) + r.item.visitCount
      );
      r.item.topicIds.forEach((tid, idx) => {
        const label =
          r.item.topicNames[idx] ??
          topicNameLookup.get(tid) ??
          getTopicDefinitionById(tid)?.name ??
          tid;
        const cur = topicCounts.get(tid);
        if (cur) cur.visits += r.item.visitCount;
        else topicCounts.set(tid, { id: tid, name: label, visits: r.item.visitCount });
      });
    }
  }

  const activeCategories = categories.length > 0 ? categories : INITIAL_CATEGORIES;
  const catBreakdown = buildCategoryBreakdown(
    matchingVisits,
    [],
    activeCategories,
    false
  );

  const bounds = plan.dateRange
    ? {
        start: plan.dateRange.start,
        end: plan.dateRange.end,
        prevStart: plan.dateRange.start - Math.max(DAY_MS, plan.dateRange.end - plan.dateRange.start),
        prevEnd: plan.dateRange.start - 1,
        label: plan.dateRange.label,
        comparisonLabel: 'previous period',
        hasComparison: pageTopicsPrevious.length > 0,
        granularity: 'daily' as const,
      }
    : resolveDateBounds({ preset: '30d' }, nowMs);

  const intel = localIntelligenceProvider.analyzeInterests({
    currentPageTopics: pageTopicsCurrent,
    previousPageTopics: pageTopicsPrevious,
    currentVisits: matchingVisits,
    topicsCatalog,
    domainsCatalog,
    categoryOverrides,
    topicOverrides,
    bounds,
  });

  const topTopicsSorted =
    topicCounts.size > 0
      ? Array.from(topicCounts.values()).sort((a, b) => b.visits - a.visits).slice(0, 8)
      : intel.topTopics.slice(0, 8).map((t) => ({ id: t.id, name: t.name, visits: t.visitCount }));

  const topDomainsSorted = Array.from(domainCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([domain, visits]) => ({ domain, visits }));

  return {
    totalMatchingVisits:
      matchingVisits.length > 0
        ? matchingVisits.length
        : ranked.reduce((acc, r) => acc + r.item.visitCount, 0),
    totalMatchingPages: ranked.length,
    uniqueDomainsCount: domainCounts.size,
    savedMatchCount: ranked.filter((r) => r.item.isSaved).length,
    topTopics: topTopicsSorted,
    topDomains: topDomainsSorted,
    categoryBreakdown: catBreakdown.slice(0, 6).map((c) => ({
      categoryId: c.categoryId,
      name: c.name,
      color: c.color,
      visits: c.visits,
      percentage: c.percentage,
    })),
    emergingTopics: intel.emergingInterests.slice(0, 5).map((t) => ({
      id: t.id,
      name: t.name,
      visits: t.visitCount,
      trendPercent: t.trendPercent,
    })),
    decliningTopics: intel.decliningInterests.slice(0, 4).map((t) => ({
      id: t.id,
      name: t.name,
      visits: t.visitCount,
      trendPercent: t.trendPercent,
    })),
    connectedPairs: intel.relatedTopicPairs.slice(0, 5).map((p) => ({
      aName: p.sourceName,
      bName: p.targetName,
      coOccurrences: p.coOccurrenceCount,
    })),
    rediscoveryCount: ranked.length,
    dateLabel: plan.dateRange?.label ?? 'Recorded history',
  };
}

/**
 * Pure deterministic retrieval pipeline used by PreviewBrowserDataProvider and unit tests.
 */
export function retrieveAssistantContextFromRecords(options: {
  plan: AssistantQueryPlan;
  records: AssistantSourceRecordsSnapshot;
  privacyPreferences: AssistantPrivacyPreferences;
  followUpContext?: AssistantFollowUpContext | null;
}): AssistantRetrievalResult {
  const { plan, records, privacyPreferences, followUpContext } = options;
  const nowMs = records.nowMs ?? Date.now();
  const excludedDomains = records.extensionSettings.excludedDomains ?? [];
  const excludedIntelDomains = new Set(
    records.categoryOverrides
      .filter((o) => o.excludedFromIntelligence)
      .map((o) => o.domain.toLowerCase())
  );

  const activeCategories =
    records.categories.length > 0 ? records.categories : INITIAL_CATEGORIES;
  const catMap = new Map(activeCategories.map((c) => [c.id, { name: c.name, color: c.color }]));
  const topicNameMap = new Map(records.topicsCatalog.map((t) => [t.id, t.name]));
  const domainFaviconMap = new Map(
    records.domainsCatalog.map((d) => [d.domain, d.faviconUrl])
  );

  const notesByMem = new Map(records.memoryNotes.map((n) => [n.memoryId, n]));
  const tagsMapById = new Map(records.memoryTags.map((t) => [t.id, t]));
  const tagsByMem = new Map<string, typeof records.memoryTags>();
  for (const rel of records.memoryTagRelations) {
    const tag = tagsMapById.get(rel.tagId);
    if (!tag) continue;
    const list = tagsByMem.get(rel.memoryId) ?? [];
    list.push(tag);
    tagsByMem.set(rel.memoryId, list);
  }

  const savedByUrl = new Map<string, MemoryItem>();
  for (const saved of records.savedMemories) {
    if (saved.deletedAt) continue;
    if (isDomainExcluded(saved.domain, excludedDomains)) continue;
    if (excludedIntelDomains.has(saved.domain.toLowerCase())) continue;

    const item = buildMemoryItemFromSaved(saved, {
      note: notesByMem.get(saved.id) ?? null,
      tags: tagsByMem.get(saved.id) ?? [],
      categoryMap: catMap,
      topicNameMap,
    });
    if (!item.faviconUrl) item.faviconUrl = domainFaviconMap.get(saved.domain);
    savedByUrl.set(saved.normalizedUrl, item);
  }

  const eligibleVisits = records.visits.filter(
    (v) =>
      !v.isExcluded &&
      !isDomainExcluded(v.domain, excludedDomains) &&
      !excludedIntelDomains.has(v.domain.toLowerCase())
  );

  const hasAnyHistory = eligibleVisits.length > 0 || savedByUrl.size > 0;

  let candidateItems: MemoryItem[] = [];
  let priorSourcesUsed = false;

  const aggregatedAll = aggregateVisitsIntoMemoryItems({
    visits: eligibleVisits,
    savedByUrl,
    catMap,
    topicNameMap,
    domainFaviconMap,
    excludedDomains,
    excludedIntelDomains,
  });
  // Ensure saved memories without recent visits still participate
  const aggUrlSet = new Set(aggregatedAll.map((i) => i.normalizedUrl));
  for (const [normUrl, saved] of savedByUrl.entries()) {
    if (!aggUrlSet.has(normUrl)) aggregatedAll.push(saved);
  }

  if (plan.isFollowUp && followUpContext && followUpContext.referencedUrls.length > 0) {
    const urlSet = new Set(followUpContext.referencedUrls);
    const scoped = aggregatedAll.filter((item) => urlSet.has(item.normalizedUrl));
    if (scoped.length > 0) {
      candidateItems = scoped;
      priorSourcesUsed = true;
    }
  }

  if (candidateItems.length === 0) {
    if (plan.intent === 'PAGE_REDISCOVERY') {
      const importantTopics = new Set(
        records.topicsCatalog.filter((t) => t.important).map((t) => t.id)
      );
      const rediscovery = buildRediscoveryFromItems(aggregatedAll, importantTopics, nowMs);
      const minAgeCutoff =
        nowMs - (plan.filters.rediscoverMinAgeDays ?? 14) * DAY_MS;
      const staleCandidates = aggregatedAll
        .filter((i) => i.lastVisitedAt <= minAgeCutoff)
        .sort((a, b) => b.visitCount - a.visitCount || a.lastVisitedAt - b.lastVisitedAt);

      const merged = [
        ...rediscovery.forgottenGems.map((r) => r.item),
        ...staleCandidates,
        ...rediscovery.continueExploring.map((r) => r.item),
      ];
      const seen = new Set<string>();
      candidateItems = merged.filter((i) => {
        if (seen.has(i.normalizedUrl)) return false;
        seen.add(i.normalizedUrl);
        return true;
      });
    } else if (plan.intent === 'RELATED_CONTENT') {
      const seedMatches = rankAndFilterCandidates({
        items: aggregatedAll,
        plan: { ...plan, sortBy: 'relevance', limit: 3 },
        excludedDomains,
        excludedIntelligenceDomains: excludedIntelDomains,
      });
      if (seedMatches.length > 0) {
        const anchor = seedMatches[0].item;
        const related = scoreRelatedCandidates(anchor, aggregatedAll, plan.limit).map(
          (r) => r.item
        );
        const seen = new Set<string>();
        candidateItems = [...seedMatches.map((s) => s.item), ...related].filter((i) => {
          if (seen.has(i.normalizedUrl)) return false;
          seen.add(i.normalizedUrl);
          return true;
        });
      } else {
        candidateItems = aggregatedAll;
      }
    } else {
      candidateItems = aggregatedAll;
    }
  }

  const ranked = rankAndFilterCandidates({
    items: candidateItems,
    plan,
    excludedDomains,
    excludedIntelligenceDomains: excludedIntelDomains,
    includeNotesInMatching: true,
  });

  const rankedUrlSet = new Set(ranked.map((r) => r.item.normalizedUrl));
  const matchingVisits = eligibleVisits.filter((v) => {
    if (plan.dateRange && (v.visitTime < plan.dateRange.start || v.visitTime > plan.dateRange.end)) {
      return false;
    }
    if (
      plan.topicIds.length > 0 ||
      plan.categoryIds.length > 0 ||
      plan.domains.length > 0 ||
      plan.searchTerms.length > 0
    ) {
      if (rankedUrlSet.has(v.normalizedUrl)) return true;
      if (plan.topicIds.some((tid) => (v.topicIds ?? []).includes(tid))) return true;
      if (plan.categoryIds.includes(v.categoryId)) return true;
      if (plan.domains.some((d) => v.domain === d || v.domain.endsWith(`.${d}`))) return true;
      return false;
    }
    return true;
  });

  const windowStart = plan.dateRange?.start ?? nowMs - 30 * DAY_MS;
  const windowEnd = plan.dateRange?.end ?? nowMs;
  const span = Math.max(DAY_MS, windowEnd - windowStart);
  const prevStart = windowStart - span;
  const prevEnd = windowStart - 1;

  const pageTopicsCurrent = records.pageTopics.filter(
    (p) =>
      p.visitTime >= windowStart &&
      p.visitTime <= windowEnd &&
      !isDomainExcluded(p.domain, excludedDomains) &&
      !excludedIntelDomains.has(p.domain.toLowerCase())
  );
  const pageTopicsPrevious = records.pageTopics.filter(
    (p) =>
      p.visitTime >= prevStart &&
      p.visitTime <= prevEnd &&
      !isDomainExcluded(p.domain, excludedDomains) &&
      !excludedIntelDomains.has(p.domain.toLowerCase())
  );

  const stats = buildStatsSummary({
    plan,
    matchingVisits,
    ranked,
    categories: activeCategories,
    pageTopicsCurrent,
    pageTopicsPrevious,
    topicsCatalog: records.topicsCatalog,
    domainsCatalog: records.domainsCatalog,
    categoryOverrides: records.categoryOverrides,
    topicOverrides: records.topicOverrides,
    nowMs,
  });

  const sources = buildVerifiedSourceReferences(ranked, privacyPreferences, Math.min(8, plan.limit));
  const insufficientData =
    !hasAnyHistory ||
    (ranked.length === 0 &&
      matchingVisits.length === 0 &&
      stats.topTopics.length === 0);

  return {
    plan,
    sources,
    stats,
    hasAnyHistory,
    insufficientData,
    priorSourcesUsed,
  };
}

/**
 * IndexedDB retrieval engine using Dexie indexes, bounded windows, and existing My Memory search
 * so 50,000+ visits and 1,000+ saved memories execute without full-database scans.
 */
export async function retrieveAssistantContextFromDB(options: {
  plan: AssistantQueryPlan;
  excludedDomains: string[];
  privacyPreferences: AssistantPrivacyPreferences;
  followUpContext?: AssistantFollowUpContext | null;
  nowMs?: number;
}): Promise<AssistantRetrievalResult> {
  const { plan, excludedDomains, privacyPreferences, followUpContext } = options;
  const nowMs = options.nowMs ?? Date.now();

  const [
    totalVisitCount,
    totalSavedCount,
    categories,
    topicsCatalog,
    domainsCatalog,
    categoryOverrides,
    topicOverrides,
  ] = await Promise.all([
    db.visits.count(),
    db.savedMemories.count(),
    db.categories.toArray(),
    db.topics.toArray(),
    db.domains.toArray(),
    db.categoryOverrides.toArray(),
    db.topicOverrides.toArray(),
  ]);

  const hasAnyHistory = totalVisitCount > 0 || totalSavedCount > 0;
  const excludedIntelDomains = new Set(
    categoryOverrides
      .filter((o) => o.excludedFromIntelligence)
      .map((o) => o.domain.toLowerCase())
  );
  const activeCategories = categories.length > 0 ? categories : INITIAL_CATEGORIES;
  const catMap = new Map(activeCategories.map((c) => [c.id, { name: c.name, color: c.color }]));
  const topicNameMap = new Map(topicsCatalog.map((t) => [t.id, t.name]));
  const domainFaviconMap = new Map(domainsCatalog.map((d) => [d.domain, d.faviconUrl]));

  // Bounded time window for Dexie indexed range queries
  const windowStart = plan.dateRange?.start ?? nowMs - 90 * DAY_MS;
  const windowEnd = plan.dateRange?.end ?? nowMs;
  const span = Math.max(DAY_MS, windowEnd - windowStart);
  const prevStart = windowStart - span;
  const prevEnd = windowStart - 1;

  // Fast follow-up over prior referenced URLs if available
  let priorSourcesUsed = false;
  let candidateItems: MemoryItem[] = [];
  let scopedVisits: Visit[] = [];

  if (plan.isFollowUp && followUpContext && followUpContext.referencedUrls.length > 0) {
    const urls = followUpContext.referencedUrls.slice(0, 15);
    const [priorVisits, priorSaved, notesMap, tagsMap] = await Promise.all([
      db.visits.where('normalizedUrl').anyOf(urls).toArray(),
      db.savedMemories.where('normalizedUrl').anyOf(urls).toArray(),
      getMemoryNotesMap(),
      getTagsByMemoryMap(),
    ]);
    const savedMap = new Map<string, MemoryItem>();
    for (const s of priorSaved) {
      if (s.deletedAt) continue;
      savedMap.set(
        s.normalizedUrl,
        buildMemoryItemFromSaved(s, {
          note: notesMap.get(s.id) ?? null,
          tags: tagsMap.get(s.id) ?? [],
          categoryMap: catMap,
          topicNameMap,
        })
      );
    }
    const agg = aggregateVisitsIntoMemoryItems({
      visits: priorVisits,
      savedByUrl: savedMap,
      catMap,
      topicNameMap,
      domainFaviconMap,
      excludedDomains,
      excludedIntelDomains,
    });
    const aggUrls = new Set(agg.map((a) => a.normalizedUrl));
    for (const [u, s] of savedMap.entries()) {
      if (!aggUrls.has(u)) agg.push(s);
    }
    if (agg.length > 0) {
      candidateItems = agg;
      scopedVisits = priorVisits.filter(
        (v) =>
          !v.isExcluded &&
          !isDomainExcluded(v.domain, excludedDomains) &&
          !excludedIntelDomains.has(v.domain.toLowerCase())
      );
      priorSourcesUsed = true;
    }
  }

  if (!priorSourcesUsed) {
    if (plan.intent === 'MEMORY_SEARCH') {
      const memResult = await queryMemoriesFromDB({
        search: plan.searchTerms.join(' '),
        quickFilter: plan.filters.pinnedOnly ? 'pinned' : 'saved',
        categoryId: plan.categoryIds[0] ?? 'all',
        topicId: plan.topicIds[0] ?? 'all',
        domain: plan.domains[0] ?? 'all',
        sortBy: plan.sortBy === 'frequency' ? 'frequency' : plan.sortBy === 'oldest' ? 'oldest' : 'relevance',
        limit: 40,
      });
      candidateItems = memResult.items;
    } else {
      // Selective indexed query into visits
      if (plan.domains.length === 1) {
        scopedVisits = await db.visits
          .where('[domain+visitTime]')
          .between([plan.domains[0], windowStart], [plan.domains[0], windowEnd], true, true)
          .reverse()
          .limit(MAX_BOUNDED_HISTORY_SCAN)
          .toArray();
      } else if (plan.categoryIds.length === 1) {
        scopedVisits = await db.visits
          .where('[categoryId+visitTime]')
          .between([plan.categoryIds[0], windowStart], [plan.categoryIds[0], windowEnd], true, true)
          .reverse()
          .limit(MAX_BOUNDED_HISTORY_SCAN)
          .toArray();
      } else if (plan.topicIds.length > 0 && !plan.dateRange) {
        scopedVisits = await db.visits
          .where('topicIds')
          .anyOf(plan.topicIds)
          .limit(MAX_BOUNDED_HISTORY_SCAN)
          .toArray();
      } else if (plan.dateRange) {
        scopedVisits = await db.visits
          .where('visitTime')
          .between(windowStart, windowEnd, true, true)
          .reverse()
          .limit(MAX_BOUNDED_HISTORY_SCAN)
          .toArray();
      } else {
        scopedVisits = await db.visits
          .orderBy('visitTime')
          .reverse()
          .limit(MAX_BOUNDED_HISTORY_SCAN)
          .toArray();
      }

      scopedVisits = scopedVisits.filter(
        (v) =>
          !v.isExcluded &&
          !isDomainExcluded(v.domain, excludedDomains) &&
          !excludedIntelDomains.has(v.domain.toLowerCase())
      );

      // Load saved memories via My Memory service so tags & notes participate safely
      const [savedList, notesMap, tagsMap] = await Promise.all([
        db.savedMemories.toArray(),
        getMemoryNotesMap(),
        getTagsByMemoryMap(),
      ]);
      const savedByUrl = new Map<string, MemoryItem>();
      for (const s of savedList) {
        if (s.deletedAt) continue;
        if (isDomainExcluded(s.domain, excludedDomains)) continue;
        if (excludedIntelDomains.has(s.domain.toLowerCase())) continue;
        const item = buildMemoryItemFromSaved(s, {
          note: notesMap.get(s.id) ?? null,
          tags: tagsMap.get(s.id) ?? [],
          categoryMap: catMap,
          topicNameMap,
        });
        if (!item.faviconUrl) item.faviconUrl = domainFaviconMap.get(s.domain);
        savedByUrl.set(s.normalizedUrl, item);
      }

      const agg = aggregateVisitsIntoMemoryItems({
        visits: scopedVisits,
        savedByUrl,
        catMap,
        topicNameMap,
        domainFaviconMap,
        excludedDomains,
        excludedIntelDomains,
      });
      const aggUrls = new Set(agg.map((a) => a.normalizedUrl));
      for (const [u, s] of savedByUrl.entries()) {
        if (!aggUrls.has(u)) agg.push(s);
      }

      if (plan.intent === 'PAGE_REDISCOVERY') {
        const importantTopics = new Set(
          topicsCatalog.filter((t) => t.important).map((t) => t.id)
        );
        const rediscovery = buildRediscoveryFromItems(agg, importantTopics, nowMs);
        const minAgeCutoff =
          nowMs - (plan.filters.rediscoverMinAgeDays ?? 14) * DAY_MS;
        const stale = agg
          .filter((i) => i.lastVisitedAt <= minAgeCutoff)
          .sort((a, b) => b.visitCount - a.visitCount || a.lastVisitedAt - b.lastVisitedAt);
        const merged = [
          ...rediscovery.forgottenGems.map((r) => r.item),
          ...stale,
          ...rediscovery.continueExploring.map((r) => r.item),
        ];
        const seen = new Set<string>();
        candidateItems = merged.filter((i) => {
          if (seen.has(i.normalizedUrl)) return false;
          seen.add(i.normalizedUrl);
          return true;
        });
      } else if (plan.intent === 'RELATED_CONTENT') {
        const seedMatches = rankAndFilterCandidates({
          items: agg,
          plan: { ...plan, sortBy: 'relevance', limit: 3 },
          excludedDomains,
          excludedIntelligenceDomains: excludedIntelDomains,
        });
        if (seedMatches.length > 0) {
          const related = scoreRelatedCandidates(seedMatches[0].item, agg, plan.limit).map(
            (r) => r.item
          );
          const seen = new Set<string>();
          candidateItems = [...seedMatches.map((s) => s.item), ...related].filter((i) => {
            if (seen.has(i.normalizedUrl)) return false;
            seen.add(i.normalizedUrl);
            return true;
          });
        } else {
          candidateItems = agg;
        }
      } else {
        candidateItems = agg;
      }
    }
  }

  const ranked = rankAndFilterCandidates({
    items: candidateItems,
    plan,
    excludedDomains,
    excludedIntelligenceDomains: excludedIntelDomains,
    includeNotesInMatching: true,
  });

  const rankedUrls = new Set(ranked.map((r) => r.item.normalizedUrl));
  const matchingVisits = scopedVisits.filter((v) => {
    if (plan.dateRange && (v.visitTime < plan.dateRange.start || v.visitTime > plan.dateRange.end)) {
      return false;
    }
    if (
      plan.topicIds.length > 0 ||
      plan.categoryIds.length > 0 ||
      plan.domains.length > 0 ||
      plan.searchTerms.length > 0
    ) {
      if (rankedUrls.has(v.normalizedUrl)) return true;
      if (plan.topicIds.some((tid) => (v.topicIds ?? []).includes(tid))) return true;
      if (plan.categoryIds.includes(v.categoryId)) return true;
      if (plan.domains.some((d) => v.domain === d || v.domain.endsWith(`.${d}`))) return true;
      return false;
    }
    return true;
  });

  const [pageTopicsCurrent, pageTopicsPrevious] = await Promise.all([
    db.pageTopics.where('visitTime').between(windowStart, windowEnd, true, true).toArray(),
    db.pageTopics.where('visitTime').between(prevStart, prevEnd, true, true).toArray(),
  ]);

  const stats = buildStatsSummary({
    plan,
    matchingVisits,
    ranked,
    categories: activeCategories,
    pageTopicsCurrent: pageTopicsCurrent.filter(
      (p) =>
        !isDomainExcluded(p.domain, excludedDomains) &&
        !excludedIntelDomains.has(p.domain.toLowerCase())
    ),
    pageTopicsPrevious: pageTopicsPrevious.filter(
      (p) =>
        !isDomainExcluded(p.domain, excludedDomains) &&
        !excludedIntelDomains.has(p.domain.toLowerCase())
    ),
    topicsCatalog,
    domainsCatalog,
    categoryOverrides,
    topicOverrides,
    nowMs,
  });

  const sources = buildVerifiedSourceReferences(
    ranked,
    privacyPreferences,
    Math.min(8, plan.limit)
  );
  const insufficientData =
    !hasAnyHistory ||
    (ranked.length === 0 &&
      matchingVisits.length === 0 &&
      stats.topTopics.length === 0);

  return {
    plan,
    sources,
    stats,
    hasAnyHistory,
    insufficientData,
    priorSourcesUsed,
  };
}
