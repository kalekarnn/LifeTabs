import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_SETTINGS } from '../../db/schema';
import type { ExtensionSettings } from '../../types/lifetabs';
import { runRetentionCleanup } from '../privacy/retentionService';
import {
  processHistoryRemoved,
  processIncrementalVisit,
  runPaginatedHistoryImport,
  type HistoryApiAdapter,
  type HistoryQueryItem,
} from './historySyncService';

const BASE_SETTINGS: ExtensionSettings = {
  ...DEFAULT_SETTINGS,
  consentGranted: true,
  collectionEnabled: true,
  trackingPaused: false,
  excludedDomains: ['blocked.example.com'],
};

function createMockAdapter(items: HistoryQueryItem[], failFirstSearch = false): HistoryApiAdapter {
  let failedOnce = false;
  return {
    async search({ startTime, endTime = Date.now(), maxResults }) {
      if (failFirstSearch && !failedOnce) {
        failedOnce = true;
        throw new Error('Transient history error');
      }
      return items
        .filter((i) => {
          const t = i.lastVisitTime ?? 0;
          return t >= startTime && t <= endTime;
        })
        .sort((a, b) => (b.lastVisitTime ?? 0) - (a.lastVisitTime ?? 0))
        .slice(0, maxResults);
    },
    async getVisits({ url }) {
      const match = items.find((i) => i.url === url);
      if (!match) return [];
      return [
        {
          visitId: `v_${match.id ?? url}`,
          visitTime: match.lastVisitTime,
          transition: 'link',
        },
      ];
    },
  };
}

