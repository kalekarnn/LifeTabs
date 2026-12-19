import { db } from '../../db/schema';
import type {
  DiscoveryPreferences,
  DiscoveryRunMetadata,
} from './discover.types';

const DAY_MS = 24 * 60 * 60 * 1000;
export const DISCOVERY_PROCESSING_VERSION = 1;

export function computePreferencesHash(prefs: DiscoveryPreferences): string {
  return JSON.stringify({
    enabled: prefs.enabled,
    weekly: prefs.weeklySummariesEnabled,
    monthly: prefs.monthlySummariesEnabled,
    types: [...prefs.enabledTypes].sort(),
    cats: [...prefs.hiddenCategories].sort(),
    doms: [...prefs.excludedDomains].map((d) => d.toLowerCase()).sort(),
  });
}

export interface ScheduleDecision {
  shouldRun: boolean;
  isCooldownSkipped: boolean;
  reason: 'forced' | 'initial' | 'preferences_changed' | 'new_data' | 'frequency_gated' | 'up_to_date';
}

export function evaluateDiscoverySchedule(options: {
  metadata: DiscoveryRunMetadata | undefined;
  preferences: DiscoveryPreferences;
  latestVisitTime: number;
  visitCount: number;
  latestMemoryAt: number;
  forceRefresh?: boolean;
  nowMs?: number;
}): ScheduleDecision {
  const nowMs = options.nowMs ?? Date.now();
  const prefsHash = computePreferencesHash(options.preferences);

  if (options.forceRefresh) {
    return { shouldRun: true, isCooldownSkipped: false, reason: 'forced' };
  }

  const meta = options.metadata;
  if (!meta || meta.processingVersion !== DISCOVERY_PROCESSING_VERSION) {
    return { shouldRun: true, isCooldownSkipped: false, reason: 'initial' };
  }

  if (meta.preferencesHash !== prefsHash) {
    return { shouldRun: true, isCooldownSkipped: false, reason: 'preferences_changed' };
  }

  if (options.preferences.frequency === 'manual') {
    return { shouldRun: false, isCooldownSkipped: true, reason: 'frequency_gated' };
  }

  const hasNewData =
    options.latestVisitTime > meta.lastProcessedVisitTime ||
    options.visitCount !== meta.processedVisitCount ||
    options.latestMemoryAt > meta.lastProcessedMemoryAt;

  if (!hasNewData) {
    return { shouldRun: false, isCooldownSkipped: false, reason: 'up_to_date' };
  }

  if (options.preferences.frequency === 'weekly') {
    const withinWeekCooldown = nowMs - meta.lastRunAt < 7 * DAY_MS && meta.lastRunAt > 0;
    if (withinWeekCooldown) {
      return { shouldRun: false, isCooldownSkipped: true, reason: 'frequency_gated' };
    }
  }

  return { shouldRun: true, isCooldownSkipped: false, reason: 'new_data' };
}

/**
 * Cleans up expired discoveries whose retention window has elapsed while preserving
 * user feedback affinity history and recent dismissed items for undo.
 */
export async function pruneExpiredDiscoveriesInDB(nowMs = Date.now()): Promise<number> {
  const all = await db.discoveries.toArray();
  const expiredIds = all
    .filter((d) => d.expiresAt < nowMs - 7 * DAY_MS)
    .map((d) => d.id);
  if (expiredIds.length > 0) {
    await db.discoveries.bulkDelete(expiredIds);
  }
  return expiredIds.length;
}
