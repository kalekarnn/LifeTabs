import { INITIAL_CATEGORIES } from '../../db/schema';
import { toLocalDateKey } from '../../utils/url';
import { computeComparison, resolveDateBounds } from '../analytics/comparison.service';
import { analyzeInterestsFromRecords } from '../intelligence/interest-analysis.service';
import {
  addLocalDays,
  formatMonthLabel,
  formatShortDateLabel,
  getLocalMonthKey,
  getLocalWeekStartKey,
  parseLocalDateKey,
} from '../journey/streak.service';
import type {
  Category,
  MonthlyIntelligenceReport,
  ReportCategoryShare,
  ReportTopicItem,
  SavedMemory,
  Topic,
  TopicPairRelationship,
  Visit,
  WeeklyIntelligenceReport,
} from '../../types/lifetabs';
import { generateConnectedAndRecurringDiscoveries } from './connected-interests.service';
import type {
  DiscoverFeedSections,
  DiscoverSourceRecords,
  Discovery,
  DiscoveryCandidate,
  DiscoveryGenerationContext,
} from './discover.types';
import { buildFeedbackProfile } from './discovery-feedback.service';
import { rankAndFilterDiscoveries } from './discovery-ranking.service';
import { generateNewExplorationDiscoveries } from './new-discoveries.service';
import { generateRediscoveryCandidates } from './rediscovery.service';
import { generateTrendingAndShiftDiscoveries } from './trending-topics.service';

const DAY_MS = 24 * 60 * 60 * 1000;

interface PeriodBucketData {
  periodKey: string;
  startDateKey: string;
  endDateKey: string;
  visitsCount: number;
  activeDates: Set<string>;
  topicCounts: Map<string, { visits: number; domains: Set<string>; catId: string }>;
  categoryCounts: Map<string, number>;
  savedMemoriesCount: number;
  newTopicIds: Set<string>;
  pairCounts: Map<string, number>;
}

