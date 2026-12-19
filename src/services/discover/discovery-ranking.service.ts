import type {
  Discovery,
  DiscoveryCandidate,
  DiscoveryFeedbackProfile,
  DiscoveryPreferences,
} from './discover.types';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface RankDiscoveriesOptions {
  candidates: DiscoveryCandidate[];
  existingById: Map<string, Discovery>;
  feedbackProfile: DiscoveryFeedbackProfile;
  preferences: DiscoveryPreferences;
  nowMs?: number;
}

/**
 * Computes final relevance scores using recency, evidence strength, confidence,
 * topic uniqueness, unread state, and local user feedback weights, then filters
 * excluded categories/domains/disabled types and deduplicates overlapping entities.
 */
export function rankAndFilterDiscoveries(options: RankDiscoveriesOptions): {
  active: Discovery[];
  dismissed: Discovery[];
} {
  const nowMs = options.nowMs ?? Date.now();
  const enabledTypes = new Set(options.preferences.enabledTypes);
  const hiddenCategories = new Set(options.preferences.hiddenCategories);
  const excludedDomains = new Set(
    options.preferences.excludedDomains.map((d) => d.trim().toLowerCase())
  );

  const scored: Array<{ discovery: Discovery; entityKeys: string[] }> = [];

  for (const cand of options.candidates) {
    if (!enabledTypes.has(cand.type)) continue;
    if (
      cand.relatedCategoryIds.length > 0 &&
      cand.relatedCategoryIds.every((cid) => hiddenCategories.has(cid))
    ) {
      continue;
    }
    if (
      cand.relatedDomains.length > 0 &&
      cand.relatedDomains.every((d) => excludedDomains.has(d.toLowerCase()))
    ) {
      continue;
    }

    const existing = options.existingById.get(cand.id);
    const status = existing?.status ?? 'unread';
    const userFeedback = existing?.userFeedback ?? null;

    // Feedback affinity adjustment from user's historical useful / not_relevant / dismiss signals
    const typeAdj = options.feedbackProfile.typeWeights.get(cand.type) ?? 0;
    const catAdj = cand.relatedCategoryIds.reduce(
      (sum, cid) => sum + (options.feedbackProfile.categoryWeights.get(cid) ?? 0),
      0
    );
    const topicAdj = cand.relatedTopicIds.reduce(
      (sum, tid) => sum + (options.feedbackProfile.topicWeights.get(tid) ?? 0),
      0
    );
    const directFeedbackBoost =
      userFeedback === 'useful' ? 12 : userFeedback === 'not_relevant' ? -22 : 0;

    // Recency bonus (0..10)
    const ageDays = Math.max(0, (nowMs - cand.periodEnd) / DAY_MS);
    const recencyBoost = Math.max(0, Math.round(10 - ageDays * 1.2));

    // Confidence bonus (0..8)
    const confidenceBoost =
      cand.confidence === 'high' ? 8 : cand.confidence === 'medium' ? 4 : 0;

    // Unread boost (+4) so fresh discoveries surface cleanly above already-read ones
    const unreadBoost = status === 'unread' ? 4 : 0;

    const rawScore =
      cand.baseQualityScore +
      recencyBoost +
      confidenceBoost +
      unreadBoost +
      typeAdj +
      Math.round(catAdj * 0.6) +
      Math.round(topicAdj * 0.8) +
      directFeedbackBoost;

    const relevanceScore = Math.max(1, Math.min(100, rawScore));

    const merged: Discovery = {
      id: cand.id,
      type: cand.type,
      section: cand.section,
      title: cand.title,
      subtitle: cand.subtitle,
      explanation: cand.explanation,
      whyShown: cand.whyShown,
      confidence: cand.confidence,
      confidenceScore: cand.confidenceScore,
      relevanceScore,
      status,
      userFeedback,
      generatedAt: existing?.generatedAt ?? cand.generatedAt,
      updatedAt: cand.updatedAt,
      expiresAt: cand.expiresAt,
      periodStart: cand.periodStart,
      periodEnd: cand.periodEnd,
      periodKey: cand.periodKey,
      relatedTopicIds: cand.relatedTopicIds,
      relatedTopicNames: cand.relatedTopicNames,
      relatedCategoryIds: cand.relatedCategoryIds,
      relatedCategoryNames: cand.relatedCategoryNames,
      relatedDomains: cand.relatedDomains,
      relatedMemoryIds: cand.relatedMemoryIds,
      evidence: cand.evidence,
      actionTarget: cand.actionTarget,
      secondaryActionTarget: cand.secondaryActionTarget,
    };

    scored.push({ discovery: merged, entityKeys: cand.entityKeys });
  }

  // Sort descending by relevanceScore, then confidenceScore, then deterministic id
  scored.sort(
    (a, b) =>
      b.discovery.relevanceScore - a.discovery.relevanceScore ||
      b.discovery.confidenceScore - a.discovery.confidenceScore ||
      a.discovery.id.localeCompare(b.discovery.id)
  );

  const active: Discovery[] = [];
  const dismissed: Discovery[] = [];
  const seenIds = new Set<string>();
  const claimedEntityCounts = new Map<string, number>();

  for (const item of scored) {
    if (seenIds.has(item.discovery.id)) continue;
    seenIds.add(item.discovery.id);

    if (item.discovery.status === 'dismissed') {
      dismissed.push(item.discovery);
      continue;
    }

    // Deduplicate excessive overlapping entity cards across the same feed
    // Allow at most 1 discovery of the same primary entity unless it's a weekly/monthly highlight
    const isSummaryHighlight =
      item.discovery.type === 'WEEKLY_HIGHLIGHT' || item.discovery.type === 'MONTHLY_HIGHLIGHT';
    if (!isSummaryHighlight && item.entityKeys.length > 0) {
      const primaryKey = `${item.discovery.section}::${item.entityKeys[0]}`;
      const globalKey = item.entityKeys[0];
      if ((claimedEntityCounts.get(primaryKey) ?? 0) >= 1) continue;
      if ((claimedEntityCounts.get(globalKey) ?? 0) >= 2) continue;
      claimedEntityCounts.set(primaryKey, (claimedEntityCounts.get(primaryKey) ?? 0) + 1);
      claimedEntityCounts.set(globalKey, (claimedEntityCounts.get(globalKey) ?? 0) + 1);
    }

    active.push(item.discovery);
  }

  // Also keep any historical dismissed records present in existingById whose candidate expired or isn't in current batch
  for (const existing of options.existingById.values()) {
    if (existing.status === 'dismissed' && !seenIds.has(existing.id)) {
      dismissed.push(existing);
    }
  }

  dismissed.sort((a, b) => b.updatedAt - a.updatedAt);

  return { active, dismissed };
}
