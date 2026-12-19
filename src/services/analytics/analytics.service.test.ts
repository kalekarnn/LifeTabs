import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, DEFAULT_SETTINGS, ensureSeededCategories } from '../../db/schema';
import { toLocalDateKey } from '../../utils/url';
import {
  buildDashboardSnapshotFromDB,
  queryRecentActivityFromDB,
} from './analytics.service';
import { resolveDateBounds } from './comparison.service';
import { rebuildAllAggregatesFromVisits, updateDailyStatsIncremental } from './daily-stats.service';
import { getDomainDetailFromDB, updateDomainCategoryInDB } from './domain-analytics.service';
import { upsertDomainsIncremental } from '../history/domainService';
import type { Visit } from './analytics.types';

function makeLocalTime(daysAgo: number, hour: number, minute = 0): number {
  const now = new Date();
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysAgo,
    hour,
    minute,
    0,
    0
  ).getTime();
}

describe('Phase 3 analytics IndexedDB integration', () => {
  beforeEach(async () => {
    const fixedNow = makeLocalTime(0, 15, 0);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(fixedNow);
    await db.visits.clear();
    await db.domains.clear();
    await db.dailyStats.clear();
    await db.sessions.clear();
    await db.syncState.clear();
    await ensureSeededCategories();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('computes accurate snapshot metrics, comparisons, timelines, and manual category reclassification', async () => {
    const visits: Visit[] = [
      {
        visitKey: 'gh-1',
        url: 'https://github.com/react',
        normalizedUrl: 'https://github.com/react',
        domain: 'github.com',
        title: 'React GitHub',
        visitTime: makeLocalTime(0, 9, 10),
        transitionType: 'link',
        categoryId: 'programming',
        topicIds: [],
        isExcluded: false,
      },
      {
        visitKey: 'gh-2',
        url: 'https://github.com/zustand',
        normalizedUrl: 'https://github.com/zustand',
        domain: 'github.com',
        title: 'Zustand GitHub',
        visitTime: makeLocalTime(0, 9, 25),
        transitionType: 'link',
        categoryId: 'programming',
        topicIds: [],
        isExcluded: false,
      },
      {
        visitKey: 'ax-1',
        url: 'https://arxiv.org/abs/1',
        normalizedUrl: 'https://arxiv.org/abs/1',
        domain: 'arxiv.org',
        title: 'Local Vector Retrieval',
        visitTime: makeLocalTime(0, 11, 5),
        transitionType: 'typed',
        categoryId: 'ai-ml',
        topicIds: [],
        isExcluded: false,
      },
      {
        visitKey: 'gh-yday',
        url: 'https://github.com/vite',
        normalizedUrl: 'https://github.com/vite',
        domain: 'github.com',
        title: 'Vite Repo',
        visitTime: makeLocalTime(1, 14, 0),
        transitionType: 'link',
        categoryId: 'programming',
        topicIds: [],
        isExcluded: false,
      },
    ];

    await db.visits.bulkAdd(visits);
    await upsertDomainsIncremental(visits);
    await updateDailyStatsIncremental(visits);

    const todaySnapshot = await buildDashboardSnapshotFromDB({
      dateFilter: { preset: 'today' },
      settings: DEFAULT_SETTINGS,
      collectionStatus: 'active',
      hasHistoryPermission: true,
    });

    expect(todaySnapshot.totalVisits).toBe(3);
    expect(todaySnapshot.totalStoredVisitsCount).toBe(4);
    expect(todaySnapshot.uniqueDomains).toBe(2);
    expect(todaySnapshot.newDomainsCount).toBe(1); // arxiv.org first visited today; github.com was visited yesterday
    expect(todaySnapshot.visitsComparison.previous).toBe(1);
    expect(todaySnapshot.visitsComparison.percentChange).toBe(200);
    expect(todaySnapshot.mostVisitedDomain?.domain).toBe('github.com');
    expect(todaySnapshot.timelineGranularity).toBe('hourly');
    expect(todaySnapshot.timelineSeries).toHaveLength(24);
    expect(todaySnapshot.sessionsCount).toBe(2); // 9:10..9:25 and 11:05 (>30m gap)

    // Reclassify arxiv.org to 'education' and verify updates propagate
    await updateDomainCategoryInDB('arxiv.org', 'education');
    const updatedDomain = await db.domains.get('arxiv.org');
    expect(updatedDomain?.categoryId).toBe('education');

    const todayStats = await db.dailyStats.get(toLocalDateKey(visits[2].visitTime));
    expect(todayStats?.categoryDistribution['education']).toBe(1);
    expect(todayStats?.categoryDistribution['ai-ml']).toBeUndefined();

    const detail = await getDomainDetailFromDB(
      'github.com',
      resolveDateBounds({ preset: 'today' }),
      todaySnapshot.totalVisits
    );
    expect(detail?.periodVisits).toBe(2);
    expect(detail?.totalStoredVisits).toBe(3);
    expect(detail?.recentPages).toHaveLength(3);
  });

  it('paginates and filters recent activity and rebuilds aggregates cleanly across 10,000 visits', async () => {
    const batch: Visit[] = [];
    const baseDayMs = makeLocalTime(0, 12, 0);

    for (let i = 0; i < 10_000; i++) {
      const dom = i % 5 === 0 ? 'github.com' : i % 5 === 1 ? 'arxiv.org' : `site-${i % 25}.org`;
      const cat = i % 5 === 0 ? 'programming' : i % 5 === 1 ? 'ai-ml' : 'technology';
      const visitTime = baseDayMs - (i % 10) * 60 * 60 * 1000 - Math.floor(i / 200) * 24 * 60 * 60 * 1000;
      batch.push({
        visitKey: `bulk-${i}`,
        url: `https://${dom}/item/${i}`,
        normalizedUrl: `https://${dom}/item/${i}`,
        domain: dom,
        title: `Entry ${i} on ${dom}`,
        visitTime,
        transitionType: 'link',
        categoryId: cat,
        topicIds: [],
        isExcluded: false,
      });
    }

    await db.visits.bulkAdd(batch);
    const rebuildResult = await rebuildAllAggregatesFromVisits();
    expect(rebuildResult.rebuiltDomains).toBe(17);
    expect(rebuildResult.rebuiltDays).toBeGreaterThan(10);

    const t0 = performance.now();
    const snapshot = await buildDashboardSnapshotFromDB({
      dateFilter: { preset: '30d' },
      settings: DEFAULT_SETTINGS,
      collectionStatus: 'active',
      hasHistoryPermission: true,
    });
    const page1 = await queryRecentActivityFromDB({
      range: { preset: '30d' },
      categoryId: 'ai-ml',
      search: 'arxiv',
      offset: 0,
      limit: 20,
    });
    const elapsedMs = performance.now() - t0;

    expect(snapshot.totalVisits).toBeGreaterThan(3000);
    expect(page1.items).toHaveLength(20);
    expect(page1.hasMore).toBe(true);
    expect(page1.items.every((v) => v.domain === 'arxiv.org')).toBe(true);
    expect(elapsedMs).toBeLessThan(3000);
  });
});
