import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_SETTINGS, ensureSeededCategories } from '../../db/schema';
import type { Visit } from '../../types/lifetabs';
import {
  buildDashboardSnapshotFromDB,
  queryRecentActivityFromDB,
} from './analytics.service';
import { rebuildAllAggregatesFromVisits } from './daily-stats.service';

describe('Large dataset analytics scale verification (50,000 visits)', () => {
  beforeEach(async () => {
    await db.visits.clear();
    await db.domains.clear();
    await db.dailyStats.clear();
    await db.sessions.clear();
    await ensureSeededCategories();
  });

  it('rebuilds aggregates and serves snapshots + paginated activity on 50,000 visits within responsive bounds', async () => {
    const now = Date.now();
    const total = 50_000;
    const batch: Visit[] = new Array(total);
    for (let i = 0; i < total; i += 1) {
      const domIdx = i % 40;
      const domain = domIdx === 0 ? 'github.com' : domIdx === 1 ? 'arxiv.org' : `site-${domIdx}.dev`;
      const categoryId = domIdx === 0 ? 'programming' : domIdx === 1 ? 'ai-ml' : 'technology';
      const visitTime = now - Math.floor(i / 250) * 60 * 60 * 1000 - (i % 60) * 1000;
      batch[i] = {
        visitKey: `scale50k-${i}`,
        url: `https://${domain}/p/${i}`,
        normalizedUrl: `https://${domain}/p/${i}`,
        domain,
        title: `Scale Page ${i} on ${domain}`,
        visitTime,
        transitionType: 'link',
        categoryId,
        topicIds: [],
        isExcluded: false,
      };
    }

    await db.visits.bulkAdd(batch);
    const tRebuild0 = performance.now();
    const rebuild = await rebuildAllAggregatesFromVisits();
    const rebuildMs = performance.now() - tRebuild0;
    expect(rebuild.rebuiltDomains).toBe(40);
    expect(rebuild.rebuiltDays).toBeGreaterThanOrEqual(8);
    expect(rebuildMs).toBeLessThan(15000);

    const t0 = performance.now();
    const snapshot = await buildDashboardSnapshotFromDB({
      dateFilter: { preset: '30d' },
      settings: DEFAULT_SETTINGS,
      collectionStatus: 'active',
      hasHistoryPermission: true,
    });
    const activity = await queryRecentActivityFromDB({
      range: { preset: '30d' },
      domain: 'github.com',
      offset: 0,
      limit: 25,
    });
    const elapsedMs = performance.now() - t0;

    expect(snapshot.totalStoredVisitsCount).toBe(50_000);
    expect(snapshot.totalVisits).toBe(50_000);
    expect(activity.items).toHaveLength(25);
    expect(activity.hasMore).toBe(true);
    expect(elapsedMs).toBeLessThan(8000);
  }, 60_000);
});
