import { buildRediscoveryFromItems } from '../memory/memory-rediscovery.service';
import type { MemoryItem, Visit } from '../../types/lifetabs';
import type {
  DiscoveryCandidate,
  DiscoveryConfidence,
  DiscoveryGenerationContext,
} from './discover.types';

const DAY_MS = 24 * 60 * 60 * 1000;

function calibrateConfidence(score: number): DiscoveryConfidence {
  if (score >= 75) return 'high';
  if (score >= 52) return 'medium';
  return 'low';
}

function buildMemoryItemsForDiscover(ctx: DiscoveryGenerationContext): MemoryItem[] {
  const byUrl = new Map<
    string,
    {
      latest: Visit;
      firstVisitedAt: number;
      lastVisitedAt: number;
      count: number;
      topicIds: Set<string>;
    }
  >();

  for (const v of ctx.allEligibleVisits) {
    const existing = byUrl.get(v.normalizedUrl);
    if (existing) {
      existing.count += 1;
      existing.firstVisitedAt = Math.min(existing.firstVisitedAt, v.visitTime);
      if (v.visitTime >= existing.lastVisitedAt) {
        existing.lastVisitedAt = v.visitTime;
        existing.latest = v;
      }
      for (const tid of v.topicIds ?? []) existing.topicIds.add(tid);
    } else {
      byUrl.set(v.normalizedUrl, {
        latest: v,
        firstVisitedAt: v.visitTime,
        lastVisitedAt: v.visitTime,
        count: 1,
        topicIds: new Set(v.topicIds ?? []),
      });
    }
  }

  const items: MemoryItem[] = [];
  for (const [normUrl, agg] of byUrl.entries()) {
    const saved = ctx.savedByUrl.get(normUrl);
    const v = agg.latest;
    const catId = saved?.categoryId ?? v.categoryId;
    const catMeta = ctx.categoryMap.get(catId);
    const topicIds = Array.from(
      new Set([...(saved?.topicIds ?? []), ...Array.from(agg.topicIds)])
    );

    items.push({
      id: saved ? saved.id : `page::${normUrl}`,
      memoryId: saved?.id,
      normalizedUrl: normUrl,
      url: saved?.url ?? v.url,
      title: saved?.titleSnapshot ?? v.title ?? v.domain,
      domain: saved?.domain ?? v.domain,
      faviconUrl: saved?.faviconUrl,
      categoryId: catId,
      categoryName: catMeta?.name ?? catId,
      categoryColor: catMeta?.color ?? '#94A3B8',
      topicIds,
      topicNames: topicIds.map((tid) => ctx.topicsMap.get(tid)?.name ?? tid),
      firstVisitedAt: saved
        ? Math.min(saved.firstVisitedAt, agg.firstVisitedAt)
        : agg.firstVisitedAt,
      lastVisitedAt: saved
        ? Math.max(saved.lastVisitedAt, agg.lastVisitedAt)
        : agg.lastVisitedAt,
      visitCount: saved ? Math.max(saved.visitCount, agg.count) : agg.count,
      isSaved: Boolean(saved),
      isPinned: Boolean(saved?.isPinned),
      savedAt: saved?.savedAt,
      updatedAt: saved?.updatedAt,
      note: null,
      tags: [],
      collectionIds: saved?.collectionIds ?? [],
    });
  }

  // Also include saved memories whose raw visits expired under retention rules
  for (const saved of ctx.savedMemories) {
    if (saved.deletedAt) continue;
    if (ctx.excludedDomainsSet.has(saved.domain.toLowerCase())) continue;
    if (byUrl.has(saved.normalizedUrl)) continue;
    const catMeta = ctx.categoryMap.get(saved.categoryId);
    items.push({
      id: saved.id,
      memoryId: saved.id,
      normalizedUrl: saved.normalizedUrl,
      url: saved.url,
      title: saved.titleSnapshot,
      domain: saved.domain,
      faviconUrl: saved.faviconUrl,
      categoryId: saved.categoryId,
      categoryName: catMeta?.name ?? saved.categoryId,
      categoryColor: catMeta?.color ?? '#94A3B8',
      topicIds: saved.topicIds ?? [],
      topicNames: (saved.topicIds ?? []).map((tid) => ctx.topicsMap.get(tid)?.name ?? tid),
      firstVisitedAt: saved.firstVisitedAt,
      lastVisitedAt: saved.lastVisitedAt,
      visitCount: saved.visitCount,
      isSaved: true,
      isPinned: saved.isPinned,
      savedAt: saved.savedAt,
      updatedAt: saved.updatedAt,
      note: null,
      tags: [],
      collectionIds: saved.collectionIds ?? [],
    });
  }

  return items;
}