function buildWeeklyAndMonthlyReports(options: {
  allEligibleVisits: Visit[];
  savedMemories: SavedMemory[];
  topicsMap: Map<string, Topic>;
  categoryMap: Map<string, Category>;
  milestones: DiscoverSourceRecords['milestones'];
  rediscoveryDiscoveries: DiscoveryCandidate[];
  nowMs: number;
  includeWeekly: boolean;
  includeMonthly: boolean;
}): {
  weeklyReports: WeeklyIntelligenceReport[];
  monthlyReports: MonthlyIntelligenceReport[];
} {
  const todayKey = toLocalDateKey(options.nowMs);
  const firstSeenTopicDate = new Map<string, string>();
  const orderedAsc = [...options.allEligibleVisits].sort((a, b) => a.visitTime - b.visitTime);

  for (const v of orderedAsc) {
    const dKey = toLocalDateKey(v.visitTime);
    for (const tid of v.topicIds ?? []) {
      if (!firstSeenTopicDate.has(tid)) {
        firstSeenTopicDate.set(tid, dKey);
      }
    }
  }

  const buildBuckets = (kind: 'week' | 'month'): Map<string, PeriodBucketData> => {
    const map = new Map<string, PeriodBucketData>();

    const ensure = (dateKey: string): PeriodBucketData => {
      const periodKey = kind === 'week' ? getLocalWeekStartKey(dateKey) : getLocalMonthKey(dateKey);
      let bucket = map.get(periodKey);
      if (!bucket) {
        let startDateKey = periodKey;
        let endDateKey = periodKey;
        if (kind === 'week') {
          startDateKey = periodKey;
          endDateKey = addLocalDays(periodKey, 6);
        } else {
          const [y, m] = periodKey.split('-').map((n) => Number.parseInt(n, 10));
          const lastDay = new Date(y, m, 0, 12, 0, 0, 0);
          startDateKey = `${periodKey}-01`;
          endDateKey = toLocalDateKey(lastDay.getTime());
        }
        bucket = {
          periodKey,
          startDateKey,
          endDateKey,
          visitsCount: 0,
          activeDates: new Set(),
          topicCounts: new Map(),
          categoryCounts: new Map(),
          savedMemoriesCount: 0,
          newTopicIds: new Set(),
          pairCounts: new Map(),
        };
        map.set(periodKey, bucket);
      }
      return bucket;
    };

    ensure(todayKey);

    for (const v of orderedAsc) {
      const dateKey = toLocalDateKey(v.visitTime);
      const b = ensure(dateKey);
      b.visitsCount += 1;
      b.activeDates.add(dateKey);
      if (v.categoryId && v.categoryId !== 'other') {
        b.categoryCounts.set(v.categoryId, (b.categoryCounts.get(v.categoryId) ?? 0) + 1);
      }
      const uniqueTopics = Array.from(new Set(v.topicIds ?? []));
      for (const tid of uniqueTopics) {
        const cur = b.topicCounts.get(tid) ?? {
          visits: 0,
          domains: new Set<string>(),
          catId: options.topicsMap.get(tid)?.categoryId ?? v.categoryId ?? 'other',
        };
        cur.visits += 1;
        cur.domains.add(v.domain);
        b.topicCounts.set(tid, cur);

        if (firstSeenTopicDate.get(tid) === dateKey && v.isImported !== true) {
          b.newTopicIds.add(tid);
        }
      }
      for (let i = 0; i < uniqueTopics.length; i += 1) {
        for (let j = i + 1; j < uniqueTopics.length; j += 1) {
          const [a, bId] =
            uniqueTopics[i] < uniqueTopics[j]
              ? [uniqueTopics[i], uniqueTopics[j]]
              : [uniqueTopics[j], uniqueTopics[i]];
          const pKey = `${a}::${bId}`;
          b.pairCounts.set(pKey, (b.pairCounts.get(pKey) ?? 0) + 1);
        }
      }
    }

    for (const mem of options.savedMemories) {
      if (mem.deletedAt) continue;
      const dateKey = toLocalDateKey(mem.savedAt);
      const b = ensure(dateKey);
      b.savedMemoriesCount += 1;
    }

    return map;
  };

  const toCategoryMix = (
    cur: PeriodBucketData,
    prev: PeriodBucketData | undefined
  ): ReportCategoryShare[] => {
    const total = Array.from(cur.categoryCounts.values()).reduce((s, n) => s + n, 0);
    if (total === 0) return [];
    return Array.from(cur.categoryCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([catId, visits]) => {
        const meta = options.categoryMap.get(catId);
        const prevVisits = prev?.categoryCounts.get(catId) ?? 0;
        const deltaPercent =
          prev && prevVisits > 0 ? Math.round(((visits - prevVisits) / prevVisits) * 100) : null;
        return {
          categoryId: catId,
          name: meta?.name ?? catId,
          color: meta?.color ?? '#94A3B8',
          visits,
          percentage: Math.round((visits / total) * 100),
          previousVisits: prevVisits,
          deltaPercent,
        };
      });
  };

  const toTopTopics = (
    cur: PeriodBucketData,
    prev: PeriodBucketData | undefined,
    limit = 6
  ): ReportTopicItem[] => {
    return Array.from(cur.topicCounts.entries())
      .sort((a, b) => b[1].visits - a[1].visits)
      .slice(0, limit)
      .map(([tid, info]) => {
        const prevVisits = prev?.topicCounts.get(tid)?.visits ?? 0;
        const trendPercent =
          prev && prevVisits > 0
            ? Math.round(((info.visits - prevVisits) / prevVisits) * 100)
            : null;
        return {
          id: tid,
          name: options.topicsMap.get(tid)?.name ?? tid,
          categoryId: info.catId,
          visits: info.visits,
          previousVisits: prevVisits,
          trendPercent,
          uniqueDomains: info.domains.size,
        };
      });
  };

  const toConnectedPairs = (cur: PeriodBucketData): TopicPairRelationship[] => {
    return Array.from(cur.pairCounts.entries())
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([key, count]) => {
        const [sourceId, targetId] = key.split('::');
        return {
          sourceId,
          sourceName: options.topicsMap.get(sourceId)?.name ?? sourceId,
          targetId,
          targetName: options.topicsMap.get(targetId)?.name ?? targetId,
          coOccurrenceCount: count,
          strength: Math.min(1, Number((count / 6).toFixed(2))),
        };
      });
  };

  const weeklyReports: WeeklyIntelligenceReport[] = [];
  if (options.includeWeekly) {
    const weekBuckets = buildBuckets('week');
    const orderedWeeks = Array.from(weekBuckets.values()).sort((a, b) =>
      a.periodKey.localeCompare(b.periodKey)
    );

    for (let idx = 0; idx < orderedWeeks.length; idx += 1) {
      const b = orderedWeeks[idx];
      const candidatePrev = idx > 0 ? orderedWeeks[idx - 1] : undefined;
      const prev =
        candidatePrev && addLocalDays(candidatePrev.periodKey, 7) === b.periodKey
          ? candidatePrev
          : undefined;
      const hasComparison = Boolean(prev && prev.visitsCount > 0);
      const insufficientData =
        b.visitsCount < 3 && b.topicCounts.size === 0 && b.savedMemoriesCount === 0;

      const topTopics = toTopTopics(b, prev, 6);
      const emergingTopics = Array.from(b.topicCounts.entries())
        .map(([tid, info]) => {
          const prevVisits = prev?.topicCounts.get(tid)?.visits ?? 0;
          const trendPercent =
            prevVisits > 0 ? Math.round(((info.visits - prevVisits) / prevVisits) * 100) : null;
          return {
            id: tid,
            name: options.topicsMap.get(tid)?.name ?? tid,
            categoryId: info.catId,
            visits: info.visits,
            previousVisits: prevVisits,
            trendPercent,
            uniqueDomains: info.domains.size,
          };
        })
        .filter(
          (t) =>
            t.visits >= 3 &&
            (t.uniqueDomains >= 2 || t.visits >= 4) &&
            ((t.previousVisits === 0 && t.visits >= 4) ||
              (t.previousVisits > 0 && (t.trendPercent ?? 0) >= 35))
        )
        .sort((a, b2) => b2.visits - a.visits)
        .slice(0, 4);

      const categoryMix = toCategoryMix(b, prev);
      const connectedTopicPairs = toConnectedPairs(b);
      const milestonesUnlocked = options.milestones
        .filter((m) => m.dateKey >= b.startDateKey && m.dateKey <= b.endDateKey)
        .map((m) => m.title);

      const highlights: string[] = [];
      if (!insufficientData) {
        if (categoryMix[0]) {
          highlights.push(
            `${categoryMix[0].name} led this week at ${categoryMix[0].percentage}% of categorized reading (${categoryMix[0].visits} visits).`
          );
        }
        if (emergingTopics[0]) {
          highlights.push(
            `${emergingTopics[0].name} gained momentum (${emergingTopics[0].visits} visits across ${emergingTopics[0].uniqueDomains} domains).`
          );
        }
        if (b.newTopicIds.size > 0) {
          highlights.push(
            `Explored ${b.newTopicIds.size} new ${
              b.newTopicIds.size === 1 ? 'topic' : 'topics'
            } for the first time.`
          );
        }
        if (b.savedMemoriesCount > 0) {
          highlights.push(
            `Saved ${b.savedMemoriesCount} ${
              b.savedMemoriesCount === 1 ? 'reference' : 'references'
            } to My Memory.`
          );
        }
      }

      const isCurrentWeek = b.periodKey === getLocalWeekStartKey(todayKey);
      const rediscoveryHighlights = isCurrentWeek
        ? options.rediscoveryDiscoveries.slice(0, 3).map((d) => ({
            title: d.actionTarget.title ?? d.title,
            domain: d.relatedDomains[0] ?? '',
            normalizedUrl: d.actionTarget.normalizedUrl ?? '',
            reason: d.subtitle,
            isSaved: d.type === 'REDISCOVER_MEMORY',
          }))
        : [];

      weeklyReports.push({
        periodKey: b.periodKey,
        label: `${formatShortDateLabel(b.startDateKey)} – ${formatShortDateLabel(b.endDateKey)}`,
        startDateKey: b.startDateKey,
        endDateKey: b.endDateKey,
        activeDaysCount: b.activeDates.size,
        topicsExploredCount: b.topicCounts.size,
        newTopicsCount: b.newTopicIds.size,
        categoriesExploredCount: b.categoryCounts.size,
        savedMemoriesCount: b.savedMemoriesCount,
        topicsComparison: computeComparison(
          b.topicCounts.size,
          prev?.topicCounts.size ?? 0,
          'vs prev week',
          hasComparison
        ),
        newTopicsComparison: computeComparison(
          b.newTopicIds.size,
          prev?.newTopicIds.size ?? 0,
          'vs prev week',
          hasComparison
        ),
        categoriesComparison: computeComparison(
          b.categoryCounts.size,
          prev?.categoryCounts.size ?? 0,
          'vs prev week',
          hasComparison
        ),
        memoriesComparison: computeComparison(
          b.savedMemoriesCount,
          prev?.savedMemoriesCount ?? 0,
          'vs prev week',
          hasComparison
        ),
        topTopics,
        emergingTopics,
        newTopicNames: Array.from(b.newTopicIds)
          .slice(0, 6)
          .map((tid) => options.topicsMap.get(tid)?.name ?? tid),
        categoryMix,
        connectedTopicPairs,
        rediscoveryHighlights,
        highlights,
        milestonesUnlocked,
        insufficientData,
      });
    }
    weeklyReports.reverse();
  }

  const monthlyReports: MonthlyIntelligenceReport[] = [];
  if (options.includeMonthly) {
    const monthBuckets = buildBuckets('month');
    const orderedMonths = Array.from(monthBuckets.values()).sort((a, b) =>
      a.periodKey.localeCompare(b.periodKey)
    );

    for (let idx = 0; idx < orderedMonths.length; idx += 1) {
      const b = orderedMonths[idx];
      const candidatePrev = idx > 0 ? orderedMonths[idx - 1] : undefined;
      let prev: PeriodBucketData | undefined;
      if (candidatePrev) {
        const dt = parseLocalDateKey(`${b.periodKey}-15`);
        dt.setMonth(dt.getMonth() - 1);
        const expectedPrev = toLocalDateKey(dt.getTime()).slice(0, 7);
        if (candidatePrev.periodKey === expectedPrev) {
          prev = candidatePrev;
        }
      }

      const hasComparison = Boolean(prev && prev.visitsCount > 0);
      const insufficientData =
        b.visitsCount < 4 && b.topicCounts.size === 0 && b.savedMemoriesCount === 0;

      const topTopics = toTopTopics(b, prev, 6);
      const emergingTopics = Array.from(b.topicCounts.entries())
        .map(([tid, info]) => {
          const prevVisits = prev?.topicCounts.get(tid)?.visits ?? 0;
          const trendPercent =
            prevVisits > 0 ? Math.round(((info.visits - prevVisits) / prevVisits) * 100) : null;
          return {
            id: tid,
            name: options.topicsMap.get(tid)?.name ?? tid,
            categoryId: info.catId,
            visits: info.visits,
            previousVisits: prevVisits,
            trendPercent,
            uniqueDomains: info.domains.size,
          };
        })
        .filter(
          (t) =>
            t.visits >= 4 &&
            ((t.previousVisits === 0 && t.visits >= 4) ||
              (t.previousVisits > 0 && (t.trendPercent ?? 0) >= 35))
        )
        .sort((a, b2) => b2.visits - a.visits)
        .slice(0, 4);

      const decliningTopics: ReportTopicItem[] = prev
        ? Array.from(prev.topicCounts.entries())
            .filter(([tid, prevInfo]) => {
              const curVisits = b.topicCounts.get(tid)?.visits ?? 0;
              return prevInfo.visits >= 4 && curVisits <= Math.floor(prevInfo.visits * 0.5);
            })
            .map(([tid, prevInfo]) => {
              const curVisits = b.topicCounts.get(tid)?.visits ?? 0;
              return {
                id: tid,
                name: options.topicsMap.get(tid)?.name ?? tid,
                categoryId: prevInfo.catId,
                visits: curVisits,
                previousVisits: prevInfo.visits,
                trendPercent: Math.round(((curVisits - prevInfo.visits) / prevInfo.visits) * 100),
                uniqueDomains: b.topicCounts.get(tid)?.domains.size ?? 0,
              };
            })
            .slice(0, 4)
        : [];

      const categoryMix = toCategoryMix(b, prev);
      const connectedTopicPairs = toConnectedPairs(b);
      const milestonesUnlocked = options.milestones
        .filter((m) => m.dateKey >= b.startDateKey && m.dateKey <= b.endDateKey)
        .map((m) => m.title);

      const highlights: string[] = [];
      if (!insufficientData) {
        if (categoryMix[0]) {
          highlights.push(
            `${categoryMix[0].name} represented ${categoryMix[0].percentage}% of monthly focus across ${b.activeDates.size} active days.`
          );
        }
        if (topTopics[0]) {
          highlights.push(
            `Most explored subject: ${topTopics[0].name} (${topTopics[0].visits} visits across ${topTopics[0].uniqueDomains} domains).`
          );
        }
        if (decliningTopics[0]) {
          highlights.push(
            `Interest cooled in ${decliningTopics[0].name} (${decliningTopics[0].previousVisits} -> ${decliningTopics[0].visits} visits).`
          );
        }
      }

      monthlyReports.push({
        periodKey: b.periodKey,
        label: formatMonthLabel(b.periodKey),
        startDateKey: b.startDateKey,
        endDateKey: b.endDateKey,
        activeDaysCount: b.activeDates.size,
        topicsExploredCount: b.topicCounts.size,
        newTopicsCount: b.newTopicIds.size,
        categoriesExploredCount: b.categoryCounts.size,
        savedMemoriesCount: b.savedMemoriesCount,
        topicsComparison: computeComparison(
          b.topicCounts.size,
          prev?.topicCounts.size ?? 0,
          'vs prev month',
          hasComparison
        ),
        newTopicsComparison: computeComparison(
          b.newTopicIds.size,
          prev?.newTopicIds.size ?? 0,
          'vs prev month',
          hasComparison
        ),
        categoriesComparison: computeComparison(
          b.categoryCounts.size,
          prev?.categoryCounts.size ?? 0,
          'vs prev month',
          hasComparison
        ),
        memoriesComparison: computeComparison(
          b.savedMemoriesCount,
          prev?.savedMemoriesCount ?? 0,
          'vs prev month',
          hasComparison
        ),
        topTopics,
        emergingTopics,
        decliningTopics,
        categoryMix,
        connectedTopicPairs,
        highlights,
        milestonesUnlocked,
        insufficientData,
      });
    }
    monthlyReports.reverse();
  }

  return {
    weeklyReports: weeklyReports.slice(0, 12),
    monthlyReports: monthlyReports.slice(0, 12),
  };
}

