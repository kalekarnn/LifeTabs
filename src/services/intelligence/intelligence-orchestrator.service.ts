import { db } from '../../db/schema';
import { toLocalDateKey } from '../../utils/url';
import type { DateRangeBounds } from '../analytics/analytics.types';
import { recalculateDailyStatsForDates } from '../analytics/daily-stats.service';
import type {
  CategoryOverrideRecord,
  ClassificationResult,
  InterestAnalysisReport,
  PageTopicRecord,
  Topic,
  Visit,
} from './intelligence.types';
import { localIntelligenceProvider } from './LocalRuleBasedProvider';
import { normalizeTopicTerm } from './topic-normalization.service';

const BATCH_SIZE = 250;

export interface IntelligenceRunResult {
  processedVisits: number;
  skippedExcluded: number;
  topicsUpdated: number;
}

/**
 * Classifies and extracts topics for a batch of persisted visits, writing
 * PageTopicRecords, updating Topics catalog without duplicates, and syncing Visits metadata.
 */
export async function processVisitsIntelligenceBatch(
  visits: Visit[],
  options?: { skipAlreadyProcessed?: boolean }
): Promise<IntelligenceRunResult> {
  if (visits.length === 0) {
    return { processedVisits: 0, skippedExcluded: 0, topicsUpdated: 0 };
  }

  const skipExisting = options?.skipAlreadyProcessed ?? false;
  const candidateKeys = visits.map((v) => v.visitKey);

  const [categoryOverrides, topicOverrides, existingTopics, existingPageTopics] = await Promise.all([
    db.categoryOverrides.toArray(),
    db.topicOverrides.toArray(),
    db.topics.toArray(),
    db.pageTopics.where('visitKey').anyOf(candidateKeys).toArray(),
  ]);

  const existingPageMap = new Map(existingPageTopics.map((r) => [r.visitKey, r]));
  const catOverrideMap = new Map(categoryOverrides.map((o) => [o.domain, o]));
  const topicCatalogMap = new Map<string, Topic>(existingTopics.map((t) => [t.id, t]));
  const touchedTopicIds = new Set<string>();
  const pageTopicRecords: PageTopicRecord[] = [];
  const visitUpdates: Array<{ key: number; changes: Partial<Visit> }> = [];
  let skippedExcluded = 0;

  for (const v of visits) {
    if (v.isExcluded) {
      skippedExcluded += 1;
      continue;
    }

    const prevPageTopic = existingPageMap.get(v.visitKey);
    if (skipExisting && prevPageTopic) {
      continue;
    }

    const override = catOverrideMap.get(v.domain);
    const classification = localIntelligenceProvider.classifyPage({
      domain: v.domain,
      title: v.title,
      url: v.normalizedUrl,
      manualOverride: override
        ? {
            categoryId: override.categoryId,
            excludedFromIntelligence: override.excludedFromIntelligence,
            isConfirmed: override.isConfirmed,
          }
        : null,
      confirmedDomainCategoryId: override?.isConfirmed ? override.categoryId : null,
    });

    if (classification.excludedFromIntelligence) {
      skippedExcluded += 1;
      pageTopicRecords.push({
        id: prevPageTopic?.id,
        visitKey: v.visitKey,
        domain: v.domain,
        title: v.title,
        visitTime: v.visitTime,
        primaryCategoryId: classification.categoryId,
        confidence: classification.confidence,
        method: classification.method,
        reason: classification.reason,
        matchedSignals: classification.matchedSignals,
        isManualOverride: true,
        topicIds: [],
        topicNames: [],
        processedAt: classification.classifiedAt,
      });
      if (v.id !== undefined) {
        visitUpdates.push({
          key: v.id,
          changes: {
            topicIds: [],
            classificationConfidence: classification.confidence,
            classificationMethod: classification.method,
            classificationReason: classification.reason,
            isManualCategory: true,
          },
        });
      }
      continue;
    }

    const extracted = localIntelligenceProvider.extractTopics({
      domain: v.domain,
      title: v.title,
      url: v.normalizedUrl,
      categoryId: classification.categoryId,
      overrides: topicOverrides,
    });

    const topicIds = extracted.map((t) => t.id);
    const topicNames = extracted.map((t) => t.name);

    // Only increment topicCatalogMap if this visit wasn't already counted
    if (!prevPageTopic) {
      for (const ext of extracted) {
        touchedTopicIds.add(ext.id);
        const existing = topicCatalogMap.get(ext.id);
        if (existing) {
          existing.visitCount += 1;
          existing.firstSeenAt = Math.min(existing.firstSeenAt ?? v.visitTime, v.visitTime);
          existing.lastSeenAt = Math.max(existing.lastSeenAt ?? v.visitTime, v.visitTime);
          for (const term of ext.matchedTerms) {
            if (!existing.keywords.includes(term)) {
              existing.keywords.push(term);
            }
          }
        } else {
          const isImportant = topicOverrides.some(
            (ov) => ov.action === 'important' && ov.topicId === ext.id
          );
          const isCustom = topicOverrides.some(
            (ov) => ov.action === 'add' && ov.topicId === ext.id
          );
          topicCatalogMap.set(ext.id, {
            id: ext.id,
            slug: ext.id,
            name: ext.name,
            categoryId: ext.categoryId,
            parentTopicId: ext.parentTopicId,
            keywords: [...ext.matchedTerms],
            visitCount: 1,
            important: isImportant,
            isCustom,
            firstSeenAt: v.visitTime,
            lastSeenAt: v.visitTime,
          });
        }
      }
    }

    pageTopicRecords.push({
      id: prevPageTopic?.id,
      visitKey: v.visitKey,
      domain: v.domain,
      title: v.title,
      visitTime: v.visitTime,
      primaryCategoryId: classification.categoryId,
      secondaryCategoryId: classification.secondaryCategoryId,
      confidence: classification.confidence,
      method: classification.method,
      reason: classification.reason,
      matchedSignals: classification.matchedSignals,
      isManualOverride: classification.isManualOverride,
      topicIds,
      topicNames,
      primaryTopicId: topicIds[0],
      processedAt: classification.classifiedAt,
    });

    if (v.id !== undefined) {
      visitUpdates.push({
        key: v.id,
        changes: {
          categoryId: classification.categoryId,
          secondaryCategoryId: classification.secondaryCategoryId,
          topicIds,
          classificationConfidence: classification.confidence,
          classificationMethod: classification.method,
          classificationReason: classification.reason,
          isManualCategory: classification.isManualOverride,
        },
      });
    }
  }

  const topicsToPut = Array.from(touchedTopicIds)
    .map((id) => topicCatalogMap.get(id))
    .filter((t): t is Topic => Boolean(t));

  await db.transaction('rw', [db.pageTopics, db.topics, db.visits], async () => {
    if (pageTopicRecords.length > 0) {
      await db.pageTopics.bulkPut(pageTopicRecords);
    }
    if (topicsToPut.length > 0) {
      await db.topics.bulkPut(topicsToPut);
    }
    if (visitUpdates.length > 0) {
      await db.visits.bulkUpdate(visitUpdates);
    }
  });

  return {
    processedVisits: pageTopicRecords.length,
    skippedExcluded,
    topicsUpdated: topicsToPut.length,
  };
}

