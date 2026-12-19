import { db, EMPTY_SYNC_STATE, ensureSeededCategories } from '../../db/schema';
import type {
  ExtensionSettings,
  ImportProgress,
  SyncState,
  Visit,
} from '../../types/lifetabs';
import { toLocalDateKey } from '../../utils/url';
import { recalculateDailyStatsForDates, updateDailyStatsIncremental } from '../analytics/daily-stats.service';
import { groupVisitsIntoSessions } from '../analytics/sessionService';
import {
  processVisitsIntelligenceBatch,
  syncTopicCatalogCountsFromPageTopics,
} from '../intelligence/intelligence-orchestrator.service';
import { invalidateMemorySearchCache } from '../memory/memory-search.service';
import { localIntelligenceProvider } from '../intelligence/LocalRuleBasedProvider';
import {
  buildVisitKey,
  processAndFilterUrl,
  sanitizeTitle,
} from '../privacy/urlProcessor';
import { recalculateDomains, upsertDomainsIncremental } from './domainService';

export interface HistoryQueryItem {
  id?: string;
  url?: string;
  title?: string;
  lastVisitTime?: number;
  visitCount?: number;
}

export interface HistoryVisitDetail {
  visitId?: string;
  visitTime?: number;
  transition?: string;
}

export interface HistoryRemovedPayload {
  allHistory: boolean;
  urls?: string[];
}

export interface HistoryApiAdapter {
  search(query: {
    text: string;
    startTime: number;
    endTime?: number;
    maxResults: number;
  }): Promise<HistoryQueryItem[]>;
  getVisits(details: { url: string }): Promise<HistoryVisitDetail[]>;
}

const PAGE_SIZE = 250;
const VISIT_LOOKUP_CONCURRENCY = 20;

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

export function createChromeHistoryAdapter(): HistoryApiAdapter {
  if (typeof chrome === 'undefined' || !chrome.history?.search) {
    throw new Error('Chrome History API is unavailable.');
  }
  return {
    search: (query) => chrome.history.search(query),
    getVisits: (details) => chrome.history.getVisits(details),
  };
}

async function deduplicateAndPersistBatch(visits: Visit[]): Promise<Visit[]> {
  if (visits.length === 0) return [];

  // Deduplicate within the incoming batch itself
  const uniqueMap = new Map<string, Visit>();
  for (const v of visits) {
    if (!uniqueMap.has(v.visitKey)) {
      uniqueMap.set(v.visitKey, v);
    }
  }

  const candidateKeys = Array.from(uniqueMap.keys());
  const existingVisits = await db.visits.where('visitKey').anyOf(candidateKeys).toArray();
  const existingKeySet = new Set(existingVisits.map((v) => v.visitKey));

  const freshVisits = Array.from(uniqueMap.values()).filter(
    (v) => !existingKeySet.has(v.visitKey)
  );

  if (freshVisits.length === 0) return [];

  await db.visits.bulkAdd(freshVisits);
  return freshVisits;
}

/**
 * Paginated, checkpointed, idempotent initial Chrome history synchronization.
 * Streams pages backward from `now` (or saved checkpoint) to `startTime`
 * without loading the full browser history into memory.
 */
