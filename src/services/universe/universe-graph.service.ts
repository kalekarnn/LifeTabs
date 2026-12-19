import { db, INITIAL_CATEGORIES } from '../../db/schema';
import { toLocalDateKey } from '../../utils/url';
import { resolveDateBounds } from '../analytics/comparison.service';
import { getTopicDefinitionById } from '../intelligence/topic-normalization.service';
import {
  applyGraphFiltersAndCap,
  normalizeUniverseFilter,
} from './universe-filter.service';
import {
  computeNodeRadius,
  computeNodeRelevanceScore,
  computeUniverseMetrics,
  enrichNodesWithDegreesAndClusters,
} from './universe-ranking.service';
import type {
  Category,
  Domain,
  MemoryNote,
  MemoryTag,
  SavedMemory,
  Topic,
  UniverseBuildSourceRecords,
  UniverseConnectedSummary,
  UniverseEdge,
  UniverseEdgeType,
  UniverseGraphData,
  UniverseGraphFilter,
  UniverseNode,
  UniverseNodeDetail,
  UniverseTimelinePoint,
  Visit,
} from './universe.types';

interface DomainAgg {
  domain: string;
  displayName: string;
  categoryId: string;
  visitCount: number;
  pageUrls: Set<string>;
  topicIds: Set<string>;
  firstSeenAt: number;
  lastSeenAt: number;
  hasSavedMemory: boolean;
}

interface PageAgg {
  normalizedUrl: string;
  url: string;
  title: string;
  domain: string;
  categoryId: string;
  topicIds: Set<string>;
  visitCount: number;
  activeDays: Set<string>;
  firstSeenAt: number;
  lastSeenAt: number;
  savedMemory?: SavedMemory;
}

interface TopicAgg {
  id: string;
  name: string;
  categoryId: string;
  parentTopicId?: string;
  visitCount: number;
  pageUrls: Set<string>;
  domains: Set<string>;
  firstSeenAt: number;
  lastSeenAt: number;
  important: boolean;
  isCustom: boolean;
  hasSavedMemory: boolean;
}

interface CategoryAgg {
  id: string;
  name: string;
  color: string;
  visitCount: number;
  domains: Set<string>;
  pageUrls: Set<string>;
  topicIds: Set<string>;
  firstSeenAt: number;
  lastSeenAt: number;
  hasSavedMemory: boolean;
}

function makeEdgeKey(type: UniverseEdgeType, a: string, b: string): string {
  if (type === 'topic_relates_to_topic') {
    const [first, second] = a < b ? [a, b] : [b, a];
    return `${type}::${first}::${second}`;
  }
  return `${type}::${a}::${b}`;
}

function addOrMergeEdge(
  edgeMap: Map<string, UniverseEdge>,
  params: {
    source: string;
    target: string;
    type: UniverseEdgeType;
    rawCount: number;
    weight: number;
    evidence: string;
  }
): void {
  if (params.source === params.target) return;
  const key = makeEdgeKey(params.type, params.source, params.target);
  const existing = edgeMap.get(key);
  if (existing) {
    existing.rawCount = Math.max(existing.rawCount, params.rawCount);
    existing.weight = Math.max(existing.weight, Number(Math.min(1, params.weight).toFixed(3)));
    if (params.evidence.length > existing.evidence.length) {
      existing.evidence = params.evidence;
    }
    return;
  }

  edgeMap.set(key, {
    id: key,
    source: params.source,
    target: params.target,
    type: params.type,
    weight: Number(Math.max(0.1, Math.min(1, params.weight)).toFixed(3)),
    rawCount: params.rawCount,
    evidence: params.evidence,
  });
}

function buildSavedContextLookups(records: {
  savedMemories: SavedMemory[];
  memoryNotes: MemoryNote[];
  memoryTags: MemoryTag[];
  memoryTagRelations: UniverseBuildSourceRecords['memoryTagRelations'];
  excludedSet: Set<string>;
}) {
  const noteByMemId = new Map<string, MemoryNote>();
  for (const note of records.memoryNotes) {
    if (note.content?.trim()) noteByMemId.set(note.memoryId, note);
  }

  const tagById = new Map(records.memoryTags.map((t) => [t.id, t]));
  const tagsByMemId = new Map<string, string[]>();
  for (const rel of records.memoryTagRelations) {
    const tag = tagById.get(rel.tagId);
    if (!tag) continue;
    const list = tagsByMemId.get(rel.memoryId) ?? [];
    if (!list.includes(tag.name)) list.push(tag.name);
    tagsByMemId.set(rel.memoryId, list);
  }

  const savedByUrl = new Map<string, SavedMemory>();
  for (const mem of records.savedMemories) {
    if (mem.deletedAt) continue;
    if (records.excludedSet.has(mem.domain.toLowerCase())) continue;
    savedByUrl.set(mem.normalizedUrl, mem);
  }

  return { noteByMemId, tagsByMemId, savedByUrl };
}

/**
 * Pure graph builder shared by both Chrome IndexedDB streaming and PreviewBrowserDataProvider.
 * Produces deduplicated nodes & edges across categories, topics, subtopics, domains, representative pages, and saved memories.
 */
