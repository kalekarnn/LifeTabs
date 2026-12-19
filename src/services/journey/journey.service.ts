import { db, INITIAL_CATEGORIES } from '../../db/schema';
import type { ExtensionSettings } from '../../types/lifetabs';
import { toLocalDateKey } from '../../utils/url';
import { ACHIEVEMENT_CATALOG } from './achievement-rules.service';
import { computeAchievementSignals, evaluateAchievements } from './achievement.service';
import {
  buildJourneyInsights,
  buildProgressTrend,
  buildWeeklyAndMonthlySummaries,
} from './journey-analytics.service';
import { buildJourneyTimelineEvents } from './journey-timeline.service';
import type {
  JourneyDashboardData,
  JourneyMetadataRecord,
  JourneyProgressPeriod,
  SavedMemory,
  Topic,
  UserAchievement,
  Visit,
} from './journey.types';
import { buildJourneyMilestones } from './milestone.service';
import {
  buildExplorationDays,
  calculateStreakSummary,
  filterEligibleJourneyVisits,
} from './streak.service';

export async function ensureSeededAchievementDefinitions(): Promise<void> {
  const existing = await db.achievementDefinitions.toArray();
  const existingMap = new Map(existing.map((a) => [a.id, a]));
  const missingOrUpdated = ACHIEVEMENT_CATALOG.filter((def) => {
    const cur = existingMap.get(def.id);
    return (
      !cur ||
      cur.title !== def.title ||
      cur.threshold !== def.threshold ||
      cur.conditionText !== def.conditionText
    );
  });
  if (missingOrUpdated.length > 0) {
    await db.achievementDefinitions.bulkPut(missingOrUpdated);
  }
}

export interface JourneyCalculationInputs {
  visits: Visit[];
  savedMemories: SavedMemory[];
  topicsCatalog: Topic[];
  existingUserAchievements?: Map<string, UserAchievement>;
  settings: Pick<
    ExtensionSettings,
    | 'excludedDomains'
    | 'journeyPaused'
    | 'journeyNotificationsEnabled'
    | 'includeImportedHistoryInJourney'
    | 'includeImportedHistoryInStreaks'
  >;
  importedCutoffTimestamp?: number;
  journeyResetAt?: number;
  progressPeriod?: JourneyProgressPeriod;
  preserveExistingUnlocks?: boolean;
  nowMs?: number;
}

/**
 * Pure Journey calculation pipeline shared between Dexie IndexedDB and PreviewBrowserDataProvider.
 */
