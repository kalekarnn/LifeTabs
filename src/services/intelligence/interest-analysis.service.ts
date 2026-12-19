import { toLocalDateKey } from '../../utils/url';
import type {
  DomainFeedbackItem,
  ExplorationBreadthSummary,
  InterestAnalysisReport,
  PageTopicRecord,
  RevisitPatternItem,
  TopicPairRelationship,
  TopicStatus,
  TopicSummaryItem,
  TopicTimelinePoint,
} from './intelligence.types';
import type { InterestAnalysisContext } from './IntelligenceProvider';
import { getTopicDefinitionById } from './topic-normalization.service';

function formatHourSlot(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

function buildTopicTimeline(
  context: InterestAnalysisContext,
  records: PageTopicRecord[]
): TopicTimelinePoint[] {
  const { bounds } = context;

  if (bounds.granularity === 'hourly') {
    const slots = Array.from({ length: 24 }, (_, hour) => ({
      key: String(hour),
      label: formatHourSlot(hour),
      topicVisits: 0,
      topicSet: new Set<string>(),
    }));
    for (const rec of records) {
      if (rec.topicIds.length === 0) continue;
      const hr = new Date(rec.visitTime).getHours();
      const slot = slots[hr];
      if (slot) {
        slot.topicVisits += 1;
        for (const tid of rec.topicIds) slot.topicSet.add(tid);
      }
    }
    return slots.map((s) => ({
      key: s.key,
      label: s.label,
      topicVisits: s.topicVisits,
      uniqueTopics: s.topicSet.size,
    }));
  }

  // Daily buckets
  const byDay = new Map<string, { topicVisits: number; topicSet: Set<string> }>();
  const dayMs = 24 * 60 * 60 * 1000;
  const startDay = new Date(bounds.start);
  startDay.setHours(0, 0, 0, 0);
  const endDay = new Date(bounds.end);
  endDay.setHours(0, 0, 0, 0);
  const spanDays = Math.min(90, Math.max(1, Math.round((endDay.getTime() - startDay.getTime()) / dayMs) + 1));

  for (let i = 0; i < spanDays; i++) {
    const key = toLocalDateKey(startDay.getTime() + i * dayMs);
    byDay.set(key, { topicVisits: 0, topicSet: new Set() });
  }

  for (const rec of records) {
    if (rec.topicIds.length === 0) continue;
    const key = toLocalDateKey(rec.visitTime);
    const entry = byDay.get(key) ?? { topicVisits: 0, topicSet: new Set() };
    entry.topicVisits += 1;
    for (const tid of rec.topicIds) entry.topicSet.add(tid);
    byDay.set(key, entry);
  }

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => ({
      key,
      label: key.slice(5),
      topicVisits: val.topicVisits,
      uniqueTopics: val.topicSet.size,
    }));
}

function computeExplorationBreadth(
  topTopics: TopicSummaryItem[],
  totalTopicMentions: number
): ExplorationBreadthSummary {
  if (topTopics.length === 0 || totalTopicMentions === 0) {
    return {
      label: 'Focused',
      entropyScore: 0,
      activeTopicsCount: 0,
      topTopicConcentrationPct: 0,
      explanation: 'Insufficient topic activity in this range to measure breadth.',
    };
  }

  if (topTopics.length === 1) {
    return {
      label: 'Focused',
      entropyScore: 15,
      activeTopicsCount: 1,
      topTopicConcentrationPct: 100,
      explanation: `Activity concentrated entirely around ${topTopics[0].name}.`,
    };
  }

  let shannon = 0;
  for (const t of topTopics) {
    const p = t.visitCount / totalTopicMentions;
    if (p > 0) {
      shannon -= p * Math.log2(p);
    }
  }
  const maxEntropy = Math.log2(topTopics.length);
  const normalized = maxEntropy > 0 ? Math.round((shannon / maxEntropy) * 100) : 0;
  const topPct = Math.round((topTopics[0].visitCount / totalTopicMentions) * 100);

  let label: ExplorationBreadthSummary['label'] = 'Balanced';
  if (normalized < 55 || topPct >= 55) {
    label = 'Focused';
  } else if (normalized >= 78 && topTopics.length >= 4) {
    label = 'Broad';
  }

  const explanation =
    label === 'Focused'
      ? `Deep focus across ${topTopics.length} topics, led by ${topTopics[0].name} (${topPct}% of topic visits).`
      : label === 'Broad'
      ? `Wide exploration across ${topTopics.length} active topics with distributed curiosity.`
      : `Balanced mix across ${topTopics.length} topics, anchored by ${topTopics[0].name}.`;

  return {
    label,
    entropyScore: normalized,
    activeTopicsCount: topTopics.length,
    topTopicConcentrationPct: topPct,
    explanation,
  };
}