export function buildUniverseGraphFromRecords(
  records: UniverseBuildSourceRecords,
  rawFilter?: Partial<UniverseGraphFilter>,
  now = Date.now()
): UniverseGraphData {
  const filter = normalizeUniverseFilter(rawFilter);
  const categoriesList =
    records.categories.length > 0 ? records.categories : INITIAL_CATEGORIES;
  const categoryMap = new Map<string, Category>(categoriesList.map((c) => [c.id, c]));
  const fallbackCategory =
    categoryMap.get('other') ?? categoriesList[categoriesList.length - 1];

  const excludedSet = new Set(records.excludedDomains.map((d) => d.toLowerCase()));
  const domainOverrideMap = new Map(
    records.categoryOverrides.map((o) => [o.domain.toLowerCase(), o])
  );
  for (const ov of records.categoryOverrides) {
    if (ov.excludedFromIntelligence) {
      excludedSet.add(ov.domain.toLowerCase());
    }
  }

  const earliestFromVisits =
    records.earliestVisitTime ??
    records.visits.reduce((min, v) => Math.min(min, v.visitTime), Infinity);
  const bounds = resolveDateBounds(
    filter.dateRange,
    now,
    Number.isFinite(earliestFromVisits) ? earliestFromVisits : undefined
  );

  const domainRecordMap = new Map<string, Domain>(
    records.domains.map((d) => [d.domain.toLowerCase(), d])
  );
  const topicCatalogMap = new Map<string, Topic>(
    records.topics.map((t) => [t.id, t])
  );

  const globalRenamedTopic = new Map<string, { name: string; categoryId?: string }>();
  const importantTopicSet = new Set<string>(
    records.topics.filter((t) => t.important).map((t) => t.id)
  );
  for (const ov of records.topicOverrides) {
    if (ov.action === 'important') importantTopicSet.add(ov.topicId);
    if (ov.action === 'rename' && ov.domain === '*' && ov.topicName) {
      globalRenamedTopic.set(ov.topicId, {
        name: ov.topicName,
        categoryId: ov.categoryId,
      });
    }
  }

  const { noteByMemId, tagsByMemId, savedByUrl } = buildSavedContextLookups({
    savedMemories: records.savedMemories,
    memoryNotes: records.memoryNotes,
    memoryTags: records.memoryTags,
    memoryTagRelations: records.memoryTagRelations,
    excludedSet,
  });

  const catAggMap = new Map<string, CategoryAgg>();
  const domainAggMap = new Map<string, DomainAgg>();
  const pageAggMap = new Map<string, PageAgg>();
  const topicAggMap = new Map<string, TopicAgg>();
  const coOccurrenceCounts = new Map<string, number>();

  const ensureCategoryAgg = (rawCatId: string, visitTime: number): CategoryAgg => {
    const cat = categoryMap.get(rawCatId) ?? fallbackCategory;
    let agg = catAggMap.get(cat.id);
    if (!agg) {
      agg = {
        id: cat.id,
        name: cat.name,
        color: cat.color,
        visitCount: 0,
        domains: new Set(),
        pageUrls: new Set(),
        topicIds: new Set(),
        firstSeenAt: visitTime,
        lastSeenAt: visitTime,
        hasSavedMemory: false,
      };
      catAggMap.set(cat.id, agg);
    }
    agg.firstSeenAt = Math.min(agg.firstSeenAt, visitTime);
    agg.lastSeenAt = Math.max(agg.lastSeenAt, visitTime);
    return agg;
  };

  const ensureTopicAgg = (
    tid: string,
    fallbackCategoryId: string,
    visitTime: number
  ): TopicAgg => {
    let agg = topicAggMap.get(tid);
    if (!agg) {
      const catRec = topicCatalogMap.get(tid);
      const def = getTopicDefinitionById(tid);
      const rename = globalRenamedTopic.get(tid);
      agg = {
        id: tid,
        name: rename?.name ?? catRec?.name ?? def?.name ?? tid,
        categoryId:
          rename?.categoryId ??
          catRec?.categoryId ??
          def?.categoryId ??
          fallbackCategoryId,
        parentTopicId: catRec?.parentTopicId ?? def?.parentTopicId,
        visitCount: 0,
        pageUrls: new Set(),
        domains: new Set(),
        firstSeenAt: visitTime,
        lastSeenAt: visitTime,
        important: Boolean(catRec?.important || importantTopicSet.has(tid)),
        isCustom: Boolean(catRec?.isCustom),
        hasSavedMemory: false,
      };
      topicAggMap.set(tid, agg);
    }
    agg.firstSeenAt = Math.min(agg.firstSeenAt, visitTime);
    agg.lastSeenAt = Math.max(agg.lastSeenAt, visitTime);
    return agg;
  };

  // 1. Stream/aggregate visits inside bounds
  for (const visit of records.visits) {
    if (visit.isExcluded) continue;
    const domainLower = visit.domain.toLowerCase();
    if (excludedSet.has(domainLower)) continue;
    if (visit.visitTime < bounds.start || visit.visitTime > bounds.end) continue;

    const override = domainOverrideMap.get(domainLower);
    const effectiveCategoryId =
      override && !override.excludedFromIntelligence
        ? override.categoryId
        : visit.categoryId || 'other';
    const topicIds = Array.from(new Set(visit.topicIds ?? []));

    const catAgg = ensureCategoryAgg(effectiveCategoryId, visit.visitTime);
    catAgg.visitCount += 1;
    catAgg.domains.add(domainLower);
    catAgg.pageUrls.add(visit.normalizedUrl);

    let domAgg = domainAggMap.get(domainLower);
    if (!domAgg) {
      const rec = domainRecordMap.get(domainLower);
      domAgg = {
        domain: domainLower,
        displayName: rec?.displayName ?? domainLower,
        categoryId: catAgg.id,
        visitCount: 0,
        pageUrls: new Set(),
        topicIds: new Set(),
        firstSeenAt: visit.visitTime,
        lastSeenAt: visit.visitTime,
        hasSavedMemory: false,
      };
      domainAggMap.set(domainLower, domAgg);
    }
    domAgg.visitCount += 1;
    domAgg.pageUrls.add(visit.normalizedUrl);
    domAgg.firstSeenAt = Math.min(domAgg.firstSeenAt, visit.visitTime);
    domAgg.lastSeenAt = Math.max(domAgg.lastSeenAt, visit.visitTime);

    let pageAgg = pageAggMap.get(visit.normalizedUrl);
    if (!pageAgg) {
      pageAgg = {
        normalizedUrl: visit.normalizedUrl,
        url: visit.url,
        title: visit.title || domainLower,
        domain: domainLower,
        categoryId: catAgg.id,
        topicIds: new Set(),
        visitCount: 0,
        activeDays: new Set(),
        firstSeenAt: visit.visitTime,
        lastSeenAt: visit.visitTime,
        savedMemory: savedByUrl.get(visit.normalizedUrl),
      };
      pageAggMap.set(visit.normalizedUrl, pageAgg);
    }
    pageAgg.visitCount += 1;
    pageAgg.activeDays.add(toLocalDateKey(visit.visitTime));
    if (visit.visitTime >= pageAgg.lastSeenAt && visit.title) {
      pageAgg.title = visit.title;
      pageAgg.url = visit.url;
    }
    pageAgg.firstSeenAt = Math.min(pageAgg.firstSeenAt, visit.visitTime);
    pageAgg.lastSeenAt = Math.max(pageAgg.lastSeenAt, visit.visitTime);

    for (const tid of topicIds) {
      catAgg.topicIds.add(tid);
      domAgg.topicIds.add(tid);
      pageAgg.topicIds.add(tid);
      const tAgg = ensureTopicAgg(tid, catAgg.id, visit.visitTime);
      tAgg.visitCount += 1;
      tAgg.pageUrls.add(visit.normalizedUrl);
      tAgg.domains.add(domainLower);
    }

    // Topic co-occurrence within a visit
    if (topicIds.length >= 2) {
      const sortedTids = [...topicIds].sort();
      for (let i = 0; i < sortedTids.length; i += 1) {
        for (let j = i + 1; j < sortedTids.length; j += 1) {
          const pairKey = `${sortedTids[i]}::${sortedTids[j]}`;
          coOccurrenceCounts.set(pairKey, (coOccurrenceCounts.get(pairKey) ?? 0) + 1);
        }
      }
    }
  }

  // 2. Ensure saved memories (within bounds or always when saved_and_pinned / 'all') are represented
  for (const mem of savedByUrl.values()) {
    const inRange =
      filter.dateRange.preset === 'all' ||
      (mem.lastVisitedAt >= bounds.start && mem.lastVisitedAt <= bounds.end) ||
      (mem.savedAt >= bounds.start && mem.savedAt <= bounds.end);
    if (!inRange) continue;

    const domainLower = mem.domain.toLowerCase();
    const override = domainOverrideMap.get(domainLower);
    const catId =
      override && !override.excludedFromIntelligence
        ? override.categoryId
        : mem.categoryId || 'other';
    const refTime = Math.max(mem.lastVisitedAt, mem.savedAt);

    const catAgg = ensureCategoryAgg(catId, refTime);
    catAgg.hasSavedMemory = true;
    catAgg.domains.add(domainLower);
    catAgg.pageUrls.add(mem.normalizedUrl);
    if (catAgg.visitCount === 0) catAgg.visitCount = Math.max(1, mem.visitCount);

    let domAgg = domainAggMap.get(domainLower);
    if (!domAgg) {
      domAgg = {
        domain: domainLower,
        displayName: domainRecordMap.get(domainLower)?.displayName ?? domainLower,
        categoryId: catAgg.id,
        visitCount: Math.max(1, mem.visitCount),
        pageUrls: new Set([mem.normalizedUrl]),
        topicIds: new Set(mem.topicIds),
        firstSeenAt: mem.firstVisitedAt,
        lastSeenAt: refTime,
        hasSavedMemory: true,
      };
      domainAggMap.set(domainLower, domAgg);
    } else {
      domAgg.hasSavedMemory = true;
      domAgg.pageUrls.add(mem.normalizedUrl);
    }

    let pageAgg = pageAggMap.get(mem.normalizedUrl);
    if (!pageAgg) {
      pageAgg = {
        normalizedUrl: mem.normalizedUrl,
        url: mem.url,
        title: mem.titleSnapshot,
        domain: domainLower,
        categoryId: catAgg.id,
        topicIds: new Set(mem.topicIds),
        visitCount: Math.max(1, mem.visitCount),
        activeDays: new Set([toLocalDateKey(refTime)]),
        firstSeenAt: mem.firstVisitedAt,
        lastSeenAt: refTime,
        savedMemory: mem,
      };
      pageAggMap.set(mem.normalizedUrl, pageAgg);
    } else {
      pageAgg.savedMemory = mem;
      for (const tid of mem.topicIds) pageAgg.topicIds.add(tid);
    }

    for (const tid of mem.topicIds) {
      catAgg.topicIds.add(tid);
      domAgg.topicIds.add(tid);
      const tAgg = ensureTopicAgg(tid, catAgg.id, refTime);
      tAgg.hasSavedMemory = true;
      tAgg.pageUrls.add(mem.normalizedUrl);
      tAgg.domains.add(domainLower);
      if (tAgg.visitCount === 0) tAgg.visitCount = 1;
    }
  }

  // 3. Pre-cap representative pages & domains before node/edge synthesis for 50k-visit performance
  const pageCap = Math.min(450, Math.max(120, filter.thresholds.maxNodes * 2));
  const representativePages = Array.from(pageAggMap.values())
    .sort((a, b) => {
      const aScore =
        (a.savedMemory?.isPinned ? 2000 : a.savedMemory ? 1200 : 0) +
        a.visitCount * 20 +
        a.topicIds.size * 10;
      const bScore =
        (b.savedMemory?.isPinned ? 2000 : b.savedMemory ? 1200 : 0) +
        b.visitCount * 20 +
        b.topicIds.size * 10;
      return bScore - aScore || b.lastSeenAt - a.lastSeenAt;
    })
    .slice(0, pageCap);

  const domainCap = Math.min(260, Math.max(80, filter.thresholds.maxNodes));
  const representativeDomains = Array.from(domainAggMap.values())
    .sort((a, b) => {
      const aScore = (a.hasSavedMemory ? 500 : 0) + a.visitCount * 10 + a.pageUrls.size * 4;
      const bScore = (b.hasSavedMemory ? 500 : 0) + b.visitCount * 10 + b.pageUrls.size * 4;
      return bScore - aScore || b.lastSeenAt - a.lastSeenAt;
    })
    .slice(0, domainCap);

  // 4. Build candidate nodes (deduplicated via Map)
  const nodeMap = new Map<string, UniverseNode>();
  const topicNodeIdByTopicId = new Map<string, string>();

  for (const cat of catAggMap.values()) {
    const id = `cat:${cat.id}`;
    const score = computeNodeRelevanceScore({
      type: 'category',
      visitCount: cat.visitCount,
      lastSeenAt: cat.lastSeenAt,
      pageCount: cat.pageUrls.size,
      topicCount: cat.topicIds.size,
      isSaved: cat.hasSavedMemory,
      isPinned: false,
      now,
    });
    nodeMap.set(id, {
      id,
      entityId: cat.id,
      type: 'category',
      label: cat.name,
      subtitle: `${cat.domains.size} domains · ${cat.topicIds.size} topics`,
      categoryId: cat.id,
      categoryName: cat.name,
      categoryColor: cat.color,
      visitCount: cat.visitCount,
      revisitCount: Math.max(0, cat.visitCount - cat.pageUrls.size),
      pageCount: cat.pageUrls.size,
      topicCount: cat.topicIds.size,
      relevanceScore: score,
      radius: computeNodeRadius('category', score, cat.visitCount, false),
      degree: 0,
      weightedDegree: 0,
      clusterId: `cluster:${cat.id}`,
      clusterLabel: cat.name,
      firstSeenAt: cat.firstSeenAt,
      lastSeenAt: cat.lastSeenAt,
      isSaved: cat.hasSavedMemory,
      isPinned: false,
    });
  }

  for (const topic of topicAggMap.values()) {
    const isSubtopic = Boolean(topic.parentTopicId);
    const nodeType = isSubtopic ? 'subtopic' : 'topic';
    const id = `${nodeType}:${topic.id}`;
    topicNodeIdByTopicId.set(topic.id, id);

    const cat = categoryMap.get(topic.categoryId) ?? fallbackCategory;
    const score = computeNodeRelevanceScore({
      type: nodeType,
      visitCount: topic.visitCount,
      lastSeenAt: topic.lastSeenAt,
      pageCount: topic.pageUrls.size,
      topicCount: 1,
      isSaved: topic.hasSavedMemory,
      isPinned: false,
      isImportant: topic.important,
      now,
    });

    nodeMap.set(id, {
      id,
      entityId: topic.id,
      type: nodeType,
      label: topic.name,
      subtitle: isSubtopic ? `Subtopic · ${cat.name}` : cat.name,
      categoryId: cat.id,
      categoryName: cat.name,
      categoryColor: cat.color,
      parentTopicId: topic.parentTopicId,
      visitCount: topic.visitCount,
      revisitCount: Math.max(0, topic.visitCount - topic.pageUrls.size),
      pageCount: topic.pageUrls.size,
      topicCount: 1,
      relevanceScore: score,
      radius: computeNodeRadius(nodeType, score, topic.visitCount, false),
      degree: 0,
      weightedDegree: 0,
      clusterId: `cluster:${cat.id}`,
      clusterLabel: cat.name,
      firstSeenAt: topic.firstSeenAt,
      lastSeenAt: topic.lastSeenAt,
      isSaved: topic.hasSavedMemory,
      isPinned: false,
      isImportant: topic.important,
      isCustom: topic.isCustom,
    });
  }

  for (const dom of representativeDomains) {
    const id = `domain:${dom.domain}`;
    const cat = categoryMap.get(dom.categoryId) ?? fallbackCategory;
    const score = computeNodeRelevanceScore({
      type: 'domain',
      visitCount: dom.visitCount,
      lastSeenAt: dom.lastSeenAt,
      pageCount: dom.pageUrls.size,
      topicCount: dom.topicIds.size,
      isSaved: dom.hasSavedMemory,
      isPinned: false,
      now,
    });

    nodeMap.set(id, {
      id,
      entityId: dom.domain,
      type: 'domain',
      label: dom.displayName || dom.domain,
      subtitle: dom.domain,
      categoryId: cat.id,
      categoryName: cat.name,
      categoryColor: cat.color,
      domain: dom.domain,
      visitCount: dom.visitCount,
      revisitCount: Math.max(0, dom.visitCount - dom.pageUrls.size),
      pageCount: dom.pageUrls.size,
      topicCount: dom.topicIds.size,
      relevanceScore: score,
      radius: computeNodeRadius('domain', score, dom.visitCount, false),
      degree: 0,
      weightedDegree: 0,
      clusterId: `cluster:${cat.id}`,
      clusterLabel: cat.name,
      firstSeenAt: dom.firstSeenAt,
      lastSeenAt: dom.lastSeenAt,
      isSaved: dom.hasSavedMemory,
      isPinned: false,
    });
  }

  for (const page of representativePages) {
    const cat = categoryMap.get(page.categoryId) ?? fallbackCategory;
    const saved = page.savedMemory;
    const pageId = `page:${page.normalizedUrl}`;
    const isSaved = Boolean(saved);
    const isPinned = Boolean(saved?.isPinned);
    const tags = saved ? tagsByMemId.get(saved.id) ?? [] : [];
    const hasNote = saved ? noteByMemId.has(saved.id) : false;

    const pageScore = computeNodeRelevanceScore({
      type: 'page',
      visitCount: page.visitCount,
      lastSeenAt: page.lastSeenAt,
      pageCount: 1,
      topicCount: page.topicIds.size,
      isSaved,
      isPinned,
      now,
    });

    nodeMap.set(pageId, {
      id: pageId,
      entityId: page.normalizedUrl,
      type: 'page',
      label: page.title,
      subtitle: page.domain,
      categoryId: cat.id,
      categoryName: cat.name,
      categoryColor: cat.color,
      domain: page.domain,
      url: page.url,
      normalizedUrl: page.normalizedUrl,
      visitCount: page.visitCount,
      revisitCount: Math.max(0, page.visitCount - 1),
      pageCount: 1,
      topicCount: page.topicIds.size,
      relevanceScore: pageScore,
      radius: computeNodeRadius('page', pageScore, page.visitCount, isPinned),
      degree: 0,
      weightedDegree: 0,
      clusterId: `cluster:${cat.id}`,
      clusterLabel: cat.name,
      firstSeenAt: page.firstSeenAt,
      lastSeenAt: page.lastSeenAt,
      isSaved,
      isPinned,
      memoryId: saved?.id,
      tags,
      hasNote,
    });

    if (saved) {
      const memNodeId = `memory:${page.normalizedUrl}`;
      const memScore = computeNodeRelevanceScore({
        type: 'memory',
        visitCount: page.visitCount,
        lastSeenAt: Math.max(page.lastSeenAt, saved.updatedAt),
        pageCount: 1,
        topicCount: page.topicIds.size,
        isSaved: true,
        isPinned: saved.isPinned,
        now,
      });

      nodeMap.set(memNodeId, {
        id: memNodeId,
        entityId: saved.id,
        type: 'memory',
        label: saved.titleSnapshot || page.title,
        subtitle: saved.isPinned ? `Pinned memory · ${page.domain}` : `Saved memory · ${page.domain}`,
        categoryId: cat.id,
        categoryName: cat.name,
        categoryColor: cat.color,
        domain: page.domain,
        url: saved.url || page.url,
        normalizedUrl: page.normalizedUrl,
        visitCount: Math.max(page.visitCount, saved.visitCount),
        revisitCount: Math.max(0, Math.max(page.visitCount, saved.visitCount) - 1),
        pageCount: 1,
        topicCount: page.topicIds.size,
        relevanceScore: memScore,
        radius: computeNodeRadius('memory', memScore, page.visitCount, saved.isPinned),
        degree: 0,
        weightedDegree: 0,
        clusterId: `cluster:${cat.id}`,
        clusterLabel: cat.name,
        firstSeenAt: Math.min(page.firstSeenAt, saved.savedAt),
        lastSeenAt: Math.max(page.lastSeenAt, saved.updatedAt),
        isSaved: true,
        isPinned: saved.isPinned,
        memoryId: saved.id,
        tags,
        hasNote,
      });
    }
  }

  // 5. Build candidate edges with explicit evidence
  const edgeMap = new Map<string, UniverseEdge>();
  const includedPageTypes = new Set(filter.includedNodeTypes);
  const hasPageNodes = includedPageTypes.has('page');

  // Category <-> Topic / Subtopic & Topic <-> Subtopic hierarchy
  for (const topic of topicAggMap.values()) {
    const topicNodeId = topicNodeIdByTopicId.get(topic.id);
    if (!topicNodeId) continue;

    const parentNodeId = topic.parentTopicId
      ? topicNodeIdByTopicId.get(topic.parentTopicId)
      : undefined;

    if (parentNodeId) {
      addOrMergeEdge(edgeMap, {
        source: parentNodeId,
        target: topicNodeId,
        type: 'topic_relates_to_topic',
        rawCount: topic.visitCount,
        weight: 0.86,
        evidence: `Subtopic hierarchy under ${topicAggMap.get(topic.parentTopicId!)?.name ?? topic.parentTopicId}`,
      });
    }

    const catNodeId = `cat:${topic.categoryId}`;
    if (nodeMap.has(catNodeId)) {
      // Connect top-level topics directly to category, or orphaned subtopics if parent topic isn't shown
      if (!parentNodeId || !includedPageTypes.has('topic')) {
        addOrMergeEdge(edgeMap, {
          source: catNodeId,
          target: topicNodeId,
          type: 'category_contains_topic',
          rawCount: topic.visitCount,
          weight: Math.min(1, 0.35 + Math.log1p(topic.visitCount) * 0.18),
          evidence: `${topic.visitCount} visit${topic.visitCount === 1 ? '' : 's'} across ${topic.domains.size} domain${topic.domains.size === 1 ? '' : 's'}`,
        });
      }
    }
  }

  // Topic co-occurrence edges
  for (const [pairKey, count] of coOccurrenceCounts.entries()) {
    const [tidA, tidB] = pairKey.split('::');
    const nodeA = topicNodeIdByTopicId.get(tidA);
    const nodeB = topicNodeIdByTopicId.get(tidB);
    if (!nodeA || !nodeB) continue;
    addOrMergeEdge(edgeMap, {
      source: nodeA,
      target: nodeB,
      type: 'topic_relates_to_topic',
      rawCount: count,
      weight: Math.min(0.95, 0.22 + Math.log1p(count) * 0.25),
      evidence: `Co-occurred on ${count} visited page${count === 1 ? '' : 's'}`,
    });
  }

  // Domain <-> Category edges
  for (const dom of representativeDomains) {
    const domNodeId = `domain:${dom.domain}`;
    const catNodeId = `cat:${dom.categoryId}`;
    if (nodeMap.has(domNodeId) && nodeMap.has(catNodeId)) {
      addOrMergeEdge(edgeMap, {
        source: domNodeId,
        target: catNodeId,
        type: 'domain_belongs_to_category',
        rawCount: dom.visitCount,
        weight: Math.min(0.92, 0.32 + Math.log1p(dom.visitCount) * 0.17),
        evidence: `${dom.visitCount} visit${dom.visitCount === 1 ? '' : 's'} categorized in ${categoryMap.get(dom.categoryId)?.name ?? dom.categoryId}`,
      });
    }
  }

  // Page <-> Domain, Topic <-> Page, Page <-> Memory (plus fallback Memory links when Page type hidden)
  for (const page of representativePages) {
    const pageNodeId = `page:${page.normalizedUrl}`;
    const domNodeId = `domain:${page.domain}`;
    const memNodeId = page.savedMemory ? `memory:${page.normalizedUrl}` : null;

    if (nodeMap.has(pageNodeId) && nodeMap.has(domNodeId)) {
      addOrMergeEdge(edgeMap, {
        source: pageNodeId,
        target: domNodeId,
        type: 'page_belongs_to_domain',
        rawCount: page.visitCount,
        weight: Math.min(0.9, 0.34 + Math.log1p(page.visitCount) * 0.16),
        evidence: `${page.visitCount} visit${page.visitCount === 1 ? '' : 's'} on ${page.domain}`,
      });
    }

    for (const tid of page.topicIds) {
      const tNodeId = topicNodeIdByTopicId.get(tid);
      if (!tNodeId || !nodeMap.has(tNodeId)) continue;
      if (hasPageNodes && nodeMap.has(pageNodeId)) {
        addOrMergeEdge(edgeMap, {
          source: tNodeId,
          target: pageNodeId,
          type: 'topic_belongs_to_page',
          rawCount: page.visitCount,
          weight: Math.min(0.88, 0.32 + Math.log1p(page.visitCount) * 0.15),
          evidence: `Extracted from "${page.title.slice(0, 48)}"`,
        });
      } else if (memNodeId && nodeMap.has(memNodeId)) {
        addOrMergeEdge(edgeMap, {
          source: tNodeId,
          target: memNodeId,
          type: 'topic_belongs_to_page',
          rawCount: page.visitCount,
          weight: 0.72,
          evidence: 'Topic linked to saved memory',
        });
      }
    }

    if (memNodeId && nodeMap.has(memNodeId)) {
      if (hasPageNodes && nodeMap.has(pageNodeId)) {
        addOrMergeEdge(edgeMap, {
          source: pageNodeId,
          target: memNodeId,
          type: 'page_saved_as_memory',
          rawCount: Math.max(1, page.visitCount),
          weight: page.savedMemory?.isPinned ? 1.0 : 0.9,
          evidence: page.savedMemory?.isPinned
            ? 'Pinned personal memory'
            : 'Saved to My Memory',
        });
      } else if (nodeMap.has(domNodeId)) {
        addOrMergeEdge(edgeMap, {
          source: memNodeId,
          target: domNodeId,
          type: 'page_belongs_to_domain',
          rawCount: page.visitCount,
          weight: 0.8,
          evidence: `Saved memory from ${page.domain}`,
        });
      }
    }
  }

  // 6. Apply node-type, category, activity, thresholds, and maxNodes cap
  const candidateNodes = Array.from(nodeMap.values());
  const candidateEdges = Array.from(edgeMap.values());
  const filtered = applyGraphFiltersAndCap(candidateNodes, candidateEdges, filter, now);

  // 7. Compute degree centrality, cluster summaries, and graph-level metrics
  const { nodes: finalNodes, clusters } = enrichNodesWithDegreesAndClusters(
    filtered.nodes,
    filtered.edges,
    categoryMap
  );
  const metrics = computeUniverseMetrics(finalNodes, filtered.edges, clusters, now);

  return {
    nodes: finalNodes,
    edges: filtered.edges,
    clusters,
    metrics,
    truncated: filtered.truncated,
    totalCandidateNodes: filtered.totalCandidateNodes,
    generatedAt: now,
  };
}

