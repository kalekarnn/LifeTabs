import type {
  DiscoveryCandidate,
  DiscoveryConfidence,
  DiscoveryEvidencePage,
  DiscoveryGenerationContext,
} from './discover.types';
import type { Visit } from '../../types/lifetabs';

const DAY_MS = 24 * 60 * 60 * 1000;

function calibrateConfidence(score: number): DiscoveryConfidence {
  if (score >= 75) return 'high';
  if (score >= 52) return 'medium';
  return 'low';
}

function samplePagesByTopic(visits: Visit[], topicId: string): DiscoveryEvidencePage[] {
  const byUrl = new Map<string, DiscoveryEvidencePage>();
  for (const v of visits) {
    if (!(v.topicIds ?? []).includes(topicId)) continue;
    const prev = byUrl.get(v.normalizedUrl);
    if (prev) {
      prev.visitCount += 1;
      if (v.visitTime > prev.lastVisitedAt) {
        prev.lastVisitedAt = v.visitTime;
        prev.title = v.title || prev.title;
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
    .slice(0, 3);
}

/**
 * Generates NEW_TOPIC, CATEGORY_EXPLORATION, and TOPIC_DIVERSITY discoveries.
 * Carefully distinguishes genuinely new live exploration from older imported history.
 */
export function generateNewExplorationDiscoveries(
  ctx: DiscoveryGenerationContext
): DiscoveryCandidate[] {
  const candidates: DiscoveryCandidate[] = [];

  // Map earliest timestamp across ALL stored visits per topic to avoid calling imported backlog topics "new"
  const topicFirstSeen = new Map<string, { firstTime: number; hasLiveRecent: boolean }>();
  for (const v of ctx.allEligibleVisits) {
    const isLiveRecent = v.visitTime >= ctx.recent7Start && v.isImported !== true;
    for (const tid of v.topicIds ?? []) {
      const cur = topicFirstSeen.get(tid);
      if (cur) {
        if (v.visitTime < cur.firstTime) cur.firstTime = v.visitTime;
        if (isLiveRecent) cur.hasLiveRecent = true;
      } else {
        topicFirstSeen.set(tid, {
          firstTime: v.visitTime,
          hasLiveRecent: v.visitTime >= ctx.recent7Start && v.isImported !== true,
        });
      }
    }
  }

  // Fallback for datasets where visits don't carry isImported flags explicitly (test fixtures / live browsing)
  const hasExplicitImportedFlags = ctx.allEligibleVisits.some((v) => v.isImported === true);

  for (const topic of ctx.interestReport7.discoveredTopics) {
    if (ctx.hiddenCategoriesSet.has(topic.categoryId)) continue;
    if (topic.visitCount < 2) continue;

    const firstMeta = topicFirstSeen.get(topic.id);
    if (firstMeta && firstMeta.firstTime < ctx.recent7Start) {
      // Seen in earlier stored history — not a first-time discovery
      continue;
    }
    if (hasExplicitImportedFlags && firstMeta && !firstMeta.hasLiveRecent) {
      // Only appeared inside historical imports in the last 7 days; don't label as newly discovered today
      continue;
    }

    const catMeta = ctx.categoryMap.get(topic.categoryId);
    const samplePages = samplePagesByTopic(ctx.recentVisits7, topic.id);
    const domains = Array.from(new Set(samplePages.map((p) => p.domain)));
    const confidenceScore = Math.min(
      90,
      46 + Math.min(20, topic.visitCount * 5) + Math.min(16, topic.uniqueDomains * 8)
    );

    candidates.push({
      id: `NEW_TOPIC::${topic.id}::${ctx.weekKey}`,
      type: 'NEW_TOPIC',
      section: 'new',
      title: `New interest: ${topic.name}`,
      subtitle: `${topic.visitCount} visits across ${topic.uniqueDomains} ${
        topic.uniqueDomains === 1 ? 'source' : 'sources'
      }`,
      explanation: `You began exploring ${topic.name} for the first time this week, opening ${topic.visitCount} pages across ${topic.uniqueDomains} ${
        topic.uniqueDomains === 1 ? 'domain' : 'domains'
      }.`,
      whyShown: `Surfaced because ${topic.name} had zero prior visits in your local history before this week.`,
      confidence: calibrateConfidence(confidenceScore),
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
          { label: 'Visits', value: topic.visitCount },
          { label: 'Domains', value: topic.uniqueDomains },
          { label: 'Prior History', value: '0 visits' },
        ],
        samplePages,
        timeframeLabel: 'Last 7 days',
        comparisonText: 'First appearance in local history',
        ruleSummary: 'Requires >= 2 visits in current 7-day window and 0 prior historical visits',
      },
      actionTarget: {
        kind: 'topic',
        label: `View ${topic.name}`,
        topicId: topic.id,
        categoryId: topic.categoryId,
      },
      baseQualityScore: Math.min(
        89,
        55 + topic.visitCount * 4 + topic.uniqueDomains * 6 + (topic.important ? 6 : 0)
      ),
      entityKeys: [`topic:${topic.id}`],
    });
  }

  // CATEGORY_EXPLORATION: New or re-emerged category with >= 3 visits across >= 2 domains
  const recentCatStats = new Map<
    string,
    { visits: number; domains: Set<string>; pages: DiscoveryEvidencePage[] }
  >();
  const priorCatCounts = new Map<string, number>();

  for (const v of ctx.recentVisits7) {
    if (!v.categoryId || v.categoryId === 'other' || ctx.hiddenCategoriesSet.has(v.categoryId)) {
      continue;
    }
    const cur = recentCatStats.get(v.categoryId) ?? {
      visits: 0,
      domains: new Set<string>(),
      pages: [],
    };
    cur.visits += 1;
    cur.domains.add(v.domain);
    if (cur.pages.length < 3 && !cur.pages.some((p) => p.normalizedUrl === v.normalizedUrl)) {
      cur.pages.push({
        title: v.title || v.domain,
        domain: v.domain,
        normalizedUrl: v.normalizedUrl,
        visitCount: 1,
        lastVisitedAt: v.visitTime,
      });
    }
    recentCatStats.set(v.categoryId, cur);
  }

  for (const v of ctx.prevVisits7) {
    if (v.categoryId && v.categoryId !== 'other') {
      priorCatCounts.set(v.categoryId, (priorCatCounts.get(v.categoryId) ?? 0) + 1);
    }
  }

  for (const [catId, stat] of recentCatStats.entries()) {
    const prev = priorCatCounts.get(catId) ?? 0;
    if (stat.visits < 3 || stat.domains.size < 2 || prev > 1) continue;

    const catMeta = ctx.categoryMap.get(catId);
    const catName = catMeta?.name ?? catId;
    const confidenceScore = Math.min(86, 52 + stat.visits * 3 + stat.domains.size * 5);

    candidates.push({
      id: `CATEGORY_EXPLORATION::${catId}::${ctx.weekKey}`,
      type: 'CATEGORY_EXPLORATION',
      section: 'new',
      title: `Exploring ${catName}`,
      subtitle: `${stat.visits} visits across ${stat.domains.size} domains this week`,
      explanation: `You opened ${stat.domains.size} different websites in ${catName} (${stat.visits} total visits), compared to ${prev} ${
        prev === 1 ? 'visit' : 'visits'
      } in the prior week.`,
      whyShown: `Surfaced because ${catName} expanded to ${stat.domains.size} domains from minimal recent activity.`,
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
      relatedCategoryIds: [catId],
      relatedCategoryNames: [catName],
      relatedDomains: Array.from(stat.domains),
      relatedMemoryIds: [],
      evidence: {
        metrics: [
          { label: '7d Visits', value: stat.visits },
          { label: 'Domains', value: stat.domains.size },
          { label: 'Prior 7d', value: prev },
        ],
        samplePages: stat.pages,
        timeframeLabel: 'Last 7 days',
        comparisonText: `${prev} -> ${stat.visits} visits`,
        ruleSummary: 'Requires >= 3 visits across >= 2 domains with <= 1 prior-week visit',
      },
      actionTarget: {
        kind: 'category',
        label: `Open ${catName}`,
        categoryId: catId,
      },
      baseQualityScore: Math.min(84, 54 + stat.visits * 2 + stat.domains.size * 4),
      entityKeys: [`category:${catId}`],
    });
  }

  // TOPIC_DIVERSITY: Grounded multi-category curiosity breadth summary
  const breadth = ctx.interestReport7.explorationBreadth;
  const activeCatCount = recentCatStats.size;
  if (
    ctx.recentVisits7.length >= 10 &&
    breadth.activeTopicsCount >= 5 &&
    activeCatCount >= 3
  ) {
    const confidenceScore = Math.min(92, 58 + Math.min(20, breadth.activeTopicsCount * 2) + Math.min(14, activeCatCount * 3));
    candidates.push({
      id: `TOPIC_DIVERSITY::${ctx.weekKey}`,
      type: 'TOPIC_DIVERSITY',
      section: 'today',
      title: `${breadth.label} curiosity across ${activeCatCount} domains of knowledge`,
      subtitle: `${breadth.activeTopicsCount} topics · ${breadth.entropyScore}/100 breadth index`,
      explanation: `This week spanned ${breadth.activeTopicsCount} topics across ${activeCatCount} categories (${breadth.explanation}).`,
      whyShown: `Surfaced because your reading spanned at least 5 topics across 3 or more distinct categories.`,
      confidence: calibrateConfidence(confidenceScore),
      confidenceScore,
      relevanceScore: 0,
      generatedAt: ctx.nowMs,
      updatedAt: ctx.nowMs,
      expiresAt: ctx.nowMs + 7 * DAY_MS,
      periodStart: ctx.recent7Start,
      periodEnd: ctx.nowMs,
      periodKey: ctx.weekKey,
      relatedTopicIds: ctx.interestReport7.topTopics.slice(0, 3).map((t) => t.id),
      relatedTopicNames: ctx.interestReport7.topTopics.slice(0, 3).map((t) => t.name),
      relatedCategoryIds: Array.from(recentCatStats.keys()).slice(0, 4),
      relatedCategoryNames: Array.from(recentCatStats.keys())
        .slice(0, 4)
        .map((cid) => ctx.categoryMap.get(cid)?.name ?? cid),
      relatedDomains: [],
      relatedMemoryIds: [],
      evidence: {
        metrics: [
          { label: 'Active Topics', value: breadth.activeTopicsCount },
          { label: 'Categories', value: activeCatCount },
          { label: 'Diversity Score', value: `${breadth.entropyScore}/100` },
          { label: 'Top Topic Share', value: `${breadth.topTopicConcentrationPct}%` },
        ],
        samplePages: [],
        timeframeLabel: 'Last 7 days',
        comparisonText: `${breadth.label} exploration pattern`,
        ruleSummary: 'Requires >= 10 visits, >= 5 topics, and >= 3 categories in last 7 days',
      },
      actionTarget: {
        kind: 'topic',
        label: 'View Top Topic',
        topicId: ctx.interestReport7.topTopics[0]?.id,
        categoryId: ctx.interestReport7.topTopics[0]?.categoryId,
      },
      baseQualityScore: Math.min(82, 50 + breadth.activeTopicsCount * 2 + activeCatCount * 4),
      entityKeys: [`diversity:${ctx.weekKey}`],
    });
  }

  return candidates;
}
