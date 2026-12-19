import type {
  DiscoveryCandidate,
  DiscoveryConfidence,
  DiscoveryEvidencePage,
  DiscoveryGenerationContext,
} from './discover.types';
import type { TopicSummaryItem, Visit } from '../../types/lifetabs';

const DAY_MS = 24 * 60 * 60 * 1000;

function calibrateConfidence(score: number): DiscoveryConfidence {
  if (score >= 75) return 'high';
  if (score >= 52) return 'medium';
  return 'low';
}

function collectSamplePagesForTopic(
  visits: Visit[],
  topicId: string,
  limit = 3
): DiscoveryEvidencePage[] {
  const byUrl = new Map<string, DiscoveryEvidencePage>();
  for (const v of visits) {
    if (!(v.topicIds ?? []).includes(topicId)) continue;
    const existing = byUrl.get(v.normalizedUrl);
    if (existing) {
      existing.visitCount += 1;
      if (v.visitTime > existing.lastVisitedAt) {
        existing.lastVisitedAt = v.visitTime;
        existing.title = v.title || existing.title;
      }
    } else {
      byUrl.set(v.normalizedUrl, {
        title: v.title || v.domain,
        domain: v.domain,
        normalizedUrl: v.normalizedUrl,
        visitCount: 1,
        lastVisitedAt: v.visitTime,
      });
    }
  }
  return Array.from(byUrl.values())
    .sort((a, b) => b.visitCount - a.visitCount || b.lastVisitedAt - a.lastVisitedAt)
    .slice(0, limit);
}

function collectSamplePagesForCategory(
  visits: Visit[],
  categoryId: string,
  limit = 3
): DiscoveryEvidencePage[] {
  const byUrl = new Map<string, DiscoveryEvidencePage>();
  for (const v of visits) {
    if (v.categoryId !== categoryId) continue;
    const existing = byUrl.get(v.normalizedUrl);
    if (existing) {
      existing.visitCount += 1;
      if (v.visitTime > existing.lastVisitedAt) {
        existing.lastVisitedAt = v.visitTime;
        existing.title = v.title || existing.title;
      }
    } else {
      byUrl.set(v.normalizedUrl, {
        title: v.title || v.domain,
        domain: v.domain,
        normalizedUrl: v.normalizedUrl,
        visitCount: 1,
        lastVisitedAt: v.visitTime,
      });
    }
  }
  return Array.from(byUrl.values())
    .sort((a, b) => b.visitCount - a.visitCount || b.lastVisitedAt - a.lastVisitedAt)
    .slice(0, limit);
}

function isEligibleTrendingTopic(topic: TopicSummaryItem): boolean {
  // Strict anti-false-positive guard: never trigger from 1-2 isolated visits
  if (topic.visitCount < 4) return false;
  if (topic.uniqueDomains < 2 && topic.activeDays < 2) return false;

  const delta = topic.visitCount - topic.previousVisitCount;
  if (topic.previousVisitCount === 0) {
    return topic.visitCount >= 5 && (topic.uniqueDomains >= 2 || topic.activeDays >= 2);
  }
  const pct = ((topic.visitCount - topic.previousVisitCount) / topic.previousVisitCount) * 100;
  return delta >= 3 && pct >= 35;
}

/**
 * Generates TRENDING_TOPIC and INTEREST_SHIFT discoveries using Phase 4 interest analysis
 * combined with strict minimum sample thresholds.
 */