/**
 * Computes rich contextual details + mini activity trend for any selected graph node.
 */
export function buildUniverseNodeDetailFromRecords(
  nodeId: string,
  records: UniverseBuildSourceRecords,
  rawFilter?: Partial<UniverseGraphFilter>,
  now = Date.now()
): UniverseNodeDetail | null {
  const filter = normalizeUniverseFilter(rawFilter);
  const graph = buildUniverseGraphFromRecords(records, filter, now);
  const node = graph.nodes.find((n) => n.id === nodeId);
  if (!node) return null;

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const connections: UniverseConnectedSummary[] = [];
  for (const edge of graph.edges) {
    if (edge.source === nodeId) {
      const target = nodeById.get(edge.target);
      if (target) {
        connections.push({
          node: target,
          edgeType: edge.type,
          weight: edge.weight,
          evidence: edge.evidence,
        });
      }
    } else if (edge.target === nodeId) {
      const source = nodeById.get(edge.source);
      if (source) {
        connections.push({
          node: source,
          edgeType: edge.type,
          weight: edge.weight,
          evidence: edge.evidence,
        });
      }
    }
  }
  connections.sort((a, b) => b.weight - a.weight || b.node.visitCount - a.node.visitCount);

  const excludedSet = new Set(records.excludedDomains.map((d) => d.toLowerCase()));
  for (const ov of records.categoryOverrides) {
    if (ov.excludedFromIntelligence) excludedSet.add(ov.domain.toLowerCase());
  }
  const earliest =
    records.earliestVisitTime ??
    records.visits.reduce((m, v) => Math.min(m, v.visitTime), Infinity);
  const bounds = resolveDateBounds(
    filter.dateRange,
    now,
    Number.isFinite(earliest) ? earliest : undefined
  );

  const { noteByMemId, tagsByMemId, savedByUrl } = buildSavedContextLookups({
    savedMemories: records.savedMemories,
    memoryNotes: records.memoryNotes,
    memoryTags: records.memoryTags,
    memoryTagRelations: records.memoryTagRelations,
    excludedSet,
  });

  const matchingVisits = records.visits.filter((v) => {
    if (v.isExcluded || excludedSet.has(v.domain.toLowerCase())) return false;
    if (v.visitTime < bounds.start || v.visitTime > bounds.end) return false;

    switch (node.type) {
      case 'category':
        return v.categoryId === node.entityId;
      case 'topic':
      case 'subtopic':
        return (v.topicIds ?? []).includes(node.entityId);
      case 'domain':
        return v.domain.toLowerCase() === (node.domain ?? node.entityId).toLowerCase();
      case 'page':
      case 'memory':
        return v.normalizedUrl === node.normalizedUrl;
      default:
        return false;
    }
  });

  const dailyBuckets = new Map<string, number>();
  const topicCounts = new Map<string, number>();
  const domainCounts = new Map<string, number>();
  const pageCounts = new Map<
    string,
    { title: string; normalizedUrl: string; domain: string; visits: number }
  >();

  for (const v of matchingVisits) {
    const dayKey = toLocalDateKey(v.visitTime);
    dailyBuckets.set(dayKey, (dailyBuckets.get(dayKey) ?? 0) + 1);

    const dom = v.domain.toLowerCase();
    domainCounts.set(dom, (domainCounts.get(dom) ?? 0) + 1);

    for (const tid of v.topicIds ?? []) {
      topicCounts.set(tid, (topicCounts.get(tid) ?? 0) + 1);
    }

    const existingPage = pageCounts.get(v.normalizedUrl);
    if (existingPage) {
      existingPage.visits += 1;
      if (v.title) existingPage.title = v.title;
    } else {
      pageCounts.set(v.normalizedUrl, {
        title: v.title || dom,
        normalizedUrl: v.normalizedUrl,
        domain: dom,
        visits: 1,
      });
    }
  }

  const activityTrend: UniverseTimelinePoint[] = Array.from(dailyBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, visits]) => ({
      date,
      label: date.slice(5),
      visits,
    }));

  const topicLookup = new Map(records.topics.map((t) => [t.id, t.name]));
  const topTopics = Array.from(topicCounts.entries())
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8)
    .map(([tid, count]) => ({
      id: tid,
      label: topicLookup.get(tid) ?? getTopicDefinitionById(tid)?.name ?? tid,
      count,
      nodeId:
        nodeById.get(`topic:${tid}`)?.id ??
        nodeById.get(`subtopic:${tid}`)?.id,
    }));

  const topDomains = Array.from(domainCounts.entries())
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8)
    .map(([domain, visits]) => ({
      domain,
      visits,
      nodeId: nodeById.get(`domain:${domain}`)?.id,
    }));

  const topPages = Array.from(pageCounts.values())
    .sort((a, b) => b.visits - a.visits)
    .slice(0, 8)
    .map((p) => ({
      ...p,
      isSaved: savedByUrl.has(p.normalizedUrl),
      nodeId: nodeById.get(`page:${p.normalizedUrl}`)?.id,
    }));

  const matchingSavedMemories = Array.from(savedByUrl.values())
    .filter((mem) => {
      switch (node.type) {
        case 'category':
          return mem.categoryId === node.entityId;
        case 'topic':
        case 'subtopic':
          return mem.topicIds.includes(node.entityId);
        case 'domain':
          return mem.domain.toLowerCase() === (node.domain ?? node.entityId).toLowerCase();
        case 'page':
        case 'memory':
          return mem.normalizedUrl === node.normalizedUrl;
        default:
          return false;
      }
    })
    .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.updatedAt - a.updatedAt)
    .slice(0, 8)
    .map((mem) => ({
      memoryId: mem.id,
      title: mem.titleSnapshot,
      normalizedUrl: mem.normalizedUrl,
      domain: mem.domain,
      isPinned: mem.isPinned,
      noteSnippet: noteByMemId.get(mem.id)?.content,
      tags: tagsByMemId.get(mem.id) ?? [],
    }));

  const primarySaved = node.normalizedUrl ? savedByUrl.get(node.normalizedUrl) : undefined;

  return {
    node,
    connections,
    activityTrend,
    topTopics,
    topDomains,
    topPages,
    savedMemories: matchingSavedMemories,
    noteContent: primarySaved ? noteByMemId.get(primarySaved.id)?.content : node.hasNote ? matchingSavedMemories[0]?.noteSnippet : undefined,
    tags: primarySaved ? tagsByMemId.get(primarySaved.id) ?? [] : node.tags,
  };
}