/**
 * Deterministic local interest analysis over indexed PageTopicRecords & Topic catalog.
 */
export function analyzeInterestsFromRecords(
  context: InterestAnalysisContext
): InterestAnalysisReport {
  const {
    currentPageTopics,
    previousPageTopics,
    currentVisits,
    topicsCatalog,
    domainsCatalog,
    categoryOverrides,
    topicOverrides,
    bounds,
    categoryFilter,
  } = context;

  const overrideMap = new Map(categoryOverrides.map((o) => [o.domain, o]));
  const excludedDomains = categoryOverrides
    .filter((o) => o.excludedFromIntelligence)
    .map((o) => o.domain);
  const excludedSet = new Set(excludedDomains);

  const catalogMap = new Map(topicsCatalog.map((t) => [t.id, t]));
  const importantSet = new Set<string>(
    topicsCatalog.filter((t) => t.important).map((t) => t.id)
  );
  const customSet = new Set<string>(
    topicsCatalog.filter((t) => t.isCustom).map((t) => t.id)
  );
  for (const ov of topicOverrides) {
    if (ov.action === 'important') {
      importantSet.add(ov.topicId);
    }
  }

  const filteredCurrent = currentPageTopics.filter((rec) => {
    if (excludedSet.has(rec.domain)) return false;
    if (categoryFilter && rec.primaryCategoryId !== categoryFilter) return false;
    return true;
  });

  const filteredPrevious = previousPageTopics.filter((rec) => {
    if (excludedSet.has(rec.domain)) return false;
    if (categoryFilter && rec.primaryCategoryId !== categoryFilter) return false;
    return true;
  });

  // Aggregate current period topic counts
  const curStats = new Map<
    string,
    {
      name: string;
      categoryId: string;
      count: number;
      domains: Set<string>;
      days: Set<string>;
      firstInPeriod: number;
      lastInPeriod: number;
    }
  >();

  const pairCounts = new Map<string, number>();

  for (const rec of filteredCurrent) {
    const dayKey = toLocalDateKey(rec.visitTime);
    const uniqueTopicsInPage = Array.from(new Set(rec.topicIds));

    uniqueTopicsInPage.forEach((topicId, idx) => {
      const catalog = catalogMap.get(topicId);
      const def = getTopicDefinitionById(topicId);
      const name = catalog?.name ?? rec.topicNames[idx] ?? def?.name ?? topicId;
      const categoryId = catalog?.categoryId ?? def?.categoryId ?? rec.primaryCategoryId;

      const existing = curStats.get(topicId);
      if (existing) {
        existing.count += 1;
        existing.domains.add(rec.domain);
        existing.days.add(dayKey);
        existing.firstInPeriod = Math.min(existing.firstInPeriod, rec.visitTime);
        existing.lastInPeriod = Math.max(existing.lastInPeriod, rec.visitTime);
      } else {
        curStats.set(topicId, {
          name,
          categoryId,
          count: 1,
          domains: new Set([rec.domain]),
          days: new Set([dayKey]),
          firstInPeriod: rec.visitTime,
          lastInPeriod: rec.visitTime,
        });
      }
    });

    // Co-occurring topic pairs within the same page visit
    if (uniqueTopicsInPage.length >= 2) {
      for (let i = 0; i < uniqueTopicsInPage.length; i++) {
        for (let j = i + 1; j < uniqueTopicsInPage.length; j++) {
          const [a, b] = [uniqueTopicsInPage[i], uniqueTopicsInPage[j]].sort();
          const key = `${a}::${b}`;
          pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
        }
      }
    }
  }

  // Aggregate previous period topic counts
  const prevCounts = new Map<string, number>();
  for (const rec of filteredPrevious) {
    for (const topicId of Array.from(new Set(rec.topicIds))) {
      prevCounts.set(topicId, (prevCounts.get(topicId) ?? 0) + 1);
    }
  }

  let totalTopicMentions = 0;
  const topicSummaries: TopicSummaryItem[] = [];

  for (const [topicId, stats] of curStats.entries()) {
    totalTopicMentions += stats.count;
    const catalog = catalogMap.get(topicId);
    const def = getTopicDefinitionById(topicId);
    const parentTopicId = catalog?.parentTopicId ?? def?.parentTopicId;
    const parentTopicName = parentTopicId
      ? catalogMap.get(parentTopicId)?.name ?? getTopicDefinitionById(parentTopicId)?.name
      : undefined;

    const prevCount = prevCounts.get(topicId) ?? 0;
    const firstSeenEver = catalog?.firstSeenAt ?? stats.firstInPeriod;
    const isNewInPeriod = firstSeenEver >= bounds.start && firstSeenEver <= bounds.end;

    let trendPercent: number | null = null;
    let trendLabel = 'Steady';
    let status: TopicStatus = 'steady';

    if (bounds.hasComparison) {
      if (prevCount === 0) {
        trendLabel = isNewInPeriod ? 'New topic' : 'Active';
        if (stats.count >= 2 && isNewInPeriod) {
          status = 'new';
        }
      } else {
        trendPercent = Math.round(((stats.count - prevCount) / prevCount) * 100);
        const sign = trendPercent > 0 ? '+' : '';
        trendLabel = `${sign}${trendPercent}%`;

        if (stats.count >= 3 && stats.count >= prevCount + 2 && trendPercent >= 35) {
          status = 'emerging';
        } else if (prevCount >= 4 && stats.count <= Math.floor(prevCount * 0.5)) {
          status = 'declining';
        }
      }
    }

    if (
      status === 'steady' &&
      (stats.count >= 3 && (stats.days.size >= 2 || stats.domains.size >= 2 || stats.count >= 4))
    ) {
      status = 'recurring';
    } else if (status === 'steady' && isNewInPeriod) {
      status = 'new';
    }

    topicSummaries.push({
      id: topicId,
      name: stats.name,
      categoryId: stats.categoryId,
      parentTopicId,
      parentTopicName,
      visitCount: stats.count,
      previousVisitCount: prevCount,
      uniqueDomains: stats.domains.size,
      activeDays: stats.days.size,
      trendPercent,
      trendLabel,
      status,
      important: importantSet.has(topicId),
      isCustom: customSet.has(topicId),
      firstSeenAt: firstSeenEver,
      lastSeenAt: stats.lastInPeriod,
    });
  }

  // Also check topics with strong baseline in previous period that dropped noticeably in current period
  if (bounds.hasComparison) {
    for (const [topicId, prevCount] of prevCounts.entries()) {
      if (curStats.has(topicId) || prevCount < 4) continue;
      const catalog = catalogMap.get(topicId);
      const def = getTopicDefinitionById(topicId);
      topicSummaries.push({
        id: topicId,
        name: catalog?.name ?? def?.name ?? topicId,
        categoryId: catalog?.categoryId ?? def?.categoryId ?? 'other',
        parentTopicId: catalog?.parentTopicId ?? def?.parentTopicId,
        visitCount: 0,
        previousVisitCount: prevCount,
        uniqueDomains: 0,
        activeDays: 0,
        trendPercent: -100,
        trendLabel: 'Lower than prior baseline',
        status: 'declining',
        important: importantSet.has(topicId),
        isCustom: customSet.has(topicId),
        firstSeenAt: catalog?.firstSeenAt ?? bounds.prevStart,
        lastSeenAt: catalog?.lastSeenAt ?? bounds.prevEnd,
      });
    }
  }

  const activeTopics = topicSummaries
    .filter((t) => t.visitCount > 0)
    .sort((a, b) => {
      if (a.important !== b.important) return a.important ? -1 : 1;
      return b.visitCount - a.visitCount;
    });

  const recurringInterests = activeTopics
    .filter((t) => t.visitCount >= 3 && (t.activeDays >= 2 || t.uniqueDomains >= 2 || t.visitCount >= 4))
    .slice(0, 6);

  const emergingInterests = activeTopics
    .filter(
      (t) =>
        t.status === 'emerging' ||
        (bounds.hasComparison &&
          t.previousVisitCount === 0 &&
          t.visitCount >= 3)
    )
    .slice(0, 6);

  const decliningInterests = topicSummaries
    .filter((t) => t.status === 'declining' && t.previousVisitCount >= 4)
    .sort((a, b) => b.previousVisitCount - a.previousVisitCount)
    .slice(0, 4);

  const discoveredTopics = activeTopics
    .filter((t) => t.firstSeenAt >= bounds.start && t.firstSeenAt <= bounds.end)
    .sort((a, b) => b.firstSeenAt - a.firstSeenAt)
    .slice(0, 8);

  // Build related topic co-occurrence pairs
  const maxPairCount = Math.max(1, ...Array.from(pairCounts.values()));
  const relatedTopicPairs: TopicPairRelationship[] = Array.from(pairCounts.entries())
    .map(([key, count]) => {
      const [sourceId, targetId] = key.split('::');
      const sourceName =
        curStats.get(sourceId)?.name ?? getTopicDefinitionById(sourceId)?.name ?? sourceId;
      const targetName =
        curStats.get(targetId)?.name ?? getTopicDefinitionById(targetId)?.name ?? targetId;
      return {
        sourceId,
        sourceName,
        targetId,
        targetName,
        coOccurrenceCount: count,
        strength: Math.round((count / maxPairCount) * 100) / 100,
      };
    })
    .filter((p) => p.coOccurrenceCount >= 1)
    .sort((a, b) => b.coOccurrenceCount - a.coOccurrenceCount)
    .slice(0, 8);

  // Revisit patterns (domains, topics, and specific URLs visited >= 2 times)
  const revisitPatterns: RevisitPatternItem[] = [];
  const urlCounts = new Map<string, { title: string; domain: string; count: number }>();
  for (const v of currentVisits) {
    if (v.isExcluded || excludedSet.has(v.domain)) continue;
    const prev = urlCounts.get(v.normalizedUrl);
    if (prev) {
      prev.count += 1;
    } else {
      urlCounts.set(v.normalizedUrl, { title: v.title, domain: v.domain, count: 1 });
    }
  }
  for (const [, info] of urlCounts.entries()) {
    if (info.count >= 2) {
      revisitPatterns.push({
        kind: 'page',
        label: info.title,
        subtitle: info.domain,
        count: info.count,
      });
    }
  }
  for (const t of recurringInterests.slice(0, 3)) {
    revisitPatterns.push({
      kind: 'topic',
      label: t.name,
      subtitle: `${t.uniqueDomains} ${t.uniqueDomains === 1 ? 'website' : 'websites'} · ${t.activeDays} ${t.activeDays === 1 ? 'day' : 'days'}`,
      count: t.visitCount,
    });
  }
  revisitPatterns.sort((a, b) => b.count - a.count);

  // Build domain feedback review items (per-domain classification transparency & topic controls)
  const domainMap = new Map(domainsCatalog.map((d) => [d.domain, d]));
  const domainGrouped = new Map<
    string,
    {
      records: PageTopicRecord[];
      topicMap: Map<string, { id: string; name: string; count: number }>;
    }
  >();

  for (const rec of filteredCurrent) {
    let entry = domainGrouped.get(rec.domain);
    if (!entry) {
      entry = { records: [], topicMap: new Map() };
      domainGrouped.set(rec.domain, entry);
    }
    entry.records.push(rec);
    rec.topicIds.forEach((tid, idx) => {
      const name = catalogMap.get(tid)?.name ?? rec.topicNames[idx] ?? tid;
      const cur = entry!.topicMap.get(tid);
      if (cur) {
        cur.count += 1;
      } else {
        entry!.topicMap.set(tid, { id: tid, name, count: 1 });
      }
    });
  }

  const domainFeedbackItems: DomainFeedbackItem[] = Array.from(domainGrouped.entries())
    .map(([domain, info]) => {
      const latest = info.records[0];
      const storedDomain = domainMap.get(domain);
      const ov = overrideMap.get(domain);
      return {
        domain,
        displayName: storedDomain?.displayName ?? domain,
        categoryId: ov?.categoryId ?? storedDomain?.categoryId ?? latest.primaryCategoryId,
        classificationConfidence: latest.confidence,
        classificationMethod: latest.method,
        classificationReason: latest.reason,
        isManualOverride: Boolean(ov && !ov.isConfirmed) || latest.isManualOverride,
        excludedFromIntelligence: Boolean(ov?.excludedFromIntelligence),
        topics: Array.from(info.topicMap.values())
          .sort((a, b) => b.count - a.count)
          .slice(0, 6)
          .map((t) => ({
            id: t.id,
            name: t.name,
            important: importantSet.has(t.id),
            isCustom: customSet.has(t.id),
          })),
        visitCount: info.records.length,
      };
    })
    .sort((a, b) => b.visitCount - a.visitCount)
    .slice(0, 20);

  return {
    topTopics: activeTopics.slice(0, 10),
    recurringInterests,
    emergingInterests,
    decliningInterests,
    discoveredTopics,
    topicTimeline: buildTopicTimeline(context, filteredCurrent),
    relatedTopicPairs,
    explorationBreadth: computeExplorationBreadth(activeTopics, totalTopicMentions),
    revisitPatterns: revisitPatterns.slice(0, 6),
    excludedDomains,
    domainFeedbackItems,
    processedVisitsCount: filteredCurrent.length,
    totalTopicsCount: activeTopics.length,
    insufficientData: filteredCurrent.length < 3 || activeTopics.length === 0,
  };
}