export function buildJourneyDashboardFromRecords(
  input: JourneyCalculationInputs
): JourneyDashboardData & {
  userAchievementsToPersist: UserAchievement[];
} {
  const nowMs = input.nowMs ?? Date.now();
  const todayKey = toLocalDateKey(nowMs);
  const progressPeriod = input.progressPeriod ?? '30d';
  const categoryNames = new Map(INITIAL_CATEGORIES.map((c) => [c.id, c.name]));
  const excludedSet = new Set(input.settings.excludedDomains.map((d) => d.trim().toLowerCase()));

  const nonExcludedAllVisits = input.visits.filter(
    (v) => !v.isExcluded && !excludedSet.has(v.domain.toLowerCase())
  );

  const earliestCapturedDateKey =
    nonExcludedAllVisits.length > 0
      ? toLocalDateKey(
          nonExcludedAllVisits.reduce(
            (min, v) => Math.min(min, v.visitTime),
            nonExcludedAllVisits[0].visitTime
          )
        )
      : null;

  const { days: explorationDays, firstSeenTopicDate, excludedImportedCount: streakExcludedImported } =
    buildExplorationDays({
      visits: input.visits,
      savedMemories: input.savedMemories,
      excludedDomains: input.settings.excludedDomains,
      includeImportedInStreaks: input.settings.includeImportedHistoryInStreaks,
      importedCutoffTimestamp: input.importedCutoffTimestamp,
      journeyResetAt: input.journeyResetAt,
      nowMs,
    });

  const { excludedImportedCount: journeyExcludedImported, eligible: eligibleJourneyVisits } =
    filterEligibleJourneyVisits(input.visits, {
      excludedDomains: input.settings.excludedDomains,
      includeImported: input.settings.includeImportedHistoryInJourney,
      importedCutoffTimestamp: input.importedCutoffTimestamp,
      journeyResetAt: input.journeyResetAt,
    });

  // Also compute journey exploration days using includeImportedHistoryInJourney for progress/insights when streaks differ
  const journeyDaysResult =
    input.settings.includeImportedHistoryInJourney === input.settings.includeImportedHistoryInStreaks
      ? { days: explorationDays, firstSeenTopicDate }
      : buildExplorationDays({
          visits: input.visits,
          savedMemories: input.savedMemories,
          excludedDomains: input.settings.excludedDomains,
          includeImportedInStreaks: input.settings.includeImportedHistoryInJourney,
          importedCutoffTimestamp: input.importedCutoffTimestamp,
          journeyResetAt: input.journeyResetAt,
          nowMs,
        });

  const streak = calculateStreakSummary(explorationDays, {
    isPaused: input.settings.journeyPaused,
    todayKey,
  });

  const signals = computeAchievementSignals({
    visits: input.visits,
    savedMemories: input.savedMemories,
    explorationDays: journeyDaysResult.days,
    streak,
    excludedDomains: input.settings.excludedDomains,
    includeImportedInJourney: input.settings.includeImportedHistoryInJourney,
    importedCutoffTimestamp: input.importedCutoffTimestamp,
    journeyResetAt: input.journeyResetAt,
  });

  const { userAchievements, viewItems, newlyUnlocked } = evaluateAchievements({
    signals,
    existingRecords: input.existingUserAchievements ?? new Map(),
    definitions: ACHIEVEMENT_CATALOG,
    preserveExistingUnlocks: input.preserveExistingUnlocks ?? true,
    nowMs,
  });

  const milestones = buildJourneyMilestones({
    visits: input.visits,
    savedMemories: input.savedMemories,
    explorationDays: journeyDaysResult.days,
    topicsCatalog: input.topicsCatalog,
    categoryNames,
    excludedDomains: input.settings.excludedDomains,
    includeImportedInJourney: input.settings.includeImportedHistoryInJourney,
    importedCutoffTimestamp: input.importedCutoffTimestamp,
    journeyResetAt: input.journeyResetAt,
  });

  const timelineEvents = buildJourneyTimelineEvents({
    visits: input.visits,
    savedMemories: input.savedMemories,
    topicsCatalog: input.topicsCatalog,
    categoryNames,
    milestones,
    achievements: viewItems,
    excludedDomains: input.settings.excludedDomains,
    includeImportedInJourney: input.settings.includeImportedHistoryInJourney,
    importedCutoffTimestamp: input.importedCutoffTimestamp,
    journeyResetAt: input.journeyResetAt,
    nowMs,
  });

  const progressTrend = buildProgressTrend({
    days: journeyDaysResult.days,
    period: progressPeriod,
    todayKey,
  });

  const { weeklySummaries, monthlySummaries } = buildWeeklyAndMonthlySummaries({
    days: journeyDaysResult.days,
    visits: input.visits,
    savedMemories: input.savedMemories,
    topicsCatalog: input.topicsCatalog,
    excludedDomains: input.settings.excludedDomains,
    includeImportedInJourney: input.settings.includeImportedHistoryInJourney,
    importedCutoffTimestamp: input.importedCutoffTimestamp,
    journeyResetAt: input.journeyResetAt,
    todayKey,
  });

  const currentWeekKey = weeklySummaries[0]?.periodKey;
  const newTopicsThisPeriod =
    progressPeriod === '7d'
      ? weeklySummaries[0]?.newTopicsDiscovered ?? 0
      : journeyDaysResult.days
          .filter((d) => {
            if (progressPeriod === 'all') return true;
            const daysBack = progressPeriod === '30d' ? 29 : 89;
            const start = progressTrend[0]?.dateKey ?? todayKey;
            return d.dateKey >= start && daysBack > 0;
          })
          .reduce((sum, d) => sum + d.newTopicsCount, 0);

  const topicReturnEventsCount = timelineEvents.filter((e) => e.eventType === 'topic_return').length;

  const insights = buildJourneyInsights({
    days: journeyDaysResult.days,
    streak,
    weeklySummaries: currentWeekKey ? weeklySummaries : [],
    topicsExploredCount: signals.topicsExploredCount,
    categoriesExploredCount: signals.categoryDiversityCount,
    savedMemoriesCount: signals.savedMemoriesCount,
    pinnedMemoriesCount: signals.pinnedMemoriesCount,
    topicReturnEventsCount,
  });

  const unlockedCount = viewItems.filter((a) => a.status === 'unlocked').length;

  return {
    overview: {
      currentStreak: streak.currentStreak,
      longestStreak: streak.longestStreak,
      topicsExploredCount: signals.topicsExploredCount,
      newTopicsDiscoveredCount: newTopicsThisPeriod,
      categoriesExploredCount: signals.categoryDiversityCount,
      savedMemoriesCount: signals.savedMemoriesCount,
      achievementsUnlockedCount: unlockedCount,
      achievementsTotalCount: viewItems.length,
      milestonesCount: milestones.length,
    },
    streak,
    calendarDays: explorationDays,
    earliestCapturedDateKey,
    progressPeriod,
    progressTrend,
    weeklySummaries,
    monthlySummaries,
    achievements: viewItems,
    newlyUnlockedAchievements: input.settings.journeyNotificationsEnabled ? newlyUnlocked : [],
    milestones,
    timelineEvents,
    insights,
    hasAnyHistory:
      eligibleJourneyVisits.length > 0 ||
      input.savedMemories.some((m) => !m.deletedAt && !excludedSet.has(m.domain.toLowerCase())),
    hasImportedOnlyExcluded:
      eligibleJourneyVisits.length === 0 &&
      (journeyExcludedImported > 0 || streakExcludedImported > 0),
    importedVisitsExcludedCount: Math.max(journeyExcludedImported, streakExcludedImported),
    isPaused: input.settings.journeyPaused,
    notificationsEnabled: input.settings.journeyNotificationsEnabled,
    includeImportedInJourney: input.settings.includeImportedHistoryInJourney,
    includeImportedInStreaks: input.settings.includeImportedHistoryInStreaks,
    lastResetAt: input.journeyResetAt ?? 0,
    calculatedAt: nowMs,
    userAchievementsToPersist: userAchievements,
  };
}