/**
 * Generates REDISCOVER_PAGE and REDISCOVER_MEMORY discoveries by reusing Phase 5
 * rediscovery logic while ensuring accurate inactivity thresholds (>= 14 days for "untouched gems").
 */
export function generateRediscoveryCandidates(
  ctx: DiscoveryGenerationContext
): DiscoveryCandidate[] {
  const candidates: DiscoveryCandidate[] = [];
  const memoryItems = buildMemoryItemsForDiscover(ctx);
  if (memoryItems.length === 0) return candidates;

  const importantTopicIds = new Set<string>(
    Array.from(ctx.topicsMap.values())
      .filter((t) => t.important)
      .map((t) => t.id)
  );
  const activeRecentTopics = new Set<string>(
    ctx.interestReport7.topTopics.slice(0, 6).map((t) => t.id)
  );

  const report = buildRediscoveryFromItems(memoryItems, importantTopicIds, ctx.nowMs);
  const addedUrls = new Set<string>();

  // 1. Forgotten gems (>= 3 visits, >= 14 days untouched) -> REDISCOVER_MEMORY or REDISCOVER_PAGE
  for (const gem of report.forgottenGems) {
    const item = gem.item;
    if (ctx.hiddenCategoriesSet.has(item.categoryId)) continue;
    if (addedUrls.has(item.normalizedUrl)) continue;
    addedUrls.add(item.normalizedUrl);

    const daysAgo = Math.max(14, Math.round((ctx.nowMs - item.lastVisitedAt) / DAY_MS));
    const matchesActiveTopic = item.topicIds.some((tid) => activeRecentTopics.has(tid));
    const isMemory = item.isSaved && Boolean(item.memoryId);

    const confidenceScore = Math.min(
      95,
      54 +
        Math.min(20, item.visitCount * 4) +
        (isMemory ? 10 : 0) +
        (item.isPinned ? 8 : 0) +
        (matchesActiveTopic ? 6 : 0)
    );

    candidates.push({
      id: `${isMemory ? 'REDISCOVER_MEMORY' : 'REDISCOVER_PAGE'}::${encodeURIComponent(
        item.normalizedUrl
      ).slice(0, 80)}`,
      type: isMemory ? 'REDISCOVER_MEMORY' : 'REDISCOVER_PAGE',
      section: 'rediscover',
      title: isMemory ? `Revisit saved memory: ${item.title}` : `Revisit: ${item.title}`,
      subtitle: `${item.domain} · ${item.visitCount} earlier visits · ${daysAgo}d untouched`,
      explanation: `You visited this ${item.visitCount} times earlier, but haven't returned in ${daysAgo} days.${
        matchesActiveTopic && item.topicNames[0]
          ? ` It aligns with your active interest in ${item.topicNames[0]}.`
          : ''
      }`,
      whyShown: `Surfaced because you visited it >= 3 times earlier and haven't opened it for ${daysAgo} days (>= 14 days).`,
      confidence: calibrateConfidence(confidenceScore),
      confidenceScore,
      relevanceScore: 0,
      generatedAt: ctx.nowMs,
      updatedAt: ctx.nowMs,
      expiresAt: ctx.nowMs + 14 * DAY_MS,
      periodStart: item.firstVisitedAt,
      periodEnd: ctx.nowMs,
      periodKey: ctx.weekKey,
      relatedTopicIds: item.topicIds,
      relatedTopicNames: item.topicNames,
      relatedCategoryIds: [item.categoryId],
      relatedCategoryNames: [item.categoryName],
      relatedDomains: [item.domain],
      relatedMemoryIds: item.memoryId ? [item.memoryId] : [],
      evidence: {
        metrics: [
          { label: 'Total Visits', value: item.visitCount },
          { label: 'Last Visited', value: `${daysAgo}d ago` },
          { label: 'Status', value: item.isPinned ? 'Pinned Memory' : isMemory ? 'Saved Memory' : 'Visited Page' },
        ],
        samplePages: [
          {
            title: item.title,
            domain: item.domain,
            normalizedUrl: item.normalizedUrl,
            visitCount: item.visitCount,
            lastVisitedAt: item.lastVisitedAt,
          },
        ],
        timeframeLabel: `Last visited ${daysAgo} days ago`,
        comparisonText: `${item.visitCount} prior visits`,
        ruleSummary: 'Requires >= 3 prior visits and >= 14 days since last visit',
      },
      actionTarget: isMemory
        ? {
            kind: 'memory',
            label: 'Open Memory',
            memoryId: item.memoryId,
            normalizedUrl: item.normalizedUrl,
            url: item.url,
            title: item.title,
            domain: item.domain,
            categoryId: item.categoryId,
            topicId: item.topicIds[0],
          }
        : {
            kind: 'page',
            label: 'Open Page',
            normalizedUrl: item.normalizedUrl,
            url: item.url,
            title: item.title,
            domain: item.domain,
            categoryId: item.categoryId,
            topicId: item.topicIds[0],
          },
      baseQualityScore: Math.min(
        92,
        56 + item.visitCount * 4 + (item.isPinned ? 10 : isMemory ? 6 : 0) + (matchesActiveTopic ? 6 : 0)
      ),
      entityKeys: [`url:${item.normalizedUrl}`],
    });
  }

  // 2. Saved memories tied to active topics not opened in >= 5 days (never called "forgotten")
  for (const item of memoryItems) {
    if (!item.isSaved || !item.memoryId) continue;
    if (addedUrls.has(item.normalizedUrl)) continue;
    if (ctx.hiddenCategoriesSet.has(item.categoryId)) continue;

    const daysSinceLast = Math.floor((ctx.nowMs - item.lastVisitedAt) / DAY_MS);
    if (daysSinceLast < 5) continue;

    const matchingTopicIdx = item.topicIds.findIndex((tid) => activeRecentTopics.has(tid));
    if (matchingTopicIdx === -1 && !item.isPinned) continue;

    addedUrls.add(item.normalizedUrl);
    const topicName =
      matchingTopicIdx >= 0 ? item.topicNames[matchingTopicIdx] : item.categoryName;
    const confidenceScore = Math.min(
      90,
      54 + (item.isPinned ? 14 : 6) + (matchingTopicIdx >= 0 ? 14 : 0) + Math.min(10, item.visitCount * 2)
    );

    candidates.push({
      id: `REDISCOVER_MEMORY::${encodeURIComponent(item.normalizedUrl).slice(0, 80)}`,
      type: 'REDISCOVER_MEMORY',
      section: 'rediscover',
      title: `Saved reference for ${topicName}: ${item.title}`,
      subtitle: `${item.domain} · Saved ${daysSinceLast}d since last visit`,
      explanation: `You saved this memory earlier (${item.visitCount} total ${
        item.visitCount === 1 ? 'visit' : 'visits'
      }, untouched for ${daysSinceLast} days) and have been actively reading about ${topicName} this week.`,
      whyShown: `Surfaced because this saved memory shares your active topic "${topicName}" and hasn't been revisited for ${daysSinceLast} days.`,
      confidence: calibrateConfidence(confidenceScore),
      confidenceScore,
      relevanceScore: 0,
      generatedAt: ctx.nowMs,
      updatedAt: ctx.nowMs,
      expiresAt: ctx.nowMs + 14 * DAY_MS,
      periodStart: item.savedAt ?? item.firstVisitedAt,
      periodEnd: ctx.nowMs,
      periodKey: ctx.weekKey,
      relatedTopicIds: item.topicIds,
      relatedTopicNames: item.topicNames,
      relatedCategoryIds: [item.categoryId],
      relatedCategoryNames: [item.categoryName],
      relatedDomains: [item.domain],
      relatedMemoryIds: [item.memoryId],
      evidence: {
        metrics: [
          { label: 'Since Last Visit', value: `${daysSinceLast}d` },
          { label: 'Visits', value: item.visitCount },
          { label: 'Match', value: topicName },
        ],
        samplePages: [
          {
            title: item.title,
            domain: item.domain,
            normalizedUrl: item.normalizedUrl,
            visitCount: item.visitCount,
            lastVisitedAt: item.lastVisitedAt,
          },
        ],
        timeframeLabel: `Saved memory · ${daysSinceLast}d since last visit`,
        comparisonText: item.isPinned ? 'Pinned memory match' : 'Saved memory match',
        ruleSummary: 'Matches saved memories aligned with current active topics after >= 5 days untouched',
      },
      actionTarget: {
        kind: 'memory',
        label: 'Open Memory',
        memoryId: item.memoryId,
        normalizedUrl: item.normalizedUrl,
        url: item.url,
        title: item.title,
        domain: item.domain,
        categoryId: item.categoryId,
        topicId: item.topicIds[0],
      },
      baseQualityScore: Math.min(89, 58 + (item.isPinned ? 10 : 4) + (matchingTopicIdx >= 0 ? 10 : 0)),
      entityKeys: [`url:${item.normalizedUrl}`],
    });
  }

  return candidates;
}