export async function runPaginatedHistoryImport(options: {
  adapter: HistoryApiAdapter;
  settings: ExtensionSettings;
  importRangeDays: number;
  resumeFromCheckpoint?: boolean;
  onProgress?: (progress: ImportProgress) => void;
  signal?: AbortSignal;
}): Promise<SyncState> {
  const {
    adapter,
    settings,
    importRangeDays,
    resumeFromCheckpoint = true,
    onProgress,
    signal,
  } = options;

  await ensureSeededCategories();

  const [categoryOverrides, topicOverrides] = await Promise.all([
    db.categoryOverrides.toArray(),
    db.topicOverrides.toArray(),
  ]);
  const catOverrideMap = new Map(categoryOverrides.map((o) => [o.domain, o]));

  const now = Date.now();
  const windowStart = now - importRangeDays * 24 * 60 * 60 * 1000;
  const existingSync = await db.syncState.get('primary');

  let cursorEnd =
    resumeFromCheckpoint &&
    existingSync?.syncStatus === 'running' &&
    existingSync.checkpointTimestamp > windowStart
      ? existingSync.checkpointTimestamp
      : now;

  let totalProcessed =
    resumeFromCheckpoint && existingSync?.syncStatus === 'running'
      ? existingSync.totalProcessed
      : 0;
  let totalImported =
    resumeFromCheckpoint && existingSync?.syncStatus === 'running'
      ? existingSync.totalImported
      : 0;

  const updateSyncRecord = async (patch: Partial<SyncState>): Promise<SyncState> => {
    const current = (await db.syncState.get('primary')) ?? { ...EMPTY_SYNC_STATE };
    const next: SyncState = {
      ...current,
      ...patch,
      id: 'primary',
    };
    await db.syncState.put(next);
    return next;
  };

  await updateSyncRecord({
    importRangeDays,
    syncStatus: 'running',
    checkpointTimestamp: cursorEnd,
    totalProcessed,
    totalImported,
    lastError: null,
  });

  onProgress?.({
    processed: totalProcessed,
    imported: totalImported,
    percent: 2,
    statusText: 'Scanning browser history range...',
    syncStatus: 'running',
  });

  try {
    while (cursorEnd > windowStart) {
      if (signal?.aborted) {
        const cancelled = await updateSyncRecord({
          syncStatus: 'cancelled',
          checkpointTimestamp: cursorEnd,
          totalProcessed,
          totalImported,
        });
        onProgress?.({
          processed: totalProcessed,
          imported: totalImported,
          percent: Math.min(99, Math.round(((now - cursorEnd) / Math.max(1, now - windowStart)) * 100)),
          statusText: 'Import paused at durable checkpoint.',
          syncStatus: 'cancelled',
        });
        return cancelled;
      }

      const page = await withRetry(() =>
        adapter.search({
          text: '',
          startTime: windowStart,
          endTime: cursorEnd,
          maxResults: PAGE_SIZE,
        })
      );

      if (page.length === 0) {
        break;
      }

      const candidateVisits: Visit[] = [];
      let minPageTime = cursorEnd;

      // Expand multi-visit items in bounded concurrent micro-batches
      for (let i = 0; i < page.length; i += VISIT_LOOKUP_CONCURRENCY) {
        if (signal?.aborted) break;
        const slice = page.slice(i, i + VISIT_LOOKUP_CONCURRENCY);

        const resolvedSlices = await Promise.all(
          slice.map(async (item): Promise<Visit[]> => {
            if (!item.url) return [];
            const processedUrl = processAndFilterUrl(item.url, settings.excludedDomains);
            if (!processedUrl.accepted) return [];

            const cleanTitle = sanitizeTitle(item.title, processedUrl.domain);
            const override = catOverrideMap.get(processedUrl.domain);
            const classification = localIntelligenceProvider.classifyPage({
              domain: processedUrl.domain,
              title: cleanTitle,
              url: processedUrl.normalizedUrl,
              manualOverride: override
                ? {
                    categoryId: override.categoryId,
                    excludedFromIntelligence: override.excludedFromIntelligence,
                    isConfirmed: override.isConfirmed,
                  }
                : null,
              confirmedDomainCategoryId: override?.isConfirmed ? override.categoryId : null,
            });
            const extractedTopics = classification.excludedFromIntelligence
              ? []
              : localIntelligenceProvider.extractTopics({
                  domain: processedUrl.domain,
                  title: cleanTitle,
                  url: processedUrl.normalizedUrl,
                  categoryId: classification.categoryId,
                  overrides: topicOverrides,
                });
            const topicIds = extractedTopics.map((t) => t.id);
            const itemLastTime = item.lastVisitTime ?? now;

            if ((item.visitCount ?? 1) > 1) {
              try {
                const details = await withRetry(() => adapter.getVisits({ url: item.url! }));
                const inRange = details.filter((d) => {
                  const t = d.visitTime ?? 0;
                  return t >= windowStart && t <= cursorEnd;
                });

                if (inRange.length > 0) {
                  return inRange.map((d) => {
                    const visitTime = d.visitTime ?? itemLastTime;
                    return {
                      visitKey: buildVisitKey(processedUrl.normalizedUrl, visitTime, d.visitId),
                      chromeVisitId: d.visitId,
                      url: processedUrl.normalizedUrl,
                      normalizedUrl: processedUrl.normalizedUrl,
                      domain: processedUrl.domain,
                      title: cleanTitle,
                      visitTime,
                      transitionType: d.transition ?? 'link',
                      categoryId: classification.categoryId,
                      secondaryCategoryId: classification.secondaryCategoryId,
                      topicIds,
                      classificationConfidence: classification.confidence,
                      classificationMethod: classification.method,
                      classificationReason: classification.reason,
                      isManualCategory: classification.isManualOverride,
                      isExcluded: false,
                      isImported: true,
                    };
                  });
                }
              } catch {
                // Fall back to item-level timestamp if getVisits fails for a single URL
              }
            }

            return [
              {
                visitKey: buildVisitKey(processedUrl.normalizedUrl, itemLastTime),
                url: processedUrl.normalizedUrl,
                normalizedUrl: processedUrl.normalizedUrl,
                domain: processedUrl.domain,
                title: cleanTitle,
                visitTime: itemLastTime,
                transitionType: 'link',
                categoryId: classification.categoryId,
                secondaryCategoryId: classification.secondaryCategoryId,
                topicIds,
                classificationConfidence: classification.confidence,
                classificationMethod: classification.method,
                classificationReason: classification.reason,
                isManualCategory: classification.isManualOverride,
                isExcluded: false,
                isImported: true,
              },
            ];
          })
        );

        for (const list of resolvedSlices) {
          candidateVisits.push(...list);
        }
      }

      for (const item of page) {
        if (item.lastVisitTime && item.lastVisitTime < minPageTime) {
          minPageTime = item.lastVisitTime;
        }
      }

      totalProcessed += page.length;

      // Group sessions and persist atomically
      const { sessions, visits: sessionVisits } = groupVisitsIntoSessions(
        candidateVisits,
        settings.sessionGapMinutes
      );

      let persistedBatch: Visit[] = [];
      await db.transaction(
        'rw',
        [db.visits, db.domains, db.sessions, db.dailyStats, db.syncState],
        async () => {
          persistedBatch = await deduplicateAndPersistBatch(sessionVisits);
          if (persistedBatch.length > 0) {
            await upsertDomainsIncremental(persistedBatch);
            await updateDailyStatsIncremental(persistedBatch);
            if (sessions.length > 0) {
              await db.sessions.bulkPut(sessions);
            }
          }

          totalImported += persistedBatch.length;
          const nextCursor = minPageTime >= cursorEnd ? cursorEnd - 1 : minPageTime - 1;
          await db.syncState.put({
            id: 'primary',
            lastSuccessfulSyncTimestamp: existingSync?.lastSuccessfulSyncTimestamp ?? 0,
            lastImportedDate: now,
            importRangeDays,
            syncStatus: 'running',
            checkpointTimestamp: Math.max(windowStart, nextCursor),
            totalProcessed,
            totalImported,
            initialImportComplete: existingSync?.initialImportComplete ?? false,
            lastError: null,
          });
        }
      );

      const nextCursor = minPageTime >= cursorEnd ? cursorEnd - 1 : minPageTime - 1;
      cursorEnd = nextCursor;

      const span = Math.max(1, now - windowStart);
      const progressRatio = Math.min(0.98, Math.max(0.05, (now - cursorEnd) / span));
      onProgress?.({
        processed: totalProcessed,
        imported: totalImported,
        percent: Math.round(progressRatio * 100),
        statusText: `Indexed ${totalImported} unique visits from ${totalProcessed} history entries...`,
        syncStatus: 'running',
      });

      if (page.length < PAGE_SIZE) {
        break;
      }
    }

    const completedAt = Date.now();
    const finalState = await updateSyncRecord({
      lastSuccessfulSyncTimestamp: completedAt,
      lastImportedDate: completedAt,
      importRangeDays,
      syncStatus: 'completed',
      checkpointTimestamp: windowStart,
      totalProcessed,
      totalImported,
      initialImportComplete: true,
      lastError: null,
    });

    onProgress?.({
      processed: totalProcessed,
      imported: totalImported,
      percent: 100,
      statusText: `Completed: ${totalImported} unique visits stored locally.`,
      syncStatus: 'completed',
    });

    return finalState;
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'History synchronization was interrupted.';
    await updateSyncRecord({
      syncStatus: 'error',
      checkpointTimestamp: cursorEnd,
      totalProcessed,
      totalImported,
      lastError: message,
    });
    throw err;
  }
}