/**
 * Incremental, checkpointed background intelligence processor.
 * Supports interrupted execution, service worker restarts, and large 50k+ datasets.
 */
export async function runIncrementalIntelligenceProcessing(options?: {
  forceReprocessAll?: boolean;
  signal?: AbortSignal;
  maxVisits?: number;
}): Promise<IntelligenceRunResult> {
  const forceAll = options?.forceReprocessAll ?? false;
  const maxVisits = options?.maxVisits;
  const meta = await db.intelligenceMetadata.get('primary');
  let cursorTime = forceAll ? 0 : Math.max(0, meta?.lastProcessedVisitTime ?? 0);
  let totalProcessed = forceAll ? 0 : meta?.processedCount ?? 0;
  let totalSkipped = 0;
  let visitedInRun = 0;
  let stoppedEarly = false;

  await db.intelligenceMetadata.put({
    id: 'primary',
    lastProcessedVisitTime: cursorTime,
    processedCount: totalProcessed,
    status: 'running',
    updatedAt: Date.now(),
    lastError: null,
  });

  try {
    if (forceAll) {
      await db.transaction('rw', [db.pageTopics, db.topics], async () => {
        await db.pageTopics.clear();
        await db.topics.clear();
      });
    }

    let offsetAtCursor = 0;
    while (true) {
      if (options?.signal?.aborted) {
        await db.intelligenceMetadata.put({
          id: 'primary',
          lastProcessedVisitTime: cursorTime,
          processedCount: totalProcessed,
          status: 'idle',
          updatedAt: Date.now(),
        });
        break;
      }

      const batch = await db.visits
        .where('visitTime')
        .aboveOrEqual(cursorTime)
        .offset(offsetAtCursor)
        .limit(BATCH_SIZE)
        .toArray();

      if (batch.length === 0) {
        break;
      }

      const res = await processVisitsIntelligenceBatch(batch, {
        skipAlreadyProcessed: !forceAll,
      });
      totalProcessed += res.processedVisits;
      totalSkipped += res.skippedExcluded;
      visitedInRun += batch.length;

      const lastTime = batch[batch.length - 1].visitTime;
      if (lastTime === cursorTime) {
        offsetAtCursor += batch.length;
      } else {
        cursorTime = lastTime;
        offsetAtCursor = 0;
      }

      await db.intelligenceMetadata.put({
        id: 'primary',
        lastProcessedVisitTime: cursorTime,
        processedCount: totalProcessed,
        status: 'running',
        updatedAt: Date.now(),
      });

      if (batch.length < BATCH_SIZE) {
        break;
      }
      if (maxVisits !== undefined && visitedInRun >= maxVisits) {
        stoppedEarly = true;
        break;
      }
    }

    if (forceAll) {
      await syncTopicCatalogCountsFromPageTopics();
    }

    await db.intelligenceMetadata.put({
      id: 'primary',
      lastProcessedVisitTime: cursorTime,
      processedCount: totalProcessed,
      status: stoppedEarly ? 'idle' : 'completed',
      updatedAt: Date.now(),
      lastError: null,
    });

    return {
      processedVisits: totalProcessed,
      skippedExcluded: totalSkipped,
      topicsUpdated: await db.topics.count(),
    };
  } catch (err) {
    await db.intelligenceMetadata.put({
      id: 'primary',
      lastProcessedVisitTime: cursorTime,
      processedCount: totalProcessed,
      status: 'error',
      updatedAt: Date.now(),
      lastError: err instanceof Error ? err.message : 'Intelligence processing error',
    });
    throw err;
  }
}