describe('History Sync, Aggregation, Deletion, Retention & Scale', () => {
  beforeEach(async () => {
    await db.transaction(
      'rw',
      [db.visits, db.domains, db.sessions, db.dailyStats, db.memories, db.syncState, db.categories],
      async () => {
        await db.visits.clear();
        await db.domains.clear();
        await db.sessions.clear();
        await db.dailyStats.clear();
        await db.memories.clear();
        await db.syncState.clear();
        await db.categories.clear();
      }
    );
  });

  it('imports paginated history with retries, exclusions, deduplication, and domain aggregation', async () => {
    const now = Date.now();
    const synthetic: HistoryQueryItem[] = [
      { id: '1', url: 'https://github.com/facebook/react?utm_source=x', title: 'React', lastVisitTime: now - 10_000, visitCount: 2 },
      { id: '2', url: 'https://blocked.example.com/private', title: 'Blocked', lastVisitTime: now - 20_000, visitCount: 1 },
      { id: '3', url: 'chrome://settings', title: 'Settings', lastVisitTime: now - 30_000, visitCount: 1 },
      { id: '4', url: 'https://arxiv.org/abs/2402.17764', title: 'Paper', lastVisitTime: now - 40_000, visitCount: 1 },
    ];

    const adapter = createMockAdapter(synthetic, true);

    const state = await runPaginatedHistoryImport({
      adapter,
      settings: BASE_SETTINGS,
      importRangeDays: 30,
      resumeFromCheckpoint: false,
    });

    expect(state.syncStatus).toBe('completed');
    expect(state.totalImported).toBe(2);

    // Re-running import must be idempotent (zero duplicate visits)
    const rerun = await runPaginatedHistoryImport({
      adapter,
      settings: BASE_SETTINGS,
      importRangeDays: 30,
      resumeFromCheckpoint: false,
    });
    expect(await db.visits.count()).toBe(2);
    expect(rerun.initialImportComplete).toBe(true);

    const githubDomain = await db.domains.get('github.com');
    expect(githubDomain?.visitCount).toBe(1);
    expect(githubDomain?.categoryId).toBe('programming');
  });

  it('supports incremental onVisited capture, pause/resume, and deletion sync preserving pinned memories', async () => {
    const now = Date.now();

    // Seed a pinned user memory
    await db.memories.put({
      id: 'mem-1',
      title: 'Important Research',
      domain: 'arxiv.org',
      description: 'Keep forever',
      createdAt: now - 200 * 24 * 60 * 60 * 1000,
      tags: ['research'],
      sourceVisitIds: [],
      isPinned: true,
    });

    // Paused collection should ignore visits
    const skipped = await processIncrementalVisit(
      { id: '10', url: 'https://react.dev/learn', title: 'Learn React', lastVisitTime: now },
      { ...BASE_SETTINGS, trackingPaused: true }
    );
    expect(skipped).toBe(false);
    expect(await db.visits.count()).toBe(0);

    // Active collection persists visit and updates domain aggregate
    const added = await processIncrementalVisit(
      { id: '11', url: 'https://react.dev/learn?utm_medium=social', title: 'Learn React', lastVisitTime: now },
      BASE_SETTINGS
    );
    expect(added).toBe(true);
    expect(await db.visits.count()).toBe(1);
    expect((await db.domains.get('react.dev'))?.visitCount).toBe(1);

    // Chrome history URL removal deletes matching visit and recalculates domain while keeping pinned memory
    const removed = await processHistoryRemoved({
      allHistory: false,
      urls: ['https://react.dev/learn'],
    });
    expect(removed.deletedCount).toBe(1);
    expect(await db.visits.count()).toBe(0);
    expect(await db.domains.get('react.dev')).toBeUndefined();
    expect(await db.memories.get('mem-1')).toBeDefined();
  });

  it('runs batched retention cleanup without deleting pinned memories', async () => {
    const now = Date.now();
    const oldVisitTime = now - 120 * 24 * 60 * 60 * 1000;
    const recentVisitTime = now - 2 * 24 * 60 * 60 * 1000;

    await db.visits.bulkAdd([
      {
        visitKey: 'old::1',
        url: 'https://github.com/old',
        normalizedUrl: 'https://github.com/old',
        domain: 'github.com',
        title: 'Old',
        visitTime: oldVisitTime,
        transitionType: 'link',
        categoryId: 'programming',
        topicIds: [],
        isExcluded: false,
      },
      {
        visitKey: 'new::1',
        url: 'https://github.com/new',
        normalizedUrl: 'https://github.com/new',
        domain: 'github.com',
        title: 'New',
        visitTime: recentVisitTime,
        transitionType: 'link',
        categoryId: 'programming',
        topicIds: [],
        isExcluded: false,
      },
    ]);

    await db.memories.put({
      id: 'pinned-old',
      title: 'Pinned Old',
      domain: 'github.com',
      description: 'Never prune',
      createdAt: oldVisitTime,
      tags: [],
      sourceVisitIds: [],
      isPinned: true,
    });

    const cleanup = await runRetentionCleanup(BASE_SETTINGS, now);
    expect(cleanup.deletedVisits).toBe(1);
    expect(await db.visits.count()).toBe(1);
    expect(await db.memories.get('pinned-old')).toBeDefined();
  });

  it('processes 10,000 synthetic history records in paginated batches efficiently', async () => {
    const now = Date.now();
    const tenThousand: HistoryQueryItem[] = Array.from({ length: 10_000 }, (_, i) => ({
      id: `item_${i}`,
      url: `https://docs.example${i % 25}.org/page/${i}`,
      title: `Doc Page ${i}`,
      lastVisitTime: now - (i + 1) * 1000,
      visitCount: 1,
    }));

    const adapter = createMockAdapter(tenThousand);
    const result = await runPaginatedHistoryImport({
      adapter,
      settings: BASE_SETTINGS,
      importRangeDays: 30,
      resumeFromCheckpoint: false,
    });

    expect(result.syncStatus).toBe('completed');
    expect(result.totalImported).toBe(10_000);
    expect(await db.visits.count()).toBe(10_000);
    expect(await db.domains.count()).toBe(25);
  }, 20_000);
});
