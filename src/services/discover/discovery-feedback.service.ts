import { db, DEFAULT_DISCOVERY_PREFERENCES, ensureSeededDiscoveryPreferences } from '../../db/schema';
import type {
  Discovery,
  DiscoveryFeedback,
  DiscoveryFeedbackProfile,
  DiscoveryFeedbackType,
  DiscoveryType,
} from './discover.types';

function clampWeight(value: number): number {
  return Math.max(-28, Math.min(28, value));
}

function addWeight<K>(map: Map<K, number>, key: K, delta: number): void {
  const next = clampWeight((map.get(key) ?? 0) + delta);
  map.set(key, next);
}

/**
 * Aggregates user feedback records into local affinity adjustments by discovery type,
 * knowledge category, and topic so future rankings reflect personal preferences.
 */
export function buildFeedbackProfile(
  feedbackRecords: DiscoveryFeedback[]
): DiscoveryFeedbackProfile {
  const typeWeights = new Map<DiscoveryType, number>();
  const categoryWeights = new Map<string, number>();
  const topicWeights = new Map<string, number>();

  const ordered = [...feedbackRecords].sort((a, b) => a.createdAt - b.createdAt);

  for (const fb of ordered) {
    let typeDelta = 0;
    let catDelta = 0;
    let topicDelta = 0;

    switch (fb.feedbackType) {
      case 'useful':
        typeDelta = 6;
        catDelta = 4;
        topicDelta = 5;
        break;
      case 'save_memory':
        typeDelta = 4;
        catDelta = 3;
        topicDelta = 4;
        break;
      case 'not_relevant':
        typeDelta = -8;
        catDelta = -6;
        topicDelta = -7;
        break;
      case 'dismiss':
        typeDelta = -4;
        catDelta = -4;
        topicDelta = -5;
        break;
      case 'restore':
        typeDelta = 3;
        catDelta = 3;
        topicDelta = 4;
        break;
    }

    addWeight(typeWeights, fb.discoveryType, typeDelta);
    for (const cid of fb.categoryIds ?? []) {
      addWeight(categoryWeights, cid, catDelta);
    }
    for (const tid of fb.topicIds ?? []) {
      addWeight(topicWeights, tid, topicDelta);
    }
  }

  return {
    typeWeights,
    categoryWeights,
    topicWeights,
    totalFeedbackCount: feedbackRecords.length,
  };
}

export function applyFeedbackToDiscoveryRecord(
  discovery: Discovery,
  feedbackType: DiscoveryFeedbackType,
  nowMs = Date.now()
): Discovery {
  if (feedbackType === 'dismiss') {
    return {
      ...discovery,
      status: 'dismissed',
      updatedAt: nowMs,
    };
  }
  if (feedbackType === 'restore') {
    return {
      ...discovery,
      status: 'read',
      updatedAt: nowMs,
    };
  }
  if (feedbackType === 'useful') {
    return {
      ...discovery,
      status: discovery.status === 'dismissed' ? 'dismissed' : 'read',
      userFeedback: 'useful',
      updatedAt: nowMs,
    };
  }
  if (feedbackType === 'not_relevant') {
    return {
      ...discovery,
      status: discovery.status === 'dismissed' ? 'dismissed' : 'read',
      userFeedback: 'not_relevant',
      updatedAt: nowMs,
    };
  }
  return {
    ...discovery,
    status: discovery.status === 'unread' ? 'read' : discovery.status,
    updatedAt: nowMs,
  };
}

export async function recordDiscoveryFeedbackInDB(
  discoveryId: string,
  feedbackType: DiscoveryFeedbackType,
  nowMs = Date.now()
): Promise<Discovery | null> {
  const existing = await db.discoveries.get(discoveryId);
  if (!existing) return null;

  const updated = applyFeedbackToDiscoveryRecord(existing, feedbackType, nowMs);
  const feedbackRecord: DiscoveryFeedback = {
    id: `dfb_${discoveryId}_${feedbackType}_${nowMs.toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 6)}`,
    discoveryId,
    discoveryType: existing.type,
    feedbackType,
    topicIds: [...existing.relatedTopicIds],
    categoryIds: [...existing.relatedCategoryIds],
    createdAt: nowMs,
  };

  await db.transaction('rw', [db.discoveries, db.discoveryFeedback], async () => {
    await db.discoveries.put(updated);
    await db.discoveryFeedback.put(feedbackRecord);
  });

  return updated;
}

export async function markDiscoveriesReadInDB(
  discoveryIds: string[],
  nowMs = Date.now()
): Promise<void> {
  if (discoveryIds.length === 0) return;
  const records = await db.discoveries.bulkGet(discoveryIds);
  const updates: Discovery[] = [];
  for (const rec of records) {
    if (rec && rec.status === 'unread') {
      updates.push({
        ...rec,
        status: 'read',
        updatedAt: nowMs,
      });
    }
  }
  if (updates.length > 0) {
    await db.discoveries.bulkPut(updates);
  }
}

export async function clearDiscoveryHistoryInDB(): Promise<void> {
  await db.transaction(
    'rw',
    [db.discoveries, db.discoveryFeedback, db.discoveryRunMetadata],
    async () => {
      await db.discoveries.clear();
      await db.discoveryFeedback.clear();
      await db.discoveryRunMetadata.clear();
    }
  );
  await ensureSeededDiscoveryPreferences();
}

export async function resetDiscoveryPreferencesInDB() {
  const next = {
    ...DEFAULT_DISCOVERY_PREFERENCES,
    updatedAt: Date.now(),
  };
  await db.discoveryPreferences.put(next);
  return next;
}
