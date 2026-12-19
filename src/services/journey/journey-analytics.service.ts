import { INITIAL_CATEGORIES } from '../../db/schema';
import { toLocalDateKey } from '../../utils/url';
import { computeComparison } from '../analytics/comparison.service';
import type {
  ExplorationDay,
  JourneyInsight,
  JourneyProgressPeriod,
  JourneySummaryPeriod,
  JourneyTrendPoint,
  SavedMemory,
  StreakSummary,
  Topic,
  Visit,
} from './journey.types';
import {
  addLocalDays,
  enumerateLocalDateKeys,
  filterEligibleJourneyVisits,
  formatMonthLabel,
  formatShortDateLabel,
  getLocalMonthKey,
  getLocalWeekStartKey,
  parseLocalDateKey,
} from './streak.service';

export function buildProgressTrend(options: {
  days: ExplorationDay[];
  period: JourneyProgressPeriod;
  todayKey?: string;
}): JourneyTrendPoint[] {
  const todayKey = options.todayKey ?? toLocalDateKey(Date.now());
  const dayMap = new Map(options.days.map((d) => [d.dateKey, d]));

  let startKey: string;
  if (options.period === '7d') {
    startKey = addLocalDays(todayKey, -6);
  } else if (options.period === '30d') {
    startKey = addLocalDays(todayKey, -29);
  } else if (options.period === '90d') {
    startKey = addLocalDays(todayKey, -89);
  } else {
    const earliest = options.days.length > 0 ? options.days[0].dateKey : addLocalDays(todayKey, -29);
    startKey = earliest < todayKey ? earliest : todayKey;
    // Keep chart readable if vault spans > 180 days by clamping window start only when empty
  }

  const keys = enumerateLocalDateKeys(startKey, todayKey);
  return keys.map((dateKey) => {
    const d = dayMap.get(dateKey);
    return {
      dateKey,
      label: formatShortDateLabel(dateKey),
      newTopics: d?.newTopicsCount ?? 0,
      uniqueTopics: d?.uniqueTopicsCount ?? 0,
      categoriesExplored: d?.categoriesExploredCount ?? 0,
      savedMemories: d?.savedMemoriesCount ?? 0,
    };
  });
}