/**
 * Incremental event handler for `chrome.history.onVisited`.
 */
export async function processIncrementalVisit(
  item: HistoryQueryItem,
  settings: ExtensionSettings
): Promise<boolean> {
  if (!settings.collectionEnabled || settings.trackingPaused || !settings.consentGranted) {
    return false;
  }
  if (!item.url) return false;

  const processed = processAndFilterUrl(item.url, settings.excludedDomains);
  if (!processed.accepted) return false;

  await ensureSeededCategories();
  const [override, topicOverrides] = await Promise.all([
    db.categoryOverrides.get(processed.domain),
    db.topicOverrides.where('domain').anyOf([processed.domain, '*']).toArray(),
  ]);

  const visitTime = item.lastVisitTime ?? Date.now();
  const cleanTitle = sanitizeTitle(item.title, processed.domain);
  const classification = localIntelligenceProvider.classifyPage({
    domain: processed.domain,
    title: cleanTitle,
    url: processed.normalizedUrl,
    manualOverride: override
      ? {
          categoryId: override.categoryId,
          excludedFromIntelligence: override.excludedFromIntelligence,
          isConfirmed: override.isConfirmed,
        }
      : null,
    confirmedDomainCategoryId: override?.isConfirmed ? override.categoryId : null,
  });
  const extractedTopics = classification.excludedFromIntelligence
    ? []
    : localIntelligenceProvider.extractTopics({
        domain: processed.domain,
        title: cleanTitle,
        url: processed.normalizedUrl,
        categoryId: classification.categoryId,
        overrides: topicOverrides,
      });
  const visitKey = buildVisitKey(processed.normalizedUrl, visitTime, item.id);

  const visit: Visit = {
    visitKey,
    chromeVisitId: item.id,
    url: processed.normalizedUrl,
    normalizedUrl: processed.normalizedUrl,
    domain: processed.domain,
    title: cleanTitle,
    visitTime,
    transitionType: 'link',
    categoryId: classification.categoryId,
    secondaryCategoryId: classification.secondaryCategoryId,
    topicIds: extractedTopics.map((t) => t.id),
    classificationConfidence: classification.confidence,
    classificationMethod: classification.method,
    classificationReason: classification.reason,
    isManualCategory: classification.isManualOverride,
    isExcluded: false,
    isImported: false,
  };

  let persisted: Visit[] = [];
  await db.transaction('rw', [db.visits, db.domains, db.dailyStats, db.sessions, db.syncState], async () => {
    persisted = await deduplicateAndPersistBatch([visit]);
    if (persisted.length === 0) return;

    await upsertDomainsIncremental(persisted);
    await updateDailyStatsIncremental(persisted);

    // Attach to latest session if within gap, otherwise create new session
    const gapMs = settings.sessionGapMinutes * 60 * 1000;
    const recentSession = await db.sessions.orderBy('endTime').last();
    if (recentSession && visitTime - recentSession.endTime <= gapMs && visitTime >= recentSession.startTime) {
      const updatedDomains = recentSession.domains.includes(processed.domain)
        ? recentSession.domains
        : [...recentSession.domains, processed.domain];
      await db.sessions.update(recentSession.id, {
        endTime: Math.max(recentSession.endTime, visitTime),
        visitCount: recentSession.visitCount + 1,
        domains: updatedDomains,
      });
    } else {
      await db.sessions.put({
        id: `sess_${visitTime}_1`,
        startTime: visitTime,
        endTime: visitTime,
        visitCount: 1,
        domains: [processed.domain],
        primaryCategory: classification.categoryId,
      });
    }

    const sync = await db.syncState.get('primary');
    if (sync) {
      await db.syncState.update('primary', {
        lastSuccessfulSyncTimestamp: Date.now(),
        totalImported: sync.totalImported + 1,
      });
    }
  });

  if (persisted.length > 0) {
    await processVisitsIntelligenceBatch(persisted, { skipAlreadyProcessed: true });
    invalidateMemorySearchCache();
  }

  return persisted.length > 0;
}

