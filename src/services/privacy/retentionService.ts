import { db } from '../../db/schema';
import type { ExtensionSettings } from '../../types/lifetabs';
import { toLocalDateKey } from '../../utils/url';
import { recalculateDomains } from '../history/domainService';
import { pruneExpiredDiscoveriesInDB } from '../discover/discovery-scheduler.service';

const RETENTION_BATCH_SIZE = 500;

export interface RetentionCleanupResult {
  deletedVisits: number;
  deletedSessions: number;
  deletedDailyStats: number;
  deletedDiscoveries: number;
}

/**
 * Deletes expired raw visits, sessions, and daily aggregates in batches.
 * Pinned user memories in `db.memories` / `db.savedMemories` are NEVER deleted automatically.
 */
export async function runRetentionCleanup(
  settings: ExtensionSettings,
  nowMs = Date.now()
): Promise<RetentionCleanupResult> {
  const visitCutoff = nowMs - settings.retentionDays * 24 * 60 * 60 * 1000;
  const dailyCutoffKey = toLocalDateKey(
    nowMs - settings.dailyAggregateRetentionDays * 24 * 60 * 60 * 1000
  );

  let deletedVisits = 0;
  const affectedDomains = new Set<string>();

  // Delete expired raw visits in bounded batches to avoid blocking IndexedDB
  while (true) {
    const batch = await db.visits
      .where('visitTime')
      .below(visitCutoff)
      .limit(RETENTION_BATCH_SIZE)
      .toArray();

    if (batch.length === 0) break;

    const ids: number[] = [];
    for (const v of batch) {
      if (v.id !== undefined) ids.push(v.id);
      if (v.domain) affectedDomains.add(v.domain);
    }

    if (ids.length > 0) {
      await db.visits.bulkDelete(ids);
      deletedVisits += ids.length;
    }

    if (batch.length < RETENTION_BATCH_SIZE) break;
  }

  if (affectedDomains.size > 0) {
    await recalculateDomains(Array.from(affectedDomains));
  }

  // Delete expired sessions in batches
  let deletedSessions = 0;
  while (true) {
    const sessionBatch = await db.sessions
      .where('endTime')
      .below(visitCutoff)
      .limit(RETENTION_BATCH_SIZE)
      .toArray();
    if (sessionBatch.length === 0) break;

    const sessionIds = sessionBatch.map((s) => s.id);
    await db.sessions.bulkDelete(sessionIds);
    deletedSessions += sessionIds.length;

    if (sessionBatch.length < RETENTION_BATCH_SIZE) break;
  }

  // Delete expired dailyStats older than dailyAggregateRetentionDays
  let deletedDailyStats = 0;
  const expiredDaily = await db.dailyStats.where('date').below(dailyCutoffKey).primaryKeys();
  if (expiredDaily.length > 0) {
    for (let i = 0; i < expiredDaily.length; i += RETENTION_BATCH_SIZE) {
      const slice = expiredDaily.slice(i, i + RETENTION_BATCH_SIZE);
      await db.dailyStats.bulkDelete(slice);
      deletedDailyStats += slice.length;
    }
  }

  const deletedDiscoveries = await pruneExpiredDiscoveriesInDB(nowMs);

  return {
    deletedVisits,
    deletedSessions,
    deletedDailyStats,
    deletedDiscoveries,
  };
}
