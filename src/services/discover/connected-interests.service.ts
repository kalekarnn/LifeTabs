import type {
  DiscoveryCandidate,
  DiscoveryConfidence,
  DiscoveryEvidencePage,
  DiscoveryGenerationContext,
} from './discover.types';

const DAY_MS = 24 * 60 * 60 * 1000;

function calibrateConfidence(score: number): DiscoveryConfidence {
  if (score >= 75) return 'high';
  if (score >= 52) return 'medium';
  return 'low';
}

/**
 * Generates CONNECTED_INTERESTS (co-occurring topics/categories) and
 * RECURRING_INTEREST (steady multi-day/multi-week persistence) discoveries.
 */
export function generateConnectedAndRecurringDiscoveries(
  ctx: DiscoveryGenerationContext
): DiscoveryCandidate[] {
  const candidates: DiscoveryCandidate[] = [];

  // 1. CONNECTED_INTERESTS from 30-day relatedTopicPairs
  const pairs = ctx.interestReport30.relatedTopicPairs.filter((p) => p.coOccurrenceCount >= 2);

  for (const pair of pairs.slice(0, 6)) {
    const srcTopic = ctx.topicsMap.get(pair.sourceId);
    const tgtTopic = ctx.topicsMap.get(pair.targetId);
    const catA = srcTopic?.categoryId ?? 'other';
    const catB = tgtTopic?.categoryId ?? 'other';
    if (ctx.hiddenCategoriesSet.has(catA) || ctx.hiddenCategoriesSet.has(catB)) continue;

    // Collect pages where both topics co-occur
    const sharedPagesMap = new Map<string, DiscoveryEvidencePage>();
    for (const v of ctx.recentVisits30) {
      const tids = v.topicIds ?? [];
      if (tids.includes(pair.sourceId) && tids.includes(pair.targetId)) {
        const cur = sharedPagesMap.get(v.normalizedUrl);
        if (cur) {
          cur.visitCount += 1;
          cur.lastVisitedAt = Math.max(cur.lastVisitedAt, v.visitTime);
        } else {
          sharedPagesMap.set(v.normalizedUrl, {
            title: v.title || v.domain,
            domain: v.domain,
            normalizedUrl: v.normalizedUrl,
            visitCount: 1,
            lastVisitedAt: v.visitTime,
          });
        }
      }
    }

    const samplePages = Array.from(sharedPagesMap.values())
      .sort((a, b) => b.visitCount - a.visitCount || b.lastVisitedAt - a.lastVisitedAt)
      .slice(0, 3);
    const domains = Array.from(new Set(samplePages.map((p) => p.domain)));

    const isCrossCategory = catA !== catB && catA !== 'other' && catB !== 'other';
    const catNames = Array.from(
      new Set([
        ctx.categoryMap.get(catA)?.name ?? catA,
        ctx.categoryMap.get(catB)?.name ?? catB,
      ])
    );
    const confidenceScore = Math.min(
      94,
      50 + Math.min(24, pair.coOccurrenceCount * 6) + Math.round(pair.strength * 14) + (isCrossCategory ? 6 : 0)
    );

    const [sortedA, sortedB] =
      pair.sourceId < pair.targetId
        ? [pair.sourceId, pair.targetId]
        : [pair.targetId, pair.sourceId];

    candidates.push({
      id: `CONNECTED_INTERESTS::${sortedA}::${sortedB}::${ctx.weekKey}`,
      type: 'CONNECTED_INTERESTS',
      section: 'connected',
      title: `${pair.sourceName} + ${pair.targetName}`,
      subtitle: isCrossCategory
        ? `Cross-category bridge (${catNames.join(' · ')})`
        : `${pair.coOccurrenceCount} co-occurring sessions & pages`,
      explanation: `${pair.sourceName} and ${pair.targetName} appeared together across ${pair.coOccurrenceCount} pages and browsing sessions over the last 30 days.`,
      whyShown: `Surfaced because these two topics frequently co-occur in your reading (connection strength ${Math.round(
        pair.strength * 100
      )}%).`,
      confidence: calibrateConfidence(confidenceScore),
      confidenceScore,
      relevanceScore: 0,
      generatedAt: ctx.nowMs,
      updatedAt: ctx.nowMs,
      expiresAt: ctx.nowMs + 14 * DAY_MS,
      periodStart: ctx.recent30Start,
      periodEnd: ctx.nowMs,
      periodKey: ctx.weekKey,
      relatedTopicIds: [pair.sourceId, pair.targetId],
      relatedTopicNames: [pair.sourceName, pair.targetName],
      relatedCategoryIds: Array.from(new Set([catA, catB])),
      relatedCategoryNames: catNames,
      relatedDomains: domains,
      relatedMemoryIds: [],
      evidence: {
        metrics: [
          { label: 'Co-occurrences', value: pair.coOccurrenceCount },
          { label: 'Strength', value: `${Math.round(pair.strength * 100)}%` },
          { label: 'Bridge', value: isCrossCategory ? 'Cross-Category' : catNames[0] ?? 'Same Category' },
        ],
        samplePages,
        timeframeLabel: 'Last 30 days',
        comparisonText: `${pair.coOccurrenceCount} shared appearances`,
        ruleSummary: 'Requires >= 2 co-occurrences across pages or sessions within 30 days',
      },
      actionTarget: {
        kind: 'topic',
        label: `Explore ${pair.sourceName}`,
        topicId: pair.sourceId,
        categoryId: catA,
      },
      secondaryActionTarget: {
        kind: 'topic',
        label: `Explore ${pair.targetName}`,
        topicId: pair.targetId,
        categoryId: catB,
      },
      baseQualityScore: Math.min(
        90,
        54 + pair.coOccurrenceCount * 5 + Math.round(pair.strength * 15) + (isCrossCategory ? 6 : 0)
      ),
      entityKeys: [`topic:${pair.sourceId}`, `topic:${pair.targetId}`],
    });
  }

  // 2. RECURRING_INTEREST from 30-day recurringInterests (multi-day persistence, >= 5 visits, >= 3 active days)
  for (const topic of ctx.interestReport30.recurringInterests.slice(0, 6)) {
    if (ctx.hiddenCategoriesSet.has(topic.categoryId)) continue;
    if (topic.visitCount < 5 || topic.activeDays < 3) continue;

    const sampleMap = new Map<string, DiscoveryEvidencePage>();
    for (const v of ctx.recentVisits30) {
      if (!(v.topicIds ?? []).includes(topic.id)) continue;
      const prev = sampleMap.get(v.normalizedUrl);
      if (prev) {
        prev.visitCount += 1;
        prev.lastVisitedAt = Math.max(prev.lastVisitedAt, v.visitTime);
      } else {
        sampleMap.set(v.normalizedUrl, {
          title: v.title || v.domain,
          domain: v.domain,
          normalizedUrl: v.normalizedUrl,
          visitCount: 1,
          lastVisitedAt: v.visitTime,
        });
      }
    }
    const samplePages = Array.from(sampleMap.values())
      .sort((a, b) => b.visitCount - a.visitCount || b.lastVisitedAt - a.lastVisitedAt)
      .slice(0, 3);
    const domains = Array.from(new Set(samplePages.map((p) => p.domain)));
    const catMeta = ctx.categoryMap.get(topic.categoryId);

    const confidenceScore = Math.min(
      95,
      54 + Math.min(20, topic.visitCount * 2) + Math.min(16, topic.activeDays * 3) + Math.min(10, topic.uniqueDomains * 3)
    );

    candidates.push({
      id: `RECURRING_INTEREST::${topic.id}::${ctx.monthKey}`,
      type: 'RECURRING_INTEREST',
      section: 'connected',
      title: `Recurring pillar: ${topic.name}`,
      subtitle: `${topic.activeDays} active days · ${topic.visitCount} visits across ${topic.uniqueDomains} domains`,
      explanation: `You consistently returned to ${topic.name} across ${topic.activeDays} separate days over the past month (${topic.visitCount} total visits).`,
      whyShown: `Surfaced because ${topic.name} maintained sustained engagement across >= 3 active days and >= 5 visits.`,
      confidence: calibrateConfidence(confidenceScore),
      confidenceScore,
      relevanceScore: 0,
      generatedAt: ctx.nowMs,
      updatedAt: ctx.nowMs,
      expiresAt: ctx.nowMs + 14 * DAY_MS,
      periodStart: ctx.recent30Start,
      periodEnd: ctx.nowMs,
      periodKey: ctx.monthKey,
      relatedTopicIds: [topic.id],
      relatedTopicNames: [topic.name],
      relatedCategoryIds: [topic.categoryId],
      relatedCategoryNames: [catMeta?.name ?? topic.categoryId],
      relatedDomains: domains,
      relatedMemoryIds: [],
      evidence: {
        metrics: [
          { label: '30d Visits', value: topic.visitCount },
          { label: 'Active Days', value: topic.activeDays },
          { label: 'Domains', value: topic.uniqueDomains },
        ],
        samplePages,
        timeframeLabel: 'Last 30 days',
        comparisonText: `${topic.activeDays} active days`,
        ruleSummary: 'Requires >= 5 visits across >= 3 separate days in 30-day window',
      },
      actionTarget: {
        kind: 'topic',
        label: `Open ${topic.name}`,
        topicId: topic.id,
        categoryId: topic.categoryId,
      },
      baseQualityScore: Math.min(
        88,
        52 + Math.min(18, topic.activeDays * 3) + Math.min(12, topic.visitCount) + (topic.important ? 8 : 0)
      ),
      entityKeys: [`topic:${topic.id}`],
    });
  }

  return candidates;
}