/**
 * Streams visits in lightweight projections via Dexie cursor without loading unbounded
 * raw visit payloads, computes & persists Phase 7 tables atomically, and returns the dashboard view.
 */
export async function getJourneyDashboardFromDB(options: {
  settings: ExtensionSettings;
  progressPeriod?: JourneyProgressPeriod;
  forceRebuild?: boolean;
  nowMs?: number;
}): Promise<JourneyDashboardData> {
  await ensureSeededAchievementDefinitions();

  const nowMs = options.nowMs ?? Date.now();
  const [meta, syncState, existingUserAchievementsArr, topicsCatalog, savedMemories] =
    await Promise.all([
      db.journeyMetadata.get('primary'),
      db.syncState.get('primary'),
      db.userAchievements.toArray(),
      db.topics.toArray(),
      db.savedMemories.toArray(),
    ]);

  const settingsChanged =
    meta !== undefined &&
    (meta.includeImportedInJourney !== options.settings.includeImportedHistoryInJourney ||
      meta.includeImportedInStreaks !== options.settings.includeImportedHistoryInStreaks);

  // Stream visits with bounded projection for memory safety even at 50,000+ records
  const visitsLite: Visit[] = [];
  let maxVisitTime = 0;
  await db.visits.orderBy('visitTime').each((v) => {
    if (v.visitTime > maxVisitTime) maxVisitTime = v.visitTime;
    visitsLite.push({
      id: v.id,
      visitKey: v.visitKey,
      url: v.url,
      normalizedUrl: v.normalizedUrl,
      domain: v.domain,
      title: v.title,
      visitTime: v.visitTime,
      transitionType: v.transitionType,
      categoryId: v.categoryId,
      topicIds: v.topicIds ?? [],
      isExcluded: Boolean(v.isExcluded),
      isImported: v.isImported,
    });
  });

  // If journey is paused and metadata already exists, return snapshot without advancing unlocks
  if (options.settings.journeyPaused && meta && !options.forceRebuild && !settingsChanged) {
    const existingMap = new Map(existingUserAchievementsArr.map((u) => [u.achievementId, u]));
    const computed = buildJourneyDashboardFromRecords({
      visits: visitsLite,
      savedMemories,
      topicsCatalog,
      existingUserAchievements: existingMap,
      settings: options.settings,
      importedCutoffTimestamp: syncState?.initialImportComplete ? syncState.lastImportedDate : 0,
      journeyResetAt: meta.journeyResetAt,
      progressPeriod: options.progressPeriod,
      preserveExistingUnlocks: true,
      nowMs,
    });
    // Preserve frozen stored achievements while paused
    const storedViewItems = ACHIEVEMENT_CATALOG.map((def) => {
      const stored = existingMap.get(def.id);
      const progress = stored?.progress ?? 0;
      const target = stored?.target ?? def.threshold;
      const status = stored?.status ?? 'locked';
      return {
        definition: def,
        progress,
        target,
        percent: target > 0 ? Math.min(100, Math.round((progress / target) * 100)) : 0,
        status,
        unlockedAt: stored?.unlockedAt ?? null,
        notificationSeen: stored?.notificationSeen ?? false,
      };
    });
    return {
      ...computed,
      achievements: storedViewItems,
      newlyUnlockedAchievements: [],
      overview: {
        ...computed.overview,
        achievementsUnlockedCount: storedViewItems.filter((a) => a.status === 'unlocked').length,
      },
    };
  }

  const preserveUnlocks = !settingsChanged && !options.forceRebuild;
  const existingMap = preserveUnlocks
    ? new Map(existingUserAchievementsArr.map((u) => [u.achievementId, u]))
    : new Map(
        existingUserAchievementsArr.map((u) => [
          u.achievementId,
          { ...u, status: 'locked' as const, unlockedAt: null },
        ])
      );

  const result = buildJourneyDashboardFromRecords({
    visits: visitsLite,
    savedMemories,
    topicsCatalog,
    existingUserAchievements: existingMap,
    settings: options.settings,
    importedCutoffTimestamp: syncState?.initialImportComplete ? syncState.lastImportedDate : 0,
    journeyResetAt: meta?.journeyResetAt ?? 0,
    progressPeriod: options.progressPeriod,
    preserveExistingUnlocks: preserveUnlocks,
    nowMs,
  });

  const latestMemoryAt = savedMemories.reduce((m, s) => Math.max(m, s.updatedAt), 0);
  const nextMeta: JourneyMetadataRecord = {
    id: 'primary',
    lastProcessedVisitTime: maxVisitTime,
    lastProcessedMemoryAt: latestMemoryAt,
    processedVisitCount: visitsLite.length,
    journeyResetAt: meta?.journeyResetAt ?? 0,
    includeImportedInJourney: options.settings.includeImportedHistoryInJourney,
    includeImportedInStreaks: options.settings.includeImportedHistoryInStreaks,
    updatedAt: nowMs,
  };

  await db.transaction(
    'rw',
    [
      db.userAchievements,
      db.explorationDays,
      db.journeyMilestones,
      db.journeyEvents,
      db.journeyMetadata,
    ],
    async () => {
      await db.userAchievements.bulkPut(result.userAchievementsToPersist);

      await db.explorationDays.clear();
      if (result.calendarDays.length > 0) {
        await db.explorationDays.bulkPut(result.calendarDays);
      }

      await db.journeyMilestones.clear();
      if (result.milestones.length > 0) {
        await db.journeyMilestones.bulkPut(result.milestones);
      }

      await db.journeyEvents.clear();
      if (result.timelineEvents.length > 0) {
        await db.journeyEvents.bulkPut(result.timelineEvents);
      }

      await db.journeyMetadata.put(nextMeta);
    }
  );

  const { userAchievementsToPersist: _ignored, ...dashboardData } = result;
  return dashboardData;
}

