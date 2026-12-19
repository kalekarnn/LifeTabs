import { toLocalDateKey } from '../../utils/url';
import type {
  ExplorationDay,
  ExplorationIntensity,
  SavedMemory,
  StreakSummary,
  Visit,
} from './journey.types';

export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addLocalDays(dateKey: string, deltaDays: number): string {
  const d = parseLocalDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateKey(d.getTime());
}

export function diffLocalDays(laterKey: string, earlierKey: string): number {
  const a = parseLocalDateKey(laterKey);
  const b = parseLocalDateKey(earlierKey);
  return Math.round((a.getTime() - b.getTime()) / (24 * 60 * 60 * 1000));
}

export function enumerateLocalDateKeys(startKey: string, endKey: string): string[] {
  if (startKey > endKey) return [];
  const keys: string[] = [];
  let cursor = startKey;
  let guard = 0;
  while (cursor <= endKey && guard < 2000) {
    keys.push(cursor);
    cursor = addLocalDays(cursor, 1);
    guard += 1;
  }
  return keys;
}

export function getLocalWeekStartKey(dateKey: string): string {
  const d = parseLocalDateKey(dateKey);
  const dayOfWeek = d.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  return addLocalDays(dateKey, diffToMonday);
}

export function getLocalMonthKey(dateKey: string): string {
  return dateKey.slice(0, 7); // YYYY-MM
}