async function loadSourceRecordsFromDB(
  filter: UniverseGraphFilter,
  excludedDomains: string[]
): Promise<UniverseBuildSourceRecords> {
  const [
    earliestVisit,
    domains,
    categories,
    topics,
    categoryOverrides,
    topicOverrides,
    savedMemories,
    memoryNotes,
    memoryTags,
    memoryTagRelations,
  ] = await Promise.all([
    db.visits.orderBy('visitTime').first(),
    db.domains.toArray(),
    db.categories.toArray(),
    db.topics.toArray(),
    db.categoryOverrides.toArray(),
    db.topicOverrides.toArray(),
    db.savedMemories.toArray(),
    db.memoryNotes.toArray(),
    db.memoryTags.toArray(),
    db.memoryTagRelations.toArray(),
  ]);

  const bounds = resolveDateBounds(filter.dateRange, Date.now(), earliestVisit?.visitTime);
  const visits: Visit[] = [];

  await db.visits
    .where('visitTime')
    .between(bounds.start, bounds.end, true, true)
    .each((v) => {
      if (!v.isExcluded) visits.push(v);
    });

  return {
    visits,
    domains,
    categories,
    topics,
    categoryOverrides,
    topicOverrides,
    savedMemories,
    memoryNotes,
    memoryTags,
    memoryTagRelations,
    excludedDomains,
    earliestVisitTime: earliestVisit?.visitTime,
  };
}

export async function getUniverseGraphFromDB(
  filter: UniverseGraphFilter,
  excludedDomains: string[]
): Promise<UniverseGraphData> {
  const normalized = normalizeUniverseFilter(filter);
  const records = await loadSourceRecordsFromDB(normalized, excludedDomains);
  return buildUniverseGraphFromRecords(records, normalized);
}

export async function getUniverseNodeDetailFromDB(
  nodeId: string,
  filter: UniverseGraphFilter,
  excludedDomains: string[]
): Promise<UniverseNodeDetail | null> {
  const normalized = normalizeUniverseFilter(filter);
  const records = await loadSourceRecordsFromDB(normalized, excludedDomains);
  return buildUniverseNodeDetailFromRecords(nodeId, records, normalized);
}