/**
 * Rebuilds topic catalog counts accurately from stored `db.pageTopics`
 * so edits/deletions/reclassifications never leave stale topic counts.
 */
export async function syncTopicCatalogCountsFromPageTopics(): Promise<void> {
  const [allPageTopics, existingTopics, topicOverrides] = await Promise.all([
    db.pageTopics.toArray(),
    db.topics.toArray(),
    db.topicOverrides.toArray(),
  ]);

  const existingMap = new Map(existingTopics.map((t) => [t.id, t]));
  const importantSet = new Set(
    topicOverrides.filter((o) => o.action === 'important').map((o) => o.topicId)
  );
  const customSet = new Set(
    topicOverrides.filter((o) => o.action === 'add').map((o) => o.topicId)
  );

  const rebuilt = new Map<string, Topic>();

  for (const pt of allPageTopics) {
    pt.topicIds.forEach((tid, idx) => {
      const existing = rebuilt.get(tid);
      if (existing) {
        existing.visitCount += 1;
        existing.firstSeenAt = Math.min(existing.firstSeenAt ?? pt.visitTime, pt.visitTime);
        existing.lastSeenAt = Math.max(existing.lastSeenAt ?? pt.visitTime, pt.visitTime);
      } else {
        const prev = existingMap.get(tid);
        const norm = normalizeTopicTerm(pt.topicNames[idx] ?? prev?.name ?? tid, pt.primaryCategoryId);
        rebuilt.set(tid, {
          id: tid,
          slug: tid,
          name: pt.topicNames[idx] ?? prev?.name ?? norm?.name ?? tid,
          categoryId: prev?.categoryId ?? norm?.categoryId ?? pt.primaryCategoryId,
          parentTopicId: prev?.parentTopicId ?? norm?.parentTopicId,
          keywords: prev?.keywords ?? [],
          visitCount: 1,
          important: prev?.important ?? importantSet.has(tid),
          isCustom: prev?.isCustom ?? customSet.has(tid),
          firstSeenAt: pt.visitTime,
          lastSeenAt: pt.visitTime,
        });
      }
    });
  }

  await db.transaction('rw', [db.topics], async () => {
    await db.topics.clear();
    const list = Array.from(rebuilt.values());
    if (list.length > 0) {
      await db.topics.bulkPut(list);
    }
  });
}

/**
 * Reprocesses only the visits belonging to a specific domain after user feedback.
 */
