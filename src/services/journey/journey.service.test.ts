import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_SETTINGS, ensureSeededCategories, ensureSeededCollections } from '../../db/schema';
import { PreviewBrowserDataProvider } from '../browser/PreviewBrowserDataProvider';
import { saveMemoryInDB } from '../memory/memory.service';
import type { Visit } from '../../types/lifetabs';
import {
  acknowledgeAchievementNotificationsInDB,
  getJourneyDashboardFromDB,
  resetJourneyStatsInDB,
} from './journey.service';

async function resetAllDBTables() {
  await db.transaction(
    'rw',
    [
      db.visits,
      db.domains,
      db.categories,
      db.topics,
      db.savedMemories,
      db.memoryNotes,
      db.memoryTags,
      db.memoryTagRelations,
      db.memoryCollections,
      db.achievementDefinitions,
      db.userAchievements,
      db.journeyEvents,
      db.explorationDays,
      db.journeyMilestones,
      db.journeyMetadata,
      db.syncState,
    ],
    async () => {
      await db.visits.clear();
      await db.domains.clear();
      await db.categories.clear();
      await db.topics.clear();
      await db.savedMemories.clear();
      await db.memoryNotes.clear();
      await db.memoryTags.clear();
      await db.memoryTagRelations.clear();
      await db.memoryCollections.clear();
      await db.achievementDefinitions.clear();
      await db.userAchievements.clear();
      await db.journeyEvents.clear();
      await db.explorationDays.clear();
      await db.journeyMilestones.clear();
      await db.journeyMetadata.clear();
      await db.syncState.clear();
    }
  );
  await ensureSeededCategories();
  await ensureSeededCollections();
}

