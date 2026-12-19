import { db, ensureSeededCategories, ensureSeededDiscoveryPreferences } from '../../db/schema';
import type {
  DiscoverDashboardData,
  DiscoverFeedSections,
  DiscoverSourceRecords,
  Discovery,
  DiscoveryFeedbackType,
  DiscoveryPreferences,
  ExtensionSettings,
} from './discover.types';
import {
  clearDiscoveryHistoryInDB,
  markDiscoveriesReadInDB,
  recordDiscoveryFeedbackInDB,
} from './discovery-feedback.service';
import { generateDiscoverOutput } from './discovery-generator.service';
import {
  computePreferencesHash,
  DISCOVERY_PROCESSING_VERSION,
  evaluateDiscoverySchedule,
  pruneExpiredDiscoveriesInDB,
} from './discovery-scheduler.service';

const DAY_MS = 24 * 60 * 60 * 1000;

function mergePreferencesWithExtensionSettings(
  prefs: DiscoveryPreferences,
  settings?: ExtensionSettings
): DiscoveryPreferences {
  if (!settings) return prefs;
  const mergedExcluded = Array.from(
    new Set([
      ...(prefs.excludedDomains ?? []).map((d) => d.trim().toLowerCase()),
      ...(settings.excludedDomains ?? []).map((d) => d.trim().toLowerCase()),
    ].filter(Boolean))
  );
  return {
    ...prefs,
    excludedDomains: mergedExcluded,
  };
}

function partitionSavedFeed(discoveries: Discovery[]): DiscoverFeedSections {
  const todayIds = new Set<string>();
  const today: Discovery[] = [];
  const trending: Discovery[] = [];
  const newDiscoveries: Discovery[] = [];
  const rediscover: Discovery[] = [];
  const connected: Discovery[] = [];
  const weeklyHighlights: Discovery[] = [];

  for (const d of discoveries) {
    if (d.type === 'WEEKLY_HIGHLIGHT' || d.type === 'MONTHLY_HIGHLIGHT') {
      weeklyHighlights.push(d);
    } else if (d.type === 'TRENDING_TOPIC' || d.type === 'INTEREST_SHIFT') {
      trending.push(d);
    } else if (d.type === 'NEW_TOPIC' || d.type === 'CATEGORY_EXPLORATION') {
      newDiscoveries.push(d);
    } else if (d.type === 'REDISCOVER_PAGE' || d.type === 'REDISCOVER_MEMORY') {
      rediscover.push(d);
    } else if (d.type === 'CONNECTED_INTERESTS' || d.type === 'RECURRING_INTEREST') {
      connected.push(d);
    }
  }

  const diversityCards = discoveries.filter((d) => d.type === 'TOPIC_DIVERSITY');
  const pool = [
    ...trending.slice(0, 2),
    ...newDiscoveries.slice(0, 1),
    ...rediscover.slice(0, 1),
    ...connected.slice(0, 1),
    ...diversityCards.slice(0, 1),
  ].sort((a, b) => b.relevanceScore - a.relevanceScore);

  for (const item of pool) {
    if (today.length >= 4) break;
    if (!todayIds.has(item.id)) {
      todayIds.add(item.id);
      today.push(item);
    }
  }

  return {
    today,
    trending,
    newDiscoveries,
    rediscover,
    connected,
    weeklyHighlights,
  };
}

/**
 * Pure computation entrypoint shared with PreviewBrowserDataProvider and Vitest unit tests.
 */
export function buildDiscoverDashboardFromRecords(
  source: DiscoverSourceRecords,
  options?: { isCooldownSkipped?: boolean; lastGeneratedAt?: number }
): DiscoverDashboardData {
  const nowMs = source.nowMs ?? Date.now();
  const output = generateDiscoverOutput(source);
  const unreadCount = output.active.filter((d) => d.status === 'unread').length;

  return {
    preferences: source.preferences,
    discoveries: output.active,
    dismissedDiscoveries: output.dismissed,
    sections: output.sections,
    weeklyReports: output.weeklyReports,
    monthlyReports: output.monthlyReports,
    unreadCount,
    totalGeneratedCount: output.active.length + output.dismissed.length,
    hasAnyHistory:
      source.visits.length > 0 || source.savedMemories.some((m) => !m.deletedAt),
    insufficientData: output.insufficientData,
    lastGeneratedAt: options?.lastGeneratedAt ?? nowMs,
    isCooldownSkipped: options?.isCooldownSkipped ?? false,
  };
}

/**
 * Loads Discover dashboard from IndexedDB with incremental processing and fast cached reads.
 * Bounds history scans to recent 365 days in indexed visitTime order so 50,000+ visits stay fast.
 */