export async function reprocessDomainInDB(domain: string): Promise<void> {
  const domainVisits = await db.visits.where('domain').equals(domain).toArray();
  if (domainVisits.length === 0) return;

  await processVisitsIntelligenceBatch(domainVisits, { skipAlreadyProcessed: false });
  await syncTopicCatalogCountsFromPageTopics();

  const affectedDates = Array.from(new Set(domainVisits.map((v) => toLocalDateKey(v.visitTime))));
  if (affectedDates.length > 0) {
    await recalculateDailyStatsForDates(affectedDates);
  }
}

export async function setDomainCategoryOverrideInDB(
  domain: string,
  categoryId: string,
  options?: { isConfirmed?: boolean }
): Promise<void> {
  const existing = await db.categoryOverrides.get(domain);
  const record: CategoryOverrideRecord = {
    domain,
    categoryId,
    excludedFromIntelligence: existing?.excludedFromIntelligence ?? false,
    isConfirmed: options?.isConfirmed ?? false,
    updatedAt: Date.now(),
  };

  await db.transaction('rw', [db.categoryOverrides, db.domains], async () => {
    await db.categoryOverrides.put(record);
    const dom = await db.domains.get(domain);
    if (dom) {
      await db.domains.update(domain, { categoryId });
    }
  });

  await reprocessDomainInDB(domain);
}

export async function setDomainIntelligenceExcludedInDB(
  domain: string,
  excluded: boolean
): Promise<void> {
  const existing = await db.categoryOverrides.get(domain);
  const dom = await db.domains.get(domain);
  await db.categoryOverrides.put({
    domain,
    categoryId: existing?.categoryId ?? dom?.categoryId ?? 'other',
    excludedFromIntelligence: excluded,
    isConfirmed: existing?.isConfirmed ?? false,
    updatedAt: Date.now(),
  });
  await reprocessDomainInDB(domain);
}

export async function resetDomainOverrideInDB(domain: string): Promise<void> {
  await db.categoryOverrides.delete(domain);
  const domainVisits = await db.visits.where('domain').equals(domain).toArray();
  await processVisitsIntelligenceBatch(domainVisits, { skipAlreadyProcessed: false });
  await syncTopicCatalogCountsFromPageTopics();

  const firstUpdated = await db.visits.where('domain').equals(domain).first();
  if (firstUpdated) {
    const dom = await db.domains.get(domain);
    if (dom) {
      await db.domains.update(domain, { categoryId: firstUpdated.categoryId });
    }
  }
  const affectedDates = Array.from(new Set(domainVisits.map((v) => toLocalDateKey(v.visitTime))));
  if (affectedDates.length > 0) {
    await recalculateDailyStatsForDates(affectedDates);
  }
}

export async function addCustomTopicForDomainInDB(
  domain: string,
  rawTopicName: string,
  categoryId?: string
): Promise<void> {
  const norm = normalizeTopicTerm(rawTopicName, categoryId ?? 'other');
  if (!norm) return;

  const key = `${domain}::add::${norm.id}`;
  await db.topicOverrides.put({
    key,
    domain,
    topicId: norm.id,
    topicName: norm.name,
    categoryId: categoryId ?? norm.categoryId,
    action: 'add',
    updatedAt: Date.now(),
  });

  await db.topicOverrides.delete(`${domain}::remove::${norm.id}`);
  await reprocessDomainInDB(domain);
}

export async function removeTopicForDomainInDB(
  domain: string,
  topicId: string
): Promise<void> {
  const key = `${domain}::remove::${topicId}`;
  await db.topicOverrides.put({
    key,
    domain,
    topicId,
    action: 'remove',
    updatedAt: Date.now(),
  });
  await db.topicOverrides.delete(`${domain}::add::${topicId}`);
  await reprocessDomainInDB(domain);
}

export async function renameTopicInDB(
  domain: string,
  oldTopicId: string,
  newTopicName: string
): Promise<void> {
  const norm = normalizeTopicTerm(newTopicName, 'other');
  if (!norm) return;

  const scopeDomain = domain || '*';
  const key = `${scopeDomain}::rename::${oldTopicId}`;
  await db.topicOverrides.put({
    key,
    domain: scopeDomain,
    topicId: oldTopicId,
    topicName: norm.name,
    categoryId: norm.categoryId,
    action: 'rename',
    updatedAt: Date.now(),
  });

  if (scopeDomain === '*') {
    await runIncrementalIntelligenceProcessing({ forceReprocessAll: true });
  } else {
    await reprocessDomainInDB(scopeDomain);
  }
}

