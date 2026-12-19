import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  db,
  DEFAULT_DISCOVERY_PREFERENCES,
  DEFAULT_SETTINGS,
  ensureSeededCategories,
  ensureSeededCollections,
} from '../../db/schema';
import type { PageTopicRecord, Visit } from '../../types/lifetabs';
import { PreviewBrowserDataProvider } from '../browser/PreviewBrowserDataProvider';
import { saveMemoryInDB } from '../memory/memory.service';
import {
  clearDiscoverHistoryFromDB,
  getDiscoverDashboardFromDB,
  markDiscoveriesReadAndSyncInDB,
  submitDiscoveryFeedbackAndReRankInDB,
  updateDiscoveryPreferencesInDB,
} from './discover.service';
import { pruneExpiredDiscoveriesInDB } from './discovery-scheduler.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

async function resetDiscoverDB() {
  await db.transaction(
    'rw',
    [
      db.visits,
      db.domains,
      db.categories,
      db.topics,
      db.pageTopics,
      db.savedMemories,
      db.memoryNotes,
      db.memoryTags,
      db.memoryTagRelations,
      db.memoryCollections,
      db.discoveries,
      db.discoveryFeedback,
      db.discoveryPreferences,
      db.discoveryRunMetadata,
    ],
    async () => {
      await db.visits.clear();
      await db.domains.clear();
      await db.categories.clear();
      await db.topics.clear();
      await db.pageTopics.clear();
      await db.savedMemories.clear();
      await db.memoryNotes.clear();
      await db.memoryTags.clear();
      await db.memoryTagRelations.clear();
      await db.memoryCollections.clear();
      await db.discoveries.clear();
      await db.discoveryFeedback.clear();
      await db.discoveryPreferences.clear();
      await db.discoveryRunMetadata.clear();
    }
  );
  await ensureSeededCategories();
  await ensureSeededCollections();
}

async function seedStandardHistory(now = Date.now()) {
  await db.topics.bulkPut([
    { id: 'ai-agents', slug: 'ai-agents', name: 'AI Agents', categoryId: 'ai-ml', keywords: ['agent'], visitCount: 5, firstSeenAt: now - 5 * DAY_MS, lastSeenAt: now },
    { id: 'typescript', slug: 'typescript', name: 'TypeScript', categoryId: 'programming', keywords: ['ts'], visitCount: 5, firstSeenAt: now - 18 * DAY_MS, lastSeenAt: now - 1 * DAY_MS },
  ]);

  const rawVisits: Visit[] = [
    { visitKey: 'v1', url: 'https://arxiv.org/a1', normalizedUrl: 'https://arxiv.org/a1', domain: 'arxiv.org', title: 'AI Agents Part 1', visitTime: now - 1 * HOUR_MS, transitionType: 'link', categoryId: 'ai-ml', topicIds: ['ai-agents'], isExcluded: false, isImported: false },
    { visitKey: 'v2', url: 'https://github.com/a2', normalizedUrl: 'https://github.com/a2', domain: 'github.com', title: 'AI Agents Repo', visitTime: now - 2 * HOUR_MS, transitionType: 'link', categoryId: 'ai-ml', topicIds: ['ai-agents'], isExcluded: false, isImported: false },
    { visitKey: 'v3', url: 'https://huggingface.co/a3', normalizedUrl: 'https://huggingface.co/a3', domain: 'huggingface.co', title: 'Local AI Agents', visitTime: now - 1 * DAY_MS, transitionType: 'link', categoryId: 'ai-ml', topicIds: ['ai-agents'], isExcluded: false, isImported: false },
    { visitKey: 'v4', url: 'https://arxiv.org/a4', normalizedUrl: 'https://arxiv.org/a4', domain: 'arxiv.org', title: 'AI Agents Memory', visitTime: now - 2 * DAY_MS, transitionType: 'link', categoryId: 'ai-ml', topicIds: ['ai-agents'], isExcluded: false, isImported: false },
    { visitKey: 'v5', url: 'https://github.com/a5', normalizedUrl: 'https://github.com/a5', domain: 'github.com', title: 'AI Agents Eval', visitTime: now - 3 * DAY_MS, transitionType: 'link', categoryId: 'ai-ml', topicIds: ['ai-agents'], isExcluded: false, isImported: false },
    { visitKey: 'v6', url: 'https://typescriptlang.org/t1', normalizedUrl: 'https://typescriptlang.org/t1', domain: 'typescriptlang.org', title: 'TS Types', visitTime: now - 15 * DAY_MS, transitionType: 'link', categoryId: 'programming', topicIds: ['typescript'], isExcluded: false, isImported: false },
    { visitKey: 'v7', url: 'https://typescriptlang.org/t1', normalizedUrl: 'https://typescriptlang.org/t1', domain: 'typescriptlang.org', title: 'TS Types', visitTime: now - 17 * DAY_MS, transitionType: 'link', categoryId: 'programming', topicIds: ['typescript'], isExcluded: false, isImported: false },
    { visitKey: 'v8', url: 'https://typescriptlang.org/t1', normalizedUrl: 'https://typescriptlang.org/t1', domain: 'typescriptlang.org', title: 'TS Types', visitTime: now - 19 * DAY_MS, transitionType: 'link', categoryId: 'programming', topicIds: ['typescript'], isExcluded: false, isImported: false },
  ];

  const pageTopics: PageTopicRecord[] = rawVisits.map((v) => ({
    visitKey: v.visitKey,
    domain: v.domain,
    title: v.title,
    visitTime: v.visitTime,
    primaryCategoryId: v.categoryId,
    confidence: 0.9,
    method: 'domain_and_title',
    reason: 'Local rules',
    matchedSignals: v.topicIds,
    isManualOverride: false,
    topicIds: v.topicIds,
    topicNames: v.topicIds,
    primaryTopicId: v.topicIds[0],
    processedAt: v.visitTime,
  }));

  await db.visits.bulkPut(rawVisits);
  await db.pageTopics.bulkPut(pageTopics);
}