function partitionFeedSections(discoveries: Discovery[]): DiscoverFeedSections {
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

  // Build curated "Today's Discoveries" hero strip: top distinct section leaders + TOPIC_DIVERSITY
  const diversityCards = discoveries.filter((d) => d.type === 'TOPIC_DIVERSITY');
  const poolForToday = [
    ...trending.slice(0, 2),
    ...newDiscoveries.slice(0, 1),
    ...rediscover.slice(0, 1),
    ...connected.slice(0, 1),
    ...diversityCards.slice(0, 1),
  ].sort((a, b) => b.relevanceScore - a.relevanceScore);

  for (const item of poolForToday) {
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

export function generateDiscoverOutput(source: DiscoverSourceRecords): {
  active: Discovery[];
  dismissed: Discovery[];
  sections: DiscoverFeedSections;
  weeklyReports: WeeklyIntelligenceReport[];
  monthlyReports: MonthlyIntelligenceReport[];
  insufficientData: boolean;
} {
  const nowMs = source.nowMs ?? Date.now();
  const excludedDomainsSet = new Set([
    ...source.preferences.excludedDomains.map((d) => d.trim().toLowerCase()),
    ...source.categoryOverrides
      .filter((o) => o.excludedFromIntelligence)
      .map((o) => o.domain.toLowerCase()),
  ]);
  const hiddenCategoriesSet = new Set(source.preferences.hiddenCategories);

  const activeCategories =
    source.categories.length > 0 ? source.categories : INITIAL_CATEGORIES;
  const categoryMap = new Map(activeCategories.map((c) => [c.id, c]));
  const topicsMap = new Map(source.topicsCatalog.map((t) => [t.id, t]));

  const allEligibleVisits = source.visits.filter(
    (v) => !v.isExcluded && !excludedDomainsSet.has(v.domain.toLowerCase())
  );

  const recent7Start = nowMs - 7 * DAY_MS;
  const prev7Start = nowMs - 14 * DAY_MS;
  const recent30Start = nowMs - 30 * DAY_MS;
  const prev30Start = nowMs - 60 * DAY_MS;

  const recentVisits7 = allEligibleVisits.filter(
    (v) => v.visitTime >= recent7Start && v.visitTime <= nowMs
  );
  const prevVisits7 = allEligibleVisits.filter(
    (v) => v.visitTime >= prev7Start && v.visitTime < recent7Start
  );
  const recentVisits30 = allEligibleVisits.filter(
    (v) => v.visitTime >= recent30Start && v.visitTime <= nowMs
  );
  const prevVisits30 = allEligibleVisits.filter(
    (v) => v.visitTime >= prev30Start && v.visitTime < recent30Start
  );

  const eligiblePageTopics = source.pageTopics.filter(
    (p) => !excludedDomainsSet.has(p.domain.toLowerCase())
  );
  const recentPt7 = eligiblePageTopics.filter(
    (p) => p.visitTime >= recent7Start && p.visitTime <= nowMs
  );
  const prevPt7 = eligiblePageTopics.filter(
    (p) => p.visitTime >= prev7Start && p.visitTime < recent7Start
  );
  const recentPt30 = eligiblePageTopics.filter(
    (p) => p.visitTime >= recent30Start && p.visitTime <= nowMs
  );
  const prevPt30 = eligiblePageTopics.filter(
    (p) => p.visitTime >= prev30Start && p.visitTime < recent30Start
  );

  const bounds7 = resolveDateBounds({ preset: '7d' }, nowMs);
  const bounds30 = resolveDateBounds({ preset: '30d' }, nowMs);

  const interestReport7 = analyzeInterestsFromRecords({
    currentPageTopics: recentPt7,
    previousPageTopics: prevPt7,
    currentVisits: recentVisits7,
    topicsCatalog: source.topicsCatalog,
    domainsCatalog: source.domainsCatalog,
    categoryOverrides: source.categoryOverrides,
    topicOverrides: source.topicOverrides,
    bounds: bounds7,
  });

  const interestReport30 = analyzeInterestsFromRecords({
    currentPageTopics: recentPt30,
    previousPageTopics: prevPt30,
    currentVisits: recentVisits30,
    topicsCatalog: source.topicsCatalog,
    domainsCatalog: source.domainsCatalog,
    categoryOverrides: source.categoryOverrides,
    topicOverrides: source.topicOverrides,
    bounds: bounds30,
  });

  const savedByUrl = new Map(
    source.savedMemories
      .filter((m) => !m.deletedAt && !excludedDomainsSet.has(m.domain.toLowerCase()))
      .map((m) => [m.normalizedUrl, m])
  );

  const todayKey = toLocalDateKey(nowMs);
  const weekKey = getLocalWeekStartKey(todayKey);
  const monthKey = getLocalMonthKey(todayKey);

  const ctx: DiscoveryGenerationContext = {
    nowMs,
    weekKey,
    monthKey,
    recent7Start,
    prev7Start,
    recent30Start,
    prev30Start,
    recentVisits7,
    prevVisits7,
    recentVisits30,
    prevVisits30,
    allEligibleVisits,
    interestReport7,
    interestReport30,
    topicsMap,
    categoryMap,
    savedMemories: source.savedMemories,
    savedByUrl,
    milestones: source.milestones,
    excludedDomainsSet,
    hiddenCategoriesSet,
  };

  const insufficientData =
    allEligibleVisits.length < 4 && source.savedMemories.filter((m) => !m.deletedAt).length < 2;

  let candidates: DiscoveryCandidate[] = [];
  let rediscoveryCandidates: DiscoveryCandidate[] = [];

  if (!insufficientData && source.preferences.enabled) {
    const trending = generateTrendingAndShiftDiscoveries(ctx);
    const newer = generateNewExplorationDiscoveries(ctx);
    rediscoveryCandidates = generateRediscoveryCandidates(ctx);
    const connected = generateConnectedAndRecurringDiscoveries(ctx);
    candidates = [...trending, ...newer, ...rediscoveryCandidates, ...connected];
  }

  const { weeklyReports, monthlyReports } = buildWeeklyAndMonthlyReports({
    allEligibleVisits,
    savedMemories: source.savedMemories,
    topicsMap,
    categoryMap,
    milestones: source.milestones,
    rediscoveryDiscoveries: rediscoveryCandidates,
    nowMs,
    includeWeekly: source.preferences.weeklySummariesEnabled,
    includeMonthly: source.preferences.monthlySummariesEnabled,
  });

  // Emit WEEKLY_HIGHLIGHT & MONTHLY_HIGHLIGHT feed cards when reports have grounded data
  const latestWeek = weeklyReports[0];
  if (
    source.preferences.enabled &&
    source.preferences.weeklySummariesEnabled &&
    latestWeek &&
    !latestWeek.insufficientData &&
    latestWeek.topicsExploredCount >= 2
  ) {
    const topCat = latestWeek.categoryMix[0];
    candidates.push({
      id: `WEEKLY_HIGHLIGHT::${latestWeek.periodKey}`,
      type: 'WEEKLY_HIGHLIGHT',
      section: 'weekly_highlights',
      title: `Weekly Intelligence: ${latestWeek.topicsExploredCount} topics explored`,
      subtitle: `${latestWeek.label} · ${latestWeek.activeDaysCount} active days`,
      explanation:
        latestWeek.highlights[0] ??
        `You explored ${latestWeek.topicsExploredCount} topics across ${latestWeek.categoriesExploredCount} categories this week.`,
      whyShown: 'Weekly synthesis of your local exploration breadth, top categories, and new subjects.',
      confidence: latestWeek.activeDaysCount >= 3 ? 'high' : 'medium',
      confidenceScore: Math.min(94, 58 + latestWeek.activeDaysCount * 7 + latestWeek.topicsExploredCount),
      relevanceScore: 0,
      generatedAt: nowMs,
      updatedAt: nowMs,
      expiresAt: nowMs + 14 * DAY_MS,
      periodStart: recent7Start,
      periodEnd: nowMs,
      periodKey: latestWeek.periodKey,
      relatedTopicIds: latestWeek.topTopics.slice(0, 3).map((t) => t.id),
      relatedTopicNames: latestWeek.topTopics.slice(0, 3).map((t) => t.name),
      relatedCategoryIds: topCat ? [topCat.categoryId] : [],
      relatedCategoryNames: topCat ? [topCat.name] : [],
      relatedDomains: [],
      relatedMemoryIds: [],
      evidence: {
        metrics: [
          { label: 'Topics', value: latestWeek.topicsExploredCount },
          { label: 'New Topics', value: latestWeek.newTopicsCount },
          { label: 'Active Days', value: latestWeek.activeDaysCount },
          { label: 'Saved Memories', value: latestWeek.savedMemoriesCount },
        ],
        samplePages: [],
        timeframeLabel: latestWeek.label,
        comparisonText: latestWeek.topicsComparison.displayLabel,
        ruleSummary: 'Synthesizes local weekly topic counts, categories, and saved memories',
      },
      actionTarget: {
        kind: 'topic',
        label: latestWeek.topTopics[0] ? `Open ${latestWeek.topTopics[0].name}` : 'Open Weekly Report',
        topicId: latestWeek.topTopics[0]?.id,
        categoryId: topCat?.categoryId,
      },
      baseQualityScore: 78,
      entityKeys: [`weekly:${latestWeek.periodKey}`],
    });
  }

  const latestMonth = monthlyReports[0];
  if (
    source.preferences.enabled &&
    source.preferences.monthlySummariesEnabled &&
    latestMonth &&
    !latestMonth.insufficientData &&
    latestMonth.topicsExploredCount >= 3
  ) {
    const topCat = latestMonth.categoryMix[0];
    candidates.push({
      id: `MONTHLY_HIGHLIGHT::${latestMonth.periodKey}`,
      type: 'MONTHLY_HIGHLIGHT',
      section: 'weekly_highlights',
      title: `${latestMonth.label} Monthly Intelligence`,
      subtitle: `${latestMonth.topicsExploredCount} topics · ${latestMonth.categoriesExploredCount} categories`,
      explanation:
        latestMonth.highlights[0] ??
        `Across ${latestMonth.activeDaysCount} active days in ${latestMonth.label}, you explored ${latestMonth.topicsExploredCount} topics.`,
      whyShown: 'Monthly summary comparing your long-horizon topic shifts and sustained interests.',
      confidence: latestMonth.activeDaysCount >= 5 ? 'high' : 'medium',
      confidenceScore: Math.min(94, 58 + latestMonth.activeDaysCount * 4 + latestMonth.topicsExploredCount),
      relevanceScore: 0,
      generatedAt: nowMs,
      updatedAt: nowMs,
      expiresAt: nowMs + 30 * DAY_MS,
      periodStart: recent30Start,
      periodEnd: nowMs,
      periodKey: latestMonth.periodKey,
      relatedTopicIds: latestMonth.topTopics.slice(0, 3).map((t) => t.id),
      relatedTopicNames: latestMonth.topTopics.slice(0, 3).map((t) => t.name),
      relatedCategoryIds: topCat ? [topCat.categoryId] : [],
      relatedCategoryNames: topCat ? [topCat.name] : [],
      relatedDomains: [],
      relatedMemoryIds: [],
      evidence: {
        metrics: [
          { label: 'Topics', value: latestMonth.topicsExploredCount },
          { label: 'New Topics', value: latestMonth.newTopicsCount },
          { label: 'Active Days', value: latestMonth.activeDaysCount },
          { label: 'Saved Memories', value: latestMonth.savedMemoriesCount },
        ],
        samplePages: [],
        timeframeLabel: latestMonth.label,
        comparisonText: latestMonth.topicsComparison.displayLabel,
        ruleSummary: 'Monthly curiosity synthesis across local visits and saved memories',
      },
      actionTarget: {
        kind: 'topic',
        label: latestMonth.topTopics[0] ? `Open ${latestMonth.topTopics[0].name}` : 'View Monthly Report',
        topicId: latestMonth.topTopics[0]?.id,
        categoryId: topCat?.categoryId,
      },
      baseQualityScore: 76,
      entityKeys: [`monthly:${latestMonth.periodKey}`],
    });
  }

  const existingById = new Map(source.existingDiscoveries.map((d) => [d.id, d]));
  const feedbackProfile = buildFeedbackProfile(source.feedbackRecords);
  const { active, dismissed } = rankAndFilterDiscoveries({
    candidates,
    existingById,
    feedbackProfile,
    preferences: source.preferences,
    nowMs,
  });

  return {
    active,
    dismissed,
    sections: partitionFeedSections(active),
    weeklyReports,
    monthlyReports,
    insufficientData,
  };
}