export async function acknowledgeAchievementNotificationsInDB(
  achievementIds: string[]
): Promise<void> {
  if (achievementIds.length === 0) return;
  const now = Date.now();
  await db.transaction('rw', db.userAchievements, async () => {
    for (const id of achievementIds) {
      await db.userAchievements.update(id, {
        notificationSeen: true,
        updatedAt: now,
      });
    }
  });
}

/**
 * Non-destructive reset: clears ONLY Phase 7 Journey progress tables and records
 * `journeyResetAt = Date.now()` so browsing history, domains, topics, and saved memories
 * are 100% preserved.
 */
export async function resetJourneyStatsInDB(
  settings: Pick<
    ExtensionSettings,
    'includeImportedHistoryInJourney' | 'includeImportedHistoryInStreaks'
  >
): Promise<void> {
  const now = Date.now();
  await db.transaction(
    'rw',
    [
      db.userAchievements,
      db.journeyEvents,
      db.explorationDays,
      db.journeyMilestones,
      db.journeyMetadata,
    ],
    async () => {
      await db.userAchievements.clear();
      await db.journeyEvents.clear();
      await db.explorationDays.clear();
      await db.journeyMilestones.clear();
      await db.journeyMetadata.put({
        id: 'primary',
        lastProcessedVisitTime: now,
        lastProcessedMemoryAt: now,
        processedVisitCount: 0,
        journeyResetAt: now,
        includeImportedInJourney: settings.includeImportedHistoryInJourney,
        includeImportedInStreaks: settings.includeImportedHistoryInStreaks,
        updatedAt: now,
      });
    }
  );
}