/**
 * Handles `chrome.history.onVisitRemoved` while preserving user-created pinned memories.
 */
export async function processHistoryRemoved(
  removed: HistoryRemovedPayload
): Promise<{ deletedCount: number }> {
  if (removed.allHistory) {
    const count = await db.visits.count();
    await db.transaction(
      'rw',
      [
        db.visits,
        db.domains,
        db.sessions,
        db.dailyStats,
        db.syncState,
        db.pageTopics,
        db.topics,
        db.intelligenceMetadata,
        db.discoveries,
        db.discoveryRunMetadata,
      ],
      async () => {
        await db.visits.clear();
        await db.domains.clear();
        await db.sessions.clear();
        await db.dailyStats.clear();
        await db.pageTopics.clear();
        await db.topics.clear();
        await db.intelligenceMetadata.clear();
        await db.discoveries.clear();
        await db.discoveryRunMetadata.clear();
        const sync = await db.syncState.get('primary');
        if (sync) {
          await db.syncState.put({
            ...sync,
            totalImported: 0,
            totalProcessed: 0,
            lastSuccessfulSyncTimestamp: Date.now(),
          });
        }
      }
    );
    return { deletedCount: count };
  }

  const urls = removed.urls ?? [];
  if (urls.length === 0) return { deletedCount: 0 };

  const normalizedTargets = new Set<string>();
  for (const raw of urls) {
    normalizedTargets.add(raw);
    const res = processAndFilterUrl(raw, []);
    if (res.accepted) {
      normalizedTargets.add(res.normalizedUrl);
    }
  }

  const targets = Array.from(normalizedTargets);
  const matchingVisits = await db.visits
    .where('normalizedUrl')
    .anyOf(targets)
    .toArray();

  if (matchingVisits.length === 0) {
    return { deletedCount: 0 };
  }

  const idsToDelete: number[] = [];
  const visitKeysToDelete: string[] = [];
  const affectedDomains = new Set<string>();
  const affectedDates = new Set<string>();

  for (const v of matchingVisits) {
    if (v.id !== undefined) idsToDelete.push(v.id);
    visitKeysToDelete.push(v.visitKey);
    affectedDomains.add(v.domain);
    affectedDates.add(toLocalDateKey(v.visitTime));
  }

  await db.visits.bulkDelete(idsToDelete);
  if (visitKeysToDelete.length > 0) {
    await db.pageTopics.where('visitKey').anyOf(visitKeysToDelete).delete();
    await syncTopicCatalogCountsFromPageTopics();
  }
  await recalculateDomains(Array.from(affectedDomains));
  await recalculateDailyStatsForDates(Array.from(affectedDates));
  invalidateMemorySearchCache();

  return { deletedCount: idsToDelete.length };
}