export function formatShortDateLabel(dateKey: string): string {
  return parseLocalDateKey(dateKey).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map((n) => Number.parseInt(n, 10));
  return new Date(y, (m || 1) - 1, 15, 12, 0, 0, 0).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

export interface VisitFilterContext {
  excludedDomains: string[];
  includeImported: boolean;
  importedCutoffTimestamp?: number;
  journeyResetAt?: number;
}

export function isVisitImported(
  visit: Visit,
  importedCutoffTimestamp?: number
): boolean {
  if (visit.isImported === true) return true;
  if (visit.isImported === false) return false;
  if (importedCutoffTimestamp && importedCutoffTimestamp > 0) {
    return visit.visitTime <= importedCutoffTimestamp;
  }
  return false;
}

export function filterEligibleJourneyVisits(
  visits: Visit[],
  ctx: VisitFilterContext
): {
  eligible: Visit[];
  excludedImportedCount: number;
} {
  const excludedSet = new Set(ctx.excludedDomains.map((d) => d.trim().toLowerCase()));
  const eligible: Visit[] = [];
  let excludedImportedCount = 0;

  for (const v of visits) {
    if (v.isExcluded) continue;
    if (excludedSet.has(v.domain.toLowerCase())) continue;
    if (ctx.journeyResetAt && ctx.journeyResetAt > 0 && v.visitTime < ctx.journeyResetAt) {
      continue;
    }
    if (!ctx.includeImported && isVisitImported(v, ctx.importedCutoffTimestamp)) {
      excludedImportedCount += 1;
      continue;
    }
    eligible.push(v);
  }

  return { eligible, excludedImportedCount };
}

function computeExplorationScore(params: {
  qualifying: boolean;
  uniqueTopicsCount: number;
  newTopicsCount: number;
  categoriesExploredCount: number;
  savedMemoriesCount: number;
  meaningfulPagesCount: number;
}): ExplorationIntensity {
  if (!params.qualifying) return 0;

  const weighted =
    params.uniqueTopicsCount * 1.0 +
    params.newTopicsCount * 1.5 +
    params.categoriesExploredCount * 0.75 +
    params.savedMemoriesCount * 2.0 +
    Math.min(params.meaningfulPagesCount, 6) * 0.25;

  if (weighted >= 8.5) return 4;
  if (weighted >= 5.5) return 3;
  if (weighted >= 3.0) return 2;
  return 1;
}

/**
 * Computes per-day exploration metrics from eligible visits and saved memories.
 * Rewards topic depth, new topic discovery, category diversity, and saved knowledge—
 * never raw browsing volume or open tab duration.
 */
export function buildExplorationDays(options: {
  visits: Visit[];
  savedMemories: SavedMemory[];
  excludedDomains: string[];
  includeImportedInStreaks: boolean;
  importedCutoffTimestamp?: number;
  journeyResetAt?: number;
  nowMs?: number;
}): {
  days: ExplorationDay[];
  firstSeenTopicDate: Map<string, string>;
  excludedImportedCount: number;
} {
  const nowMs = options.nowMs ?? Date.now();
  const excludedSet = new Set(options.excludedDomains.map((d) => d.trim().toLowerCase()));
  const { eligible, excludedImportedCount } = filterEligibleJourneyVisits(options.visits, {
    excludedDomains: options.excludedDomains,
    includeImported: options.includeImportedInStreaks,
    importedCutoffTimestamp: options.importedCutoffTimestamp,
    journeyResetAt: options.journeyResetAt,
  });

  const sortedVisits = [...eligible].sort((a, b) => a.visitTime - b.visitTime);
  const activeMemories = options.savedMemories.filter((m) => {
    if (m.deletedAt) return false;
    if (excludedSet.has(m.domain.toLowerCase())) return false;
    if (options.journeyResetAt && options.journeyResetAt > 0 && m.savedAt < options.journeyResetAt) {
      return false;
    }
    return true;
  });

  interface DayBucket {
    dateKey: string;
    topicIds: Set<string>;
    newTopicIds: Set<string>;
    categoryIds: Set<string>;
    meaningfulUrls: Set<string>;
    savedMemoriesCount: number;
    hasNonImportedVisit: boolean;
    hasImportedVisit: boolean;
  }

  const buckets = new Map<string, DayBucket>();
  const firstSeenTopicDate = new Map<string, string>();

  const ensureBucket = (dateKey: string): DayBucket => {
    let bucket = buckets.get(dateKey);
    if (!bucket) {
      bucket = {
        dateKey,
        topicIds: new Set(),
        newTopicIds: new Set(),
        categoryIds: new Set(),
        meaningfulUrls: new Set(),
        savedMemoriesCount: 0,
        hasNonImportedVisit: false,
        hasImportedVisit: false,
      };
      buckets.set(dateKey, bucket);
    }
    return bucket;
  };

  for (const visit of sortedVisits) {
    const dateKey = toLocalDateKey(visit.visitTime);
    const bucket = ensureBucket(dateKey);

    const imported = isVisitImported(visit, options.importedCutoffTimestamp);
    if (imported) {
      bucket.hasImportedVisit = true;
    } else {
      bucket.hasNonImportedVisit = true;
    }

    const topicIds = visit.topicIds ?? [];
    for (const tid of topicIds) {
      bucket.topicIds.add(tid);
      if (!firstSeenTopicDate.has(tid)) {
        firstSeenTopicDate.set(tid, dateKey);
        bucket.newTopicIds.add(tid);
      }
    }

    if (visit.categoryId && visit.categoryId !== 'other') {
      bucket.categoryIds.add(visit.categoryId);
    }

    if (topicIds.length > 0 || (visit.categoryId && visit.categoryId !== 'other')) {
      bucket.meaningfulUrls.add(visit.normalizedUrl);
    }
  }

  for (const mem of activeMemories) {
    const dateKey = toLocalDateKey(mem.savedAt);
    const bucket = ensureBucket(dateKey);
    bucket.hasNonImportedVisit = true;
    bucket.savedMemoriesCount += 1;
    if (mem.categoryId && mem.categoryId !== 'other') {
      bucket.categoryIds.add(mem.categoryId);
    }
    for (const tid of mem.topicIds ?? []) {
      bucket.topicIds.add(tid);
      if (!firstSeenTopicDate.has(tid)) {
        firstSeenTopicDate.set(tid, dateKey);
        bucket.newTopicIds.add(tid);
      }
    }
  }

  const days: ExplorationDay[] = Array.from(buckets.values())
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .map((b) => {
      const uniqueTopicsCount = b.topicIds.size;
      const newTopicsCount = b.newTopicIds.size;
      const categoriesExploredCount = b.categoryIds.size;
      const savedMemoriesCount = b.savedMemoriesCount;
      const meaningfulPagesCount = b.meaningfulUrls.size;

      // Qualifying activity rule: rewards topic depth, discovery, category diversity, or saved knowledge.
      // Never rewards raw repeated visits to a single uncategorized page.
      const qualifyingActivity =
        (uniqueTopicsCount >= 1 && meaningfulPagesCount >= 2) ||
        newTopicsCount >= 1 ||
        savedMemoriesCount >= 1 ||
        (categoriesExploredCount >= 2 && meaningfulPagesCount >= 2) ||
        uniqueTopicsCount >= 2;

      const explorationScore = computeExplorationScore({
        qualifying: qualifyingActivity,
        uniqueTopicsCount,
        newTopicsCount,
        categoriesExploredCount,
        savedMemoriesCount,
        meaningfulPagesCount,
      });

      return {
        dateKey: b.dateKey,
        qualifyingActivity,
        explorationScore,
        uniqueTopicsCount,
        newTopicsCount,
        categoriesExploredCount,
        savedMemoriesCount,
        meaningfulPagesCount,
        importedOnly: b.hasImportedVisit && !b.hasNonImportedVisit,
        topicIds: Array.from(b.topicIds),
        categoryIds: Array.from(b.categoryIds),
        calculatedAt: nowMs,
      };
    });

  return { days, firstSeenTopicDate, excludedImportedCount };
}

export function calculateStreakSummary(
  days: ExplorationDay[],
  options: {
    isPaused: boolean;
    todayKey?: string;
  }
): StreakSummary {
  const todayKey = options.todayKey ?? toLocalDateKey(Date.now());
  const yesterdayKey = addLocalDays(todayKey, -1);

  const qualifyingKeys = days
    .filter((d) => d.qualifyingActivity)
    .map((d) => d.dateKey)
    .sort((a, b) => a.localeCompare(b));

  const qualifyingSet = new Set(qualifyingKeys);

  // Longest consecutive calendar-day streak
  let longestStreak = 0;
  let running = 0;
  let prevKey: string | null = null;
  for (const key of qualifyingKeys) {
    if (prevKey && diffLocalDays(key, prevKey) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) {
      longestStreak = running;
    }
    prevKey = key;
  }

  // Current streak (includes today if qualified, or rests gracefully on yesterday)
  const todayQualified = qualifyingSet.has(todayKey);
  let anchorKey: string | null = null;
  if (todayQualified) {
    anchorKey = todayKey;
  } else if (qualifyingSet.has(yesterdayKey)) {
    anchorKey = yesterdayKey;
  }

  let currentStreak = 0;
  if (anchorKey) {
    let cursor = anchorKey;
    while (qualifyingSet.has(cursor)) {
      currentStreak += 1;
      cursor = addLocalDays(cursor, -1);
    }
  }

  const last7Start = addLocalDays(todayKey, -6);
  const activeDaysLast7 = qualifyingKeys.filter(
    (k) => k >= last7Start && k <= todayKey
  ).length;

  const lastQualifyingDate =
    qualifyingKeys.length > 0 ? qualifyingKeys[qualifyingKeys.length - 1] : null;

  let statusMessage: string;
  if (options.isPaused) {
    statusMessage =
      'Journey tracking is paused — your existing milestones and progress remain safely preserved.';
  } else if (currentStreak > 0 && todayQualified) {
    statusMessage = `${currentStreak}-day exploration streak active today.`;
  } else if (currentStreak > 0) {
    statusMessage = `${currentStreak}-day streak resting — explore a topic or save a memory today to continue.`;
  } else if (longestStreak > 0) {
    statusMessage = `Ready whenever you return — your ${longestStreak}-day personal best stays part of your story.`;
  } else {
    statusMessage =
      'Explore a topic across pages or save a memory to begin your first gentle exploration streak.';
  }

  return {
    currentStreak,
    longestStreak,
    lastQualifyingDate,
    todayQualified,
    activeDaysLast7,
    totalQualifyingDays: qualifyingKeys.length,
    isPaused: options.isPaused,
    statusMessage,
  };
}