export function generateTrendingAndShiftDiscoveries(
  ctx: DiscoveryGenerationContext
): DiscoveryCandidate[] {
  const candidates: DiscoveryCandidate[] = [];

  const topicPool = [
    ...ctx.interestReport7.emergingInterests,
    ...ctx.interestReport7.topTopics,
  ];
  const seenTopicIds = new Set<string>();

  for (const topic of topicPool) {
    if (seenTopicIds.has(topic.id)) continue;
    seenTopicIds.add(topic.id);

    if (ctx.hiddenCategoriesSet.has(topic.categoryId)) continue;
    if (!isEligibleTrendingTopic(topic)) continue;

    const delta = topic.visitCount - topic.previousVisitCount;
    const pct =
      topic.previousVisitCount > 0
        ? Math.round((delta / topic.previousVisitCount) * 100)
        : null;
    const catMeta = ctx.categoryMap.get(topic.categoryId);
    const samplePages = collectSamplePagesForTopic(ctx.recentVisits7, topic.id, 3);
    const domains = Array.from(new Set(samplePages.map((p) => p.domain)));

    const confidenceScore = Math.min(
      96,
      Math.round(
        48 +
          Math.min(22, topic.visitCount * 2) +
          Math.min(14, topic.uniqueDomains * 4) +
          Math.min(12, topic.activeDays * 4)
      )
    );
    const confidence = calibrateConfidence(confidenceScore);

    const growthCopy =
      pct !== null
        ? `up ${pct}% vs the previous 7 days (${topic.previousVisitCount} -> ${topic.visitCount} visits)`
        : `${topic.visitCount} visits across ${topic.uniqueDomains} sources this week`;

    candidates.push({
      id: `TRENDING_TOPIC::${topic.id}::${ctx.weekKey}`,
      type: 'TRENDING_TOPIC',
      section: 'trending',
      title: `${topic.name} activity is accelerating`,
      subtitle:
        pct !== null
          ? `+${pct}% vs prior week across ${topic.uniqueDomains} ${
              topic.uniqueDomains === 1 ? 'domain' : 'domains'
            }`
          : `${topic.visitCount} visits across ${topic.uniqueDomains} domains`,
      explanation: `You engaged with ${topic.name} ${growthCopy}, spanning ${topic.activeDays} active ${
        topic.activeDays === 1 ? 'day' : 'days'
      }.`,
      whyShown: `Surfaced because ${topic.name} met the trending threshold (>= 4 visits, >= +35% growth, multiple days or domains).`,
      confidence,
      confidenceScore,
      relevanceScore: 0,
      generatedAt: ctx.nowMs,
      updatedAt: ctx.nowMs,
      expiresAt: ctx.nowMs + 10 * DAY_MS,
      periodStart: ctx.recent7Start,
      periodEnd: ctx.nowMs,
      periodKey: ctx.weekKey,
      relatedTopicIds: [topic.id],
      relatedTopicNames: [topic.name],
      relatedCategoryIds: [topic.categoryId],
      relatedCategoryNames: [catMeta?.name ?? topic.categoryId],
      relatedDomains: domains,
      relatedMemoryIds: [],
      evidence: {
        metrics: [
          { label: '7d Visits', value: topic.visitCount },
          { label: 'Prior 7d', value: topic.previousVisitCount },
          { label: 'Domains', value: topic.uniqueDomains },
          { label: 'Active Days', value: topic.activeDays },
        ],
        samplePages,
        timeframeLabel: 'Last 7 days vs prior 7 days',
        comparisonText: pct !== null ? `+${pct}% (+${delta} visits)` : `${topic.visitCount} visits`,
        ruleSummary: 'Requires >= 4 visits, >= 2 domains or active days, and >= 35% increase',
      },
      actionTarget: {
        kind: 'topic',
        label: `Explore ${topic.name}`,
        topicId: topic.id,
        categoryId: topic.categoryId,
      },
      baseQualityScore: Math.min(
        95,
        58 + (pct ? Math.min(18, Math.round(pct / 8)) : 14) + topic.uniqueDomains * 4 + (topic.important ? 8 : 0)
      ),
      entityKeys: [`topic:${topic.id}`],
    });
  }

  // Detect INTEREST_SHIFT between current 7d and previous 7d category share
  const curTotal = ctx.recentVisits7.length;
  const prevTotal = ctx.prevVisits7.length;
  if (curTotal >= 8 && prevTotal >= 6) {
    const curCatCounts = new Map<string, number>();
    const prevCatCounts = new Map<string, number>();
    for (const v of ctx.recentVisits7) {
      if (v.categoryId && v.categoryId !== 'other') {
        curCatCounts.set(v.categoryId, (curCatCounts.get(v.categoryId) ?? 0) + 1);
      }
    }
    for (const v of ctx.prevVisits7) {
      if (v.categoryId && v.categoryId !== 'other') {
        prevCatCounts.set(v.categoryId, (prevCatCounts.get(v.categoryId) ?? 0) + 1);
      }
    }

    let bestShift: {
      catId: string;
      curPct: number;
      prevPct: number;
      shareDelta: number;
      curCount: number;
      prevCount: number;
    } | null = null;

    for (const [catId, curCount] of curCatCounts.entries()) {
      if (ctx.hiddenCategoriesSet.has(catId)) continue;
      if (curCount < 5) continue;
      const prevCount = prevCatCounts.get(catId) ?? 0;
      const curPct = Math.round((curCount / curTotal) * 100);
      const prevPct = Math.round((prevCount / prevTotal) * 100);
      const shareDelta = curPct - prevPct;
      if (shareDelta >= 12 && (!bestShift || shareDelta > bestShift.shareDelta)) {
        bestShift = { catId, curPct, prevPct, shareDelta, curCount, prevCount };
      }
    }

    if (bestShift) {
      const catMeta = ctx.categoryMap.get(bestShift.catId);
      const catName = catMeta?.name ?? bestShift.catId;
      const samplePages = collectSamplePagesForCategory(ctx.recentVisits7, bestShift.catId, 3);
      const domains = Array.from(new Set(samplePages.map((p) => p.domain)));
      const confidenceScore = Math.min(90, 56 + Math.min(20, bestShift.curCount * 2) + Math.min(14, bestShift.shareDelta));

      candidates.push({
        id: `INTEREST_SHIFT::${bestShift.catId}::${ctx.weekKey}`,
        type: 'INTEREST_SHIFT',
        section: 'trending',
        title: `Focus shifted toward ${catName}`,
        subtitle: `${bestShift.curPct}% of recent reading vs ${bestShift.prevPct}% last week`,
        explanation: `${catName} grew from ${bestShift.prevPct}% (${bestShift.prevCount} visits) to ${bestShift.curPct}% (${bestShift.curCount} visits) of your local browsing this week.`,
        whyShown: `Surfaced because ${catName} gained +${bestShift.shareDelta} percentage points in weekly category share.`,
        confidence: calibrateConfidence(confidenceScore),
        confidenceScore,
        relevanceScore: 0,
        generatedAt: ctx.nowMs,
        updatedAt: ctx.nowMs,
        expiresAt: ctx.nowMs + 10 * DAY_MS,
        periodStart: ctx.recent7Start,
        periodEnd: ctx.nowMs,
        periodKey: ctx.weekKey,
        relatedTopicIds: [],
        relatedTopicNames: [],
        relatedCategoryIds: [bestShift.catId],
        relatedCategoryNames: [catName],
        relatedDomains: domains,
        relatedMemoryIds: [],
        evidence: {
          metrics: [
            { label: 'This Week Share', value: `${bestShift.curPct}%` },
            { label: 'Last Week Share', value: `${bestShift.prevPct}%` },
            { label: 'Share Delta', value: `+${bestShift.shareDelta} pts` },
            { label: '7d Visits', value: bestShift.curCount },
          ],
          samplePages,
          timeframeLabel: 'Last 7 days vs prior 7 days',
          comparisonText: `+${bestShift.shareDelta} percentage points`,
          ruleSummary: 'Requires >= 5 category visits and >= +12 pts share shift vs prior week',
        },
        actionTarget: {
          kind: 'category',
          label: `Explore ${catName}`,
          categoryId: bestShift.catId,
        },
        baseQualityScore: Math.min(88, 60 + bestShift.shareDelta),
        entityKeys: [`category:${bestShift.catId}`],
      });
    }
  }

  return candidates;
}