function buildPeriodBucketSummaries(options: {
  kind: 'week' | 'month';
  days: ExplorationDay[];
  visits: Visit[];
  savedMemories: SavedMemory[];
  topicsCatalog: Topic[];
  categoryMap: Map<string, { name: string; color: string }>;
  todayKey: string;
}): JourneySummaryPeriod[] {
  const topicNameMap = new Map(options.topicsCatalog.map((t) => [t.id, t.name]));

  interface PeriodBucket {
    periodKey: string;
    startDateKey: string;
    endDateKey: string;
    qualifyingDays: number;
    newTopicsDiscovered: number;
    topicsSet: Set<string>;
    topicCounts: Map<string, number>;
    categoriesSet: Set<string>;
    categoryCounts: Map<string, number>;
    savedMemories: number;
  }

  const buckets = new Map<string, PeriodBucket>();

  const ensurePeriod = (dateKey: string): PeriodBucket => {
    const periodKey =
      options.kind === 'week' ? getLocalWeekStartKey(dateKey) : getLocalMonthKey(dateKey);
    let existing = buckets.get(periodKey);
    if (!existing) {
      let startDateKey = periodKey;
      let endDateKey = periodKey;
      if (options.kind === 'week') {
        startDateKey = periodKey;
        endDateKey = addLocalDays(periodKey, 6);
      } else {
        const [y, m] = periodKey.split('-').map((n) => Number.parseInt(n, 10));
        const lastDay = new Date(y, m, 0, 12, 0, 0, 0);
        startDateKey = `${periodKey}-01`;
        endDateKey = toLocalDateKey(lastDay.getTime());
      }
      existing = {
        periodKey,
        startDateKey,
        endDateKey,
        qualifyingDays: 0,
        newTopicsDiscovered: 0,
        topicsSet: new Set(),
        topicCounts: new Map(),
        categoriesSet: new Set(),
        categoryCounts: new Map(),
        savedMemories: 0,
      };
      buckets.set(periodKey, existing);
    }
    return existing;
  };

  // Always seed current period so weekly/monthly cards render cleanly
  ensurePeriod(options.todayKey);

  for (const day of options.days) {
    const b = ensurePeriod(day.dateKey);
    if (day.qualifyingActivity) b.qualifyingDays += 1;
    b.newTopicsDiscovered += day.newTopicsCount;
    b.savedMemories += day.savedMemoriesCount;
    for (const tid of day.topicIds) b.topicsSet.add(tid);
    for (const cid of day.categoryIds) {
      if (cid !== 'other') b.categoriesSet.add(cid);
    }
  }

  for (const v of options.visits) {
    const dateKey = toLocalDateKey(v.visitTime);
    const b = ensurePeriod(dateKey);
    if (v.categoryId && v.categoryId !== 'other') {
      b.categoriesSet.add(v.categoryId);
      b.categoryCounts.set(v.categoryId, (b.categoryCounts.get(v.categoryId) ?? 0) + 1);
    }
    for (const tid of v.topicIds ?? []) {
      b.topicsSet.add(tid);
      b.topicCounts.set(tid, (b.topicCounts.get(tid) ?? 0) + 1);
    }
  }

  for (const mem of options.savedMemories) {
    const dateKey = toLocalDateKey(mem.savedAt);
    const b = ensurePeriod(dateKey);
    if (mem.categoryId && mem.categoryId !== 'other') {
      b.categoriesSet.add(mem.categoryId);
      b.categoryCounts.set(mem.categoryId, (b.categoryCounts.get(mem.categoryId) ?? 0) + 1);
    }
    for (const tid of mem.topicIds ?? []) {
      b.topicsSet.add(tid);
      b.topicCounts.set(tid, (b.topicCounts.get(tid) ?? 0) + 1);
    }
  }

  const orderedAsc = Array.from(buckets.values()).sort((a, b) =>
    a.periodKey.localeCompare(b.periodKey)
  );

  const summaries: JourneySummaryPeriod[] = orderedAsc.map((b, idx) => {
    // Only treat immediately preceding bucket as comparable when it's actually the adjacent period
    let prev: PeriodBucket | undefined;
    const candidatePrev = idx > 0 ? orderedAsc[idx - 1] : undefined;
    if (candidatePrev) {
      if (options.kind === 'week') {
        if (addLocalDays(candidatePrev.periodKey, 7) === b.periodKey) {
          prev = candidatePrev;
        }
      } else {
        const dt = parseLocalDateKey(`${b.periodKey}-15`);
        dt.setMonth(dt.getMonth() - 1);
        const expectedPrevMonth = toLocalDateKey(dt.getTime()).slice(0, 7);
        if (candidatePrev.periodKey === expectedPrevMonth) {
          prev = candidatePrev;
        }
      }
    }

    const label =
      options.kind === 'week'
        ? `${formatShortDateLabel(b.startDateKey)} – ${formatShortDateLabel(b.endDateKey)}`
        : formatMonthLabel(b.periodKey);

    const topCategories = Array.from(b.categoryCounts.entries())
      .sort((a, b2) => b2[1] - a[1])
      .slice(0, 3)
      .map(([categoryId, count]) => {
        const meta = options.categoryMap.get(categoryId) ?? {
          name: categoryId,
          color: '#94A3B8',
        };
        return { categoryId, name: meta.name, color: meta.color, count };
      });

    const topTopics = Array.from(b.topicCounts.entries())
      .sort((a, b2) => b2[1] - a[1])
      .slice(0, 4)
      .map(([id, count]) => ({
        id,
        name: topicNameMap.get(id) ?? id,
        count,
      }));

    const compLabel = options.kind === 'week' ? 'vs prev week' : 'vs prev month';
    const hasComparison = Boolean(prev && (prev.topicsSet.size > 0 || prev.qualifyingDays > 0));
    const insufficientData =
      b.topicsSet.size === 0 && b.qualifyingDays === 0 && b.savedMemories === 0;

    return {
      kind: options.kind,
      periodKey: b.periodKey,
      label,
      startDateKey: b.startDateKey,
      endDateKey: b.endDateKey,
      qualifyingDays: b.qualifyingDays,
      newTopicsDiscovered: b.newTopicsDiscovered,
      topicsExplored: b.topicsSet.size,
      categoriesExplored: b.categoriesSet.size,
      savedMemories: b.savedMemories,
      topCategories,
      topTopics,
      topicsComparison: computeComparison(
        b.topicsSet.size,
        prev?.topicsSet.size ?? 0,
        compLabel,
        hasComparison
      ),
      qualifyingDaysComparison: computeComparison(
        b.qualifyingDays,
        prev?.qualifyingDays ?? 0,
        compLabel,
        hasComparison
      ),
      insufficientData,
    };
  });

  return summaries.reverse().slice(0, 12);
}

export function buildWeeklyAndMonthlySummaries(options: {
  days: ExplorationDay[];
  visits: Visit[];
  savedMemories: SavedMemory[];
  topicsCatalog: Topic[];
  excludedDomains: string[];
  includeImportedInJourney: boolean;
  importedCutoffTimestamp?: number;
  journeyResetAt?: number;
  todayKey?: string;
}): {
  weeklySummaries: JourneySummaryPeriod[];
  monthlySummaries: JourneySummaryPeriod[];
} {
  const todayKey = options.todayKey ?? toLocalDateKey(Date.now());
  const excludedSet = new Set(options.excludedDomains.map((d) => d.trim().toLowerCase()));
  const { eligible } = filterEligibleJourneyVisits(options.visits, {
    excludedDomains: options.excludedDomains,
    includeImported: options.includeImportedInJourney,
    importedCutoffTimestamp: options.importedCutoffTimestamp,
    journeyResetAt: options.journeyResetAt,
  });

  const activeMemories = options.savedMemories.filter((m) => {
    if (m.deletedAt) return false;
    if (excludedSet.has(m.domain.toLowerCase())) return false;
    if (options.journeyResetAt && options.journeyResetAt > 0 && m.savedAt < options.journeyResetAt) {
      return false;
    }
    return true;
  });

  const categoryMap = new Map(
    INITIAL_CATEGORIES.map((c) => [c.id, { name: c.name, color: c.color }])
  );

  return {
    weeklySummaries: buildPeriodBucketSummaries({
      kind: 'week',
      days: options.days,
      visits: eligible,
      savedMemories: activeMemories,
      topicsCatalog: options.topicsCatalog,
      categoryMap,
      todayKey,
    }),
    monthlySummaries: buildPeriodBucketSummaries({
      kind: 'month',
      days: options.days,
      visits: eligible,
      savedMemories: activeMemories,
      topicsCatalog: options.topicsCatalog,
      categoryMap,
      todayKey,
    }),
  };
}