export async function getDiscoverDashboardFromDB(options?: {
  settings?: ExtensionSettings;
  forceRefresh?: boolean;
  nowMs?: number;
}): Promise<DiscoverDashboardData> {
  const nowMs = options?.nowMs ?? Date.now();
  await ensureSeededCategories();
  const rawPrefs = await ensureSeededDiscoveryPreferences();
  const preferences = mergePreferencesWithExtensionSettings(rawPrefs, options?.settings);

  const [
    latestVisit,
    visitCount,
    savedMemories,
    metadata,
    existingDiscoveries,
    feedbackRecords,
  ] = await Promise.all([
    db.visits.orderBy('visitTime').last(),
    db.visits.count(),
    db.savedMemories.toArray(),
    db.discoveryRunMetadata.get('primary'),
    db.discoveries.toArray(),
    db.discoveryFeedback.toArray(),
  ]);

  const latestMemoryAt = savedMemories.reduce(
    (max, m) => Math.max(max, m.updatedAt || m.savedAt),
    0
  );

  const decision = evaluateDiscoverySchedule({
    metadata,
    preferences,
    latestVisitTime: latestVisit?.visitTime ?? 0,
    visitCount,
    latestMemoryAt,
    forceRefresh: options?.forceRefresh,
    nowMs,
  });

  // Stream bounded 365-day window once when needed for reports or fresh discovery generation
  const cutoff365 = nowMs - 365 * DAY_MS;
  const [
    recentVisits,
    recentPageTopics,
    topicsCatalog,
    domainsCatalog,
    categories,
    categoryOverrides,
    topicOverrides,
    milestones,
  ] = await Promise.all([
    db.visits.where('visitTime').aboveOrEqual(cutoff365).toArray(),
    db.pageTopics.where('visitTime').aboveOrEqual(cutoff365).toArray(),
    db.topics.toArray(),
    db.domains.toArray(),
    db.categories.toArray(),
    db.categoryOverrides.toArray(),
    db.topicOverrides.toArray(),
    db.journeyMilestones.toArray(),
  ]);

  if (!decision.shouldRun && existingDiscoveries.length > 0 && preferences.enabled) {
    // Fast cached path for Discoveries feed + always-fresh report summaries
    const reportsOnly = generateDiscoverOutput({
      visits: recentVisits,
      pageTopics: recentPageTopics,
      topicsCatalog,
      domainsCatalog,
      categories,
      categoryOverrides,
      topicOverrides,
      savedMemories,
      milestones,
      feedbackRecords,
      existingDiscoveries,
      preferences,
      nowMs,
    });

    const activeCached = existingDiscoveries
      .filter((d) => d.status !== 'dismissed' && d.expiresAt >= nowMs)
      .sort((a, b) => b.relevanceScore - a.relevanceScore);
    const dismissedCached = existingDiscoveries
      .filter((d) => d.status === 'dismissed')
      .sort((a, b) => b.updatedAt - a.updatedAt);

    return {
      preferences,
      discoveries: activeCached,
      dismissedDiscoveries: dismissedCached,
      sections: partitionSavedFeed(activeCached),
      weeklyReports: reportsOnly.weeklyReports,
      monthlyReports: reportsOnly.monthlyReports,
      unreadCount: activeCached.filter((d) => d.status === 'unread').length,
      totalGeneratedCount: existingDiscoveries.length,
      hasAnyHistory: visitCount > 0 || savedMemories.some((m) => !m.deletedAt),
      insufficientData: reportsOnly.insufficientData,
      lastGeneratedAt: metadata?.lastRunAt ?? nowMs,
      isCooldownSkipped: decision.isCooldownSkipped,
    };
  }

  const computed = buildDiscoverDashboardFromRecords(
    {
      visits: recentVisits,
      pageTopics: recentPageTopics,
      topicsCatalog,
      domainsCatalog,
      categories,
      categoryOverrides,
      topicOverrides,
      savedMemories,
      milestones,
      feedbackRecords,
      existingDiscoveries,
      preferences,
      nowMs,
    },
    { isCooldownSkipped: decision.isCooldownSkipped, lastGeneratedAt: nowMs }
  );

  // Persist generated discoveries idempotently (preserving dismissed/read status) and update checkpoint
  const toPersist = [...computed.discoveries, ...computed.dismissedDiscoveries];
  await db.transaction(
    'rw',
    [db.discoveries, db.discoveryRunMetadata],
    async () => {
      if (toPersist.length > 0) {
        await db.discoveries.bulkPut(toPersist);
      }
      await db.discoveryRunMetadata.put({
        id: 'primary',
        lastRunAt: nowMs,
        lastProcessedVisitTime: latestVisit?.visitTime ?? 0,
        lastProcessedMemoryAt: latestMemoryAt,
        processedVisitCount: visitCount,
        preferencesHash: computePreferencesHash(preferences),
        processingVersion: DISCOVERY_PROCESSING_VERSION,
        status: 'completed',
        lastError: null,
      });
    }
  );

  await pruneExpiredDiscoveriesInDB(nowMs);

  return computed;
}

export async function getDiscoveryPreferencesFromDB(): Promise<DiscoveryPreferences> {
  return ensureSeededDiscoveryPreferences();
}

export async function updateDiscoveryPreferencesInDB(
  partial: Partial<DiscoveryPreferences>
): Promise<DiscoveryPreferences> {
  const current = await ensureSeededDiscoveryPreferences();
  const next: DiscoveryPreferences = {
    ...current,
    ...partial,
    id: 'primary',
    updatedAt: Date.now(),
  };
  await db.discoveryPreferences.put(next);
  return next;
}

export async function submitDiscoveryFeedbackAndReRankInDB(options: {
  discoveryId: string;
  feedbackType: DiscoveryFeedbackType;
  settings?: ExtensionSettings;
}): Promise<DiscoverDashboardData> {
  await recordDiscoveryFeedbackInDB(options.discoveryId, options.feedbackType);
  return getDiscoverDashboardFromDB({
    settings: options.settings,
    forceRefresh: true,
  });
}

export async function markDiscoveriesReadAndSyncInDB(
  discoveryIds: string[]
): Promise<void> {
  await markDiscoveriesReadInDB(discoveryIds);
}

export async function clearDiscoverHistoryFromDB(
  settings?: ExtensionSettings
): Promise<DiscoverDashboardData> {
  await clearDiscoveryHistoryInDB();
  return getDiscoverDashboardFromDB({ settings, forceRefresh: true });
}