export async function toggleTopicImportantInDB(
  topicId: string,
  important: boolean
): Promise<void> {
  const key = `*::important::${topicId}`;
  if (important) {
    await db.topicOverrides.put({
      key,
      domain: '*',
      topicId,
      action: 'important',
      updatedAt: Date.now(),
    });
  } else {
    await db.topicOverrides.delete(key);
  }

  const existing = await db.topics.get(topicId);
  if (existing) {
    await db.topics.update(topicId, { important });
  }
}

export async function getDomainIntelligenceSummaryFromDB(
  domain: string,
  fallbackTitle = ''
): Promise<{
  classification: ClassificationResult;
  topics: Array<{ id: string; name: string; important: boolean; isCustom: boolean; count: number }>;
}> {
  const [override, pageTopics, topicsCatalog] = await Promise.all([
    db.categoryOverrides.get(domain),
    db.pageTopics.where('domain').equals(domain).reverse().toArray(),
    db.topics.toArray(),
  ]);

  const topicMap = new Map(topicsCatalog.map((t) => [t.id, t]));
  const latest = pageTopics[0];

  const classification: ClassificationResult = latest
    ? {
        categoryId: override?.categoryId ?? latest.primaryCategoryId,
        secondaryCategoryId: latest.secondaryCategoryId,
        confidence: override && !override.isConfirmed ? 1.0 : latest.confidence,
        method: override && !override.isConfirmed ? 'manual_override' : latest.method,
        matchedSignals: latest.matchedSignals,
        reason: override?.excludedFromIntelligence
          ? `${domain} is excluded from intelligence processing.`
          : override && !override.isConfirmed
          ? `User manually assigned ${domain} to this category.`
          : latest.reason,
        classifiedAt: latest.processedAt,
        isManualOverride: Boolean(override && !override.isConfirmed) || latest.isManualOverride,
        excludedFromIntelligence: Boolean(override?.excludedFromIntelligence),
      }
    : localIntelligenceProvider.classifyPage({
        domain,
        title: fallbackTitle,
        manualOverride: override
          ? {
              categoryId: override.categoryId,
              excludedFromIntelligence: override.excludedFromIntelligence,
              isConfirmed: override.isConfirmed,
            }
          : null,
      });

  const counts = new Map<string, { id: string; name: string; count: number }>();
  for (const pt of pageTopics) {
    pt.topicIds.forEach((tid, idx) => {
      const cat = topicMap.get(tid);
      const cur = counts.get(tid);
      if (cur) {
        cur.count += 1;
      } else {
        counts.set(tid, { id: tid, name: cat?.name ?? pt.topicNames[idx] ?? tid, count: 1 });
      }
    });
  }

  const topics = Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .map((item) => {
      const cat = topicMap.get(item.id);
      return {
        ...item,
        important: Boolean(cat?.important),
        isCustom: Boolean(cat?.isCustom),
      };
    });

  return { classification, topics };
}

/**
 * Ensures any newly imported or unindexed visits inside the current bounds
 * are processed incrementally before building the InterestAnalysisReport.
 */
export async function buildInterestAnalysisFromDB(
  bounds: DateRangeBounds,
  currentVisits: Visit[],
  categoryFilter?: string | null
): Promise<InterestAnalysisReport> {
  const meta = await db.intelligenceMetadata.get('primary');
  const latestVisit = await db.visits.orderBy('visitTime').last();
  if (latestVisit && (!meta || latestVisit.visitTime > meta.lastProcessedVisitTime)) {
    await runIncrementalIntelligenceProcessing({ maxVisits: 1000 });
  }

  const [
    currentPageTopics,
    previousPageTopics,
    topicsCatalog,
    domainsCatalog,
    categoryOverrides,
    topicOverrides,
  ] = await Promise.all([
    db.pageTopics.where('visitTime').between(bounds.start, bounds.end, true, true).reverse().toArray(),
    bounds.hasComparison
      ? db.pageTopics
          .where('visitTime')
          .between(bounds.prevStart, bounds.prevEnd, true, true)
          .toArray()
      : Promise.resolve([]),
    db.topics.toArray(),
    db.domains.toArray(),
    db.categoryOverrides.toArray(),
    db.topicOverrides.toArray(),
  ]);

  return localIntelligenceProvider.analyzeInterests({
    currentPageTopics,
    previousPageTopics,
    currentVisits,
    topicsCatalog,
    domainsCatalog,
    categoryOverrides,
    topicOverrides,
    bounds,
    categoryFilter,
  });
}