describe('Phase 8 — Dexie v8 Discover Integration, Idempotency, Preferences & Scaling', () => {
  beforeEach(async () => {
    await resetDiscoverDB();
  });

  it('persists discoveries idempotently, handles read/dismiss/restore/clear without deleting memories, and respects manual cooldown', async () => {
    const now = Date.now();
    await seedStandardHistory(now);
    await saveMemoryInDB({
      normalizedUrl: 'https://typescriptlang.org/t1',
      url: 'https://typescriptlang.org/t1',
      title: 'TS Types',
      domain: 'typescriptlang.org',
      categoryId: 'programming',
      topicIds: ['typescript'],
      firstVisitedAt: now - 19 * DAY_MS,
      lastVisitedAt: now - 15 * DAY_MS,
      visitCount: 3,
    });

    const first = await getDiscoverDashboardFromDB({ settings: DEFAULT_SETTINGS, nowMs: now });
    expect(first.discoveries.length).toBeGreaterThanOrEqual(2);
    const firstId = first.discoveries[0].id;

    // Mark read & verify preserved across re-run
    await markDiscoveriesReadAndSyncInDB([firstId]);
    const afterRead = await getDiscoverDashboardFromDB({
      settings: DEFAULT_SETTINGS,
      forceRefresh: true,
      nowMs: now,
    });
    expect(afterRead.discoveries.find((d) => d.id === firstId)?.status).toBe('read');

    // Dismiss & Undo Dismiss (Restore)
    const afterDismiss = await submitDiscoveryFeedbackAndReRankInDB({
      discoveryId: firstId,
      feedbackType: 'dismiss',
      settings: DEFAULT_SETTINGS,
    });
    expect(afterDismiss.discoveries.some((d) => d.id === firstId)).toBe(false);
    expect(afterDismiss.dismissedDiscoveries.some((d) => d.id === firstId)).toBe(true);

    const afterRestore = await submitDiscoveryFeedbackAndReRankInDB({
      discoveryId: firstId,
      feedbackType: 'restore',
      settings: DEFAULT_SETTINGS,
    });
    expect(afterRestore.discoveries.some((d) => d.id === firstId)).toBe(true);
    expect(afterRestore.dismissedDiscoveries.some((d) => d.id === firstId)).toBe(false);

    // Manual frequency gates automatic re-run until forceRefresh
    await updateDiscoveryPreferencesInDB({ frequency: 'manual' });
    const gated = await getDiscoverDashboardFromDB({ settings: DEFAULT_SETTINGS, nowMs: now });
    expect(gated.isCooldownSkipped).toBe(true);

    // Clear discovery history preserves visits and saved memories
    await clearDiscoverHistoryFromDB(DEFAULT_SETTINGS);
    expect(await db.visits.count()).toBe(8);
    expect(await db.savedMemories.count()).toBe(1);
    expect(await db.discoveryFeedback.count()).toBe(0);
  });

  it('prunes expired discoveries during retention without deleting saved memories', async () => {
    const now = Date.now();
    await db.discoveries.put({
      ...DEFAULT_DISCOVERY_PREFERENCES,
      id: 'expired_card',
      type: 'NEW_TOPIC',
      section: 'new',
      title: 'Old card',
      subtitle: 'Old',
      explanation: 'Old',
      whyShown: 'Old',
      confidence: 'low',
      confidenceScore: 40,
      relevanceScore: 40,
      status: 'read',
      generatedAt: now - 30 * DAY_MS,
      updatedAt: now - 30 * DAY_MS,
      expiresAt: now - 10 * DAY_MS,
      periodStart: now - 35 * DAY_MS,
      periodEnd: now - 30 * DAY_MS,
      periodKey: '2026-11-01',
      relatedTopicIds: [],
      relatedTopicNames: [],
      relatedCategoryIds: [],
      relatedCategoryNames: [],
      relatedDomains: [],
      relatedMemoryIds: [],
      evidence: { metrics: [], samplePages: [], timeframeLabel: 'Old', ruleSummary: 'Old' },
      actionTarget: { kind: 'topic', label: 'Open' },
    });

    const pruned = await pruneExpiredDiscoveriesInDB(now);
    expect(pruned).toBe(1);
    expect(await db.discoveries.get('expired_card')).toBeUndefined();
  });

  it('computes Discover dashboard cleanly on 10,000+ stored visits within budget', async () => {
    const now = Date.now();
    const total = 10000;
    const visits: Visit[] = new Array(total);
    const pageTopics: PageTopicRecord[] = new Array(total);

    for (let i = 0; i < total; i += 1) {
      const visitTime = now - (i % 60) * DAY_MS - (i % 24) * HOUR_MS;
      const tid = i % 3 === 0 ? 'ai-agents' : i % 3 === 1 ? 'typescript' : 'react';
      const cat = tid === 'ai-agents' ? 'ai-ml' : 'programming';
      const domain = i % 2 === 0 ? 'github.com' : 'arxiv.org';
      const visitKey = `scale_${i}`;
      visits[i] = {
        visitKey,
        url: `https://${domain}/page-${i % 200}`,
        normalizedUrl: `https://${domain}/page-${i % 200}`,
        domain,
        title: `${tid} reference ${i % 50}`,
        visitTime,
        transitionType: 'link',
        categoryId: cat,
        topicIds: [tid],
        isExcluded: false,
        isImported: false,
      };
      pageTopics[i] = {
        visitKey,
        domain,
        title: `${tid} reference ${i % 50}`,
        visitTime,
        primaryCategoryId: cat,
        confidence: 0.9,
        method: 'domain_and_title',
        reason: 'Rule',
        matchedSignals: [tid],
        isManualOverride: false,
        topicIds: [tid],
        topicNames: [tid],
        primaryTopicId: tid,
        processedAt: visitTime,
      };
    }

    await db.visits.bulkAdd(visits);
    await db.pageTopics.bulkAdd(pageTopics);

    const start = performance.now();
    const dashboard = await getDiscoverDashboardFromDB({ settings: DEFAULT_SETTINGS, nowMs: now });
    const elapsedMs = performance.now() - start;

    expect(dashboard.discoveries.length).toBeGreaterThan(0);
    expect(dashboard.weeklyReports.length).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(8000);
  }, 15000);

  it('maintains full Discover parity in PreviewBrowserDataProvider', async () => {
    const preview = new PreviewBrowserDataProvider();
    const initial = await preview.getDiscoverDashboard();

    expect(initial.insufficientData).toBe(false);
    expect(initial.discoveries.length).toBeGreaterThan(0);
    expect(initial.weeklyReports.length).toBeGreaterThan(0);
    expect(initial.monthlyReports.length).toBeGreaterThan(0);

    const targetId = initial.discoveries[0].id;
    const dismissed = await preview.submitDiscoveryFeedback(targetId, 'dismiss');
    expect(dismissed.dismissedDiscoveries.some((d) => d.id === targetId)).toBe(true);

    const restored = await preview.submitDiscoveryFeedback(targetId, 'restore');
    expect(restored.discoveries.some((d) => d.id === targetId)).toBe(true);

    await preview.updateDiscoveryPreferences({ enabled: false });
    const disabled = await preview.getDiscoverDashboard();
    expect(disabled.preferences.enabled).toBe(false);
    expect(disabled.discoveries).toHaveLength(0);
  });
});