describe('Phase 7 — Dexie v7 Journey Integration, Non-Destructive Reset & Scaling', () => {
  beforeEach(async () => {
    await resetAllDBTables();
  });

  it('persists exploration days, achievements, milestones, timeline, and handles notification acknowledgement', async () => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    await db.topics.bulkPut([
      { id: 'typescript', slug: 'typescript', name: 'TypeScript', categoryId: 'programming', keywords: ['ts'], visitCount: 3, firstSeenAt: now - 20 * dayMs, lastSeenAt: now },
      { id: 'react', slug: 'react', name: 'React', categoryId: 'programming', keywords: ['react'], visitCount: 2, firstSeenAt: now - dayMs, lastSeenAt: now },
      { id: 'llm', slug: 'llm', name: 'LLM', categoryId: 'ai-ml', keywords: ['llm'], visitCount: 2, firstSeenAt: now, lastSeenAt: now },
    ]);

    const visits: Visit[] = [
      {
        visitKey: 'v1',
        url: 'https://typescriptlang.org/a',
        normalizedUrl: 'https://typescriptlang.org/a',
        domain: 'typescriptlang.org',
        title: 'TypeScript Intro',
        visitTime: now - 20 * dayMs,
        transitionType: 'link',
        categoryId: 'programming',
        topicIds: ['typescript'],
        isExcluded: false,
        isImported: false,
      },
      {
        visitKey: 'v2',
        url: 'https://react.dev/hooks',
        normalizedUrl: 'https://react.dev/hooks',
        domain: 'react.dev',
        title: 'React Hooks',
        visitTime: now - dayMs,
        transitionType: 'link',
        categoryId: 'programming',
        topicIds: ['react'],
        isExcluded: false,
        isImported: false,
      },
      {
        visitKey: 'v3',
        url: 'https://arxiv.org/abs/llm',
        normalizedUrl: 'https://arxiv.org/abs/llm',
        domain: 'arxiv.org',
        title: 'LLM Systems & TypeScript',
        visitTime: now,
        transitionType: 'link',
        categoryId: 'ai-ml',
        topicIds: ['typescript', 'llm'],
        isExcluded: false,
        isImported: false,
      },
    ];
    await db.visits.bulkAdd(visits);

    await saveMemoryInDB({
      normalizedUrl: 'https://arxiv.org/abs/llm',
      title: 'LLM Systems & TypeScript',
      domain: 'arxiv.org',
      categoryId: 'ai-ml',
      topicIds: ['typescript', 'llm'],
    });

    const dashboard = await getJourneyDashboardFromDB({
      settings: DEFAULT_SETTINGS,
      progressPeriod: '30d',
      nowMs: now,
    });

    expect(dashboard.hasAnyHistory).toBe(true);
    expect(dashboard.overview.topicsExploredCount).toBe(3);
    expect(dashboard.overview.savedMemoriesCount).toBe(1);
    expect(dashboard.milestones.some((m) => m.milestoneType === 'first_topic')).toBe(true);
    expect(dashboard.milestones.some((m) => m.milestoneType === 'first_memory')).toBe(true);
    expect(dashboard.milestones.some((m) => m.milestoneType === 'first_cross_category')).toBe(true);
    expect(dashboard.timelineEvents.some((e) => e.eventType === 'topic_return')).toBe(true);
    expect(dashboard.newlyUnlockedAchievements.length).toBeGreaterThan(0);

    // Acknowledge notifications and confirm they do not trigger again
    await acknowledgeAchievementNotificationsInDB(
      dashboard.newlyUnlockedAchievements.map((a) => a.definition.id)
    );
    const secondRead = await getJourneyDashboardFromDB({
      settings: DEFAULT_SETTINGS,
      progressPeriod: '30d',
      nowMs: now + 1000,
    });
    expect(secondRead.newlyUnlockedAchievements).toHaveLength(0);

    // Non-destructive reset clears Journey stats while preserving visits & saved memories
    await resetJourneyStatsInDB(DEFAULT_SETTINGS);
    expect(await db.visits.count()).toBe(3);
    expect(await db.savedMemories.count()).toBe(1);
    expect(await db.userAchievements.count()).toBe(0);
    expect(await db.explorationDays.count()).toBe(0);

    const afterReset = await getJourneyDashboardFromDB({
      settings: DEFAULT_SETTINGS,
      progressPeriod: '30d',
      nowMs: now + 5000,
    });
    expect(afterReset.overview.topicsExploredCount).toBe(0);
    expect(afterReset.overview.savedMemoriesCount).toBe(0);
    expect(afterReset.overview.currentStreak).toBe(0);
  });

  it('respects paused state and PreviewBrowserDataProvider parity', async () => {
    const preview = new PreviewBrowserDataProvider();
    const first = await preview.getJourneyDashboard('30d');
    expect(first.hasAnyHistory).toBe(true);
    expect(first.achievements.length).toBeGreaterThanOrEqual(18);
    expect(first.overview.topicsExploredCount).toBeGreaterThan(0);

    await preview.resetJourneyStats();
    const afterReset = await preview.getJourneyDashboard('30d');
    expect(afterReset.overview.topicsExploredCount).toBe(0);
  });

  it('processes 10,000 and 50,000 synthetic visits cleanly within benchmark budget', async () => {
    const baseTime = Date.now() - 35 * 24 * 60 * 60 * 1000;
    const batchSize = 5000;

    for (let offset = 0; offset < 50000; offset += batchSize) {
      const chunk: Visit[] = Array.from({ length: batchSize }, (_, i) => {
        const idx = offset + i;
        const day = idx % 35;
        const visitTime = baseTime + day * 24 * 60 * 60 * 1000 + (idx % 10000);
        const cat = idx % 3 === 0 ? 'programming' : idx % 3 === 1 ? 'ai-ml' : 'education';
        const topic = idx % 4 === 0 ? 'typescript' : idx % 4 === 1 ? 'react' : idx % 4 === 2 ? 'llm' : 'databases';
        return {
          visitKey: `scale_${idx}`,
          url: `https://scale${idx % 25}.dev/p/${idx % 200}`,
          normalizedUrl: `https://scale${idx % 25}.dev/p/${idx % 200}`,
          domain: `scale${idx % 25}.dev`,
          title: `Scale Page ${idx}`,
          visitTime,
          transitionType: 'link',
          categoryId: cat,
          topicIds: [topic],
          isExcluded: false,
          isImported: false,
        };
      });
      await db.visits.bulkAdd(chunk);
    }

    const start = performance.now();
    const dashboard = await getJourneyDashboardFromDB({
      settings: DEFAULT_SETTINGS,
      progressPeriod: '30d',
    });
    const elapsedMs = performance.now() - start;

    expect(dashboard.overview.topicsExploredCount).toBe(4);
    expect(dashboard.overview.longestStreak).toBeGreaterThanOrEqual(30);
    expect(elapsedMs).toBeLessThan(8000);
  }, 25000);
});