export function buildJourneyInsights(options: {
  days: ExplorationDay[];
  streak: StreakSummary;
  weeklySummaries: JourneySummaryPeriod[];
  topicsExploredCount: number;
  categoriesExploredCount: number;
  savedMemoriesCount: number;
  pinnedMemoriesCount: number;
  topicReturnEventsCount: number;
}): JourneyInsight[] {
  const qualifyingDays = options.days.filter((d) => d.qualifyingActivity);

  if (qualifyingDays.length < 2 && options.topicsExploredCount < 3 && options.savedMemoriesCount === 0) {
    return [
      {
        id: 'journey_insufficient_data',
        title: 'Building Your Exploration Baseline',
        description:
          'Explore a few more topics across different pages or save references to My Memory to unlock grounded personal growth insights.',
        category: 'discovery',
        supportingMetrics: {
          'Qualifying Days': qualifyingDays.length,
          Topics: options.topicsExploredCount,
        },
        insufficientData: true,
      },
    ];
  }

  const insights: JourneyInsight[] = [];
  const currentWeek = options.weeklySummaries[0];

  if (currentWeek && currentWeek.topCategories[0]) {
    const topCat = currentWeek.topCategories[0];
    insights.push({
      id: 'journey_consistent_category',
      title: `${topCat.name} Leads Your Recent Curiosity`,
      description: `Your recent exploration centered most frequently on ${topCat.name}, spanning ${currentWeek.topicsExplored} distinct topics across ${currentWeek.qualifyingDays} qualifying days.`,
      category: 'diversity',
      supportingMetrics: {
        Category: topCat.name,
        Topics: currentWeek.topicsExplored,
        'Active Days': currentWeek.qualifyingDays,
      },
    });
  }

  if (options.categoriesExploredCount >= 3) {
    insights.push({
      id: 'journey_breadth',
      title: `Broad Exploration Across ${options.categoriesExploredCount} Categories`,
      description: `You have explored ${options.topicsExploredCount} topics distributed across ${options.categoriesExploredCount} distinct knowledge categories rather than staying inside a single silo.`,
      category: 'diversity',
      supportingMetrics: {
        Categories: options.categoriesExploredCount,
        Topics: options.topicsExploredCount,
      },
    });
  }

  if (currentWeek && currentWeek.newTopicsDiscovered > 0) {
    insights.push({
      id: 'journey_weekly_discovery',
      title: `${currentWeek.newTopicsDiscovered} New Topics Discovered This Week`,
      description: `This week added ${currentWeek.newTopicsDiscovered} brand-new subjects to your personal map${
        currentWeek.topicsComparison.previous > 0
          ? ` (${currentWeek.topicsComparison.displayLabel}).`
          : '.'
      }`,
      category: 'discovery',
      supportingMetrics: {
        'New Topics': currentWeek.newTopicsDiscovered,
        Week: currentWeek.label,
      },
    });
  }

  if (options.savedMemoriesCount > 0) {
    insights.push({
      id: 'journey_memory_curation',
      title: 'Turning Discovery Into Lasting Knowledge',
      description: `You curated ${options.savedMemoriesCount} saved ${
        options.savedMemoriesCount === 1 ? 'memory' : 'memories'
      }${
        options.pinnedMemoriesCount > 0
          ? `, with ${options.pinnedMemoriesCount} pinned for quick recall.`
          : '.'
      }`,
      category: 'memory',
      supportingMetrics: {
        Saved: options.savedMemoriesCount,
        Pinned: options.pinnedMemoriesCount,
      },
    });
  }

  if (options.topicReturnEventsCount > 0) {
    insights.push({
      id: 'journey_topic_continuity',
      title: 'Sustained Multi-Week Subject Continuity',
      description: `You returned to ${options.topicReturnEventsCount} previously explored ${
        options.topicReturnEventsCount === 1 ? 'topic' : 'topics'
      } after at least two weeks away, deepening long-term recall.`,
      category: 'continuity',
      supportingMetrics: {
        'Revisited Topics': options.topicReturnEventsCount,
        'Longest Streak': `${options.streak.longestStreak}d`,
      },
    });
  }

  return insights.slice(0, 4);
}
