import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, ensureSeededCategories, ensureSeededCollections } from '../../db/schema';
import type { Visit } from '../../types/lifetabs';
import { getMemoryRediscoveryFromDB } from './memory-rediscovery.service';
import { findRelatedMemoriesFromDB } from './memory-related.service';
import {
  getMemoryDetailFromDB,
  invalidateMemorySearchCache,
  queryMemoriesFromDB,
} from './memory-search.service';
import { saveMemoryInDB } from './memory.service';

const DAY_MS = 24 * 60 * 60 * 1000;

async function resetDatabase() {
  await db.transaction(
    'rw',
    [
      db.visits,
      db.domains,
      db.categories,
      db.topics,
      db.categoryOverrides,
      db.savedMemories,
      db.memoryNotes,
      db.memoryTags,
      db.memoryTagRelations,
      db.memoryCollections,
    ],
    async () => {
      await db.visits.clear();
      await db.domains.clear();
      await db.categories.clear();
      await db.topics.clear();
      await db.categoryOverrides.clear();
      await db.savedMemories.clear();
      await db.memoryNotes.clear();
      await db.memoryTags.clear();
      await db.memoryTagRelations.clear();
      await db.memoryCollections.clear();
    }
  );
  await ensureSeededCategories();
  await ensureSeededCollections();
  invalidateMemorySearchCache();
}

describe('Phase 5 — Local Search, Filtering, Related Memories, Rediscovery & Scale', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('searches across title, domain, URL, extracted topics, categories, tags, and notes with exact-over-partial ranking', async () => {
    const now = Date.now();
    await db.topics.bulkPut([
      {
        id: 'langchain',
        slug: 'langchain',
        name: 'LangChain',
        categoryId: 'ai-ml',
        keywords: ['langchain'],
        visitCount: 4,
        important: true,
        isCustom: false,
      },
      {
        id: 'typescript',
        slug: 'typescript',
        name: 'TypeScript',
        categoryId: 'development',
        keywords: ['typescript'],
        visitCount: 2,
        important: false,
        isCustom: false,
      },
    ]);

    await db.visits.bulkAdd([
      {
        visitKey: 'v1',
        url: 'https://arxiv.org/abs/2402.17764',
        normalizedUrl: 'https://arxiv.org/abs/2402.17764',
        domain: 'arxiv.org',
        title: 'LangChain',
        visitTime: now - 60_000,
        transitionType: 'link',
        categoryId: 'ai-ml',
        topicIds: ['langchain'],
        isExcluded: false,
      },
      {
        visitKey: 'v2',
        url: 'https://github.com/langchain-ai/langgraph',
        normalizedUrl: 'https://github.com/langchain-ai/langgraph',
        domain: 'github.com',
        title: 'Stateful AI Agents in LangGraph',
        visitTime: now - 2 * 60_000,
        transitionType: 'link',
        categoryId: 'development',
        topicIds: ['langchain', 'typescript'],
        isExcluded: false,
      },
      {
        visitKey: 'v3',
        url: 'https://spring.io/guides/gs/spring-boot/',
        normalizedUrl: 'https://spring.io/guides/gs/spring-boot/',
        domain: 'spring.io',
        title: 'Java Spring Boot Guide',
        visitTime: now - 3 * 60_000,
        transitionType: 'link',
        categoryId: 'development',
        topicIds: [],
        isExcluded: false,
      },
    ]);

    await saveMemoryInDB({
      normalizedUrl: 'https://spring.io/guides/gs/spring-boot/',
      title: 'Java Spring Boot Guide',
      domain: 'spring.io',
      noteContent: 'Compare JVM dependency injection against TypeScript microservices.',
      tags: ['Backend Blueprint'],
    });

    // Search "LangChain" -> exact title ('LangChain') ranks above topic/url match
    const topicSearch = await queryMemoriesFromDB({ search: 'LangChain', sortBy: 'relevance' });
    expect(topicSearch.items.length).toBe(2);
    expect(topicSearch.items[0].normalizedUrl).toBe('https://arxiv.org/abs/2402.17764');

    // Search inside personal note ("microservices")
    const noteSearch = await queryMemoriesFromDB({ search: 'microservices' });
    expect(noteSearch.items.length).toBe(1);
    expect(noteSearch.items[0].domain).toBe('spring.io');
    expect(noteSearch.items[0].matchedFields).toContain('note');

    // Search inside personal tag ("Backend Blueprint")
    const tagSearch = await queryMemoriesFromDB({ search: 'Backend Blueprint' });
    expect(tagSearch.items.length).toBe(1);
    expect(tagSearch.items[0].matchedFields).toContain('tag');

    // Search by URL substring ("langgraph")
    const urlSearch = await queryMemoriesFromDB({ search: 'langgraph' });
    expect(urlSearch.items.length).toBe(1);
    expect(urlSearch.items[0].domain).toBe('github.com');

    // Search by category ("Artificial Intelligence")
    const catSearch = await queryMemoriesFromDB({ search: 'Artificial Intelligence' });
    expect(catSearch.items.some((i) => i.domain === 'arxiv.org')).toBe(true);
  });

  it('applies quick filters, facet filters, sorting, and empty-state counts accurately', async () => {
    const now = Date.now();
    await db.visits.bulkAdd([
      {
        visitKey: 'f1',
        url: 'https://a.dev/old',
        normalizedUrl: 'https://a.dev/old',
        domain: 'a.dev',
        title: 'Old Page',
        visitTime: now - 20 * DAY_MS,
        transitionType: 'link',
        categoryId: 'development',
        topicIds: ['typescript'],
        isExcluded: false,
      },
      {
        visitKey: 'f2',
        url: 'https://b.dev/freq',
        normalizedUrl: 'https://b.dev/freq',
        domain: 'b.dev',
        title: 'Frequent Page',
        visitTime: now - 1 * 60_000,
        transitionType: 'link',
        categoryId: 'ai-ml',
        topicIds: ['ai-agents'],
        isExcluded: false,
      },
      {
        visitKey: 'f3',
        url: 'https://b.dev/freq',
        normalizedUrl: 'https://b.dev/freq',
        domain: 'b.dev',
        title: 'Frequent Page',
        visitTime: now - 2 * 60_000,
        transitionType: 'link',
        categoryId: 'ai-ml',
        topicIds: ['ai-agents'],
        isExcluded: false,
      },
      {
        visitKey: 'f4',
        url: 'https://b.dev/freq',
        normalizedUrl: 'https://b.dev/freq',
        domain: 'b.dev',
        title: 'Frequent Page',
        visitTime: now - 3 * 60_000,
        transitionType: 'link',
        categoryId: 'ai-ml',
        topicIds: ['ai-agents'],
        isExcluded: false,
      },
    ]);

    await saveMemoryInDB({
      normalizedUrl: 'https://a.dev/old',
      title: 'Old Page',
      domain: 'a.dev',
      isPinned: true,
      tags: ['Archive'],
    });

    const pinnedRes = await queryMemoriesFromDB({ quickFilter: 'pinned' });
    expect(pinnedRes.items.length).toBe(1);
    expect(pinnedRes.totalPinnedCount).toBe(1);

    const freqRes = await queryMemoriesFromDB({ quickFilter: 'frequently_revisited' });
    expect(freqRes.items.length).toBe(1);
    expect(freqRes.items[0].visitCount).toBe(3);

    const oldestRes = await queryMemoriesFromDB({ sortBy: 'oldest' });
    expect(oldestRes.items[0].domain).toBe('a.dev');

    const freqSortRes = await queryMemoriesFromDB({ sortBy: 'frequency' });
    expect(freqSortRes.items[0].domain).toBe('b.dev');

    const emptyRes = await queryMemoriesFromDB({ search: 'nonexistent_xyz_token' });
    expect(emptyRes.items.length).toBe(0);
    expect(emptyRes.totalMatching).toBe(0);
  });

  it('finds weighted related memories with explicit reasons and generates rediscovery shelves', async () => {
    const now = Date.now();
    await db.topics.bulkPut([
      {
        id: 'ai-agents',
        slug: 'ai-agents',
        name: 'AI Agents',
        categoryId: 'ai-ml',
        keywords: ['agents'],
        visitCount: 5,
        important: true,
        isCustom: false,
      },
    ]);

    const visits: Visit[] = [
      // Frequently revisited (4x in last 30d)
      ...[0, 1, 2, 3].map((idx) => ({
        visitKey: `freq_${idx}`,
        url: 'https://github.com/agent-sdk',
        normalizedUrl: 'https://github.com/agent-sdk',
        domain: 'github.com',
        title: 'Agent SDK Reference',
        visitTime: now - (idx + 2) * DAY_MS,
        transitionType: 'link' as const,
        categoryId: 'ai-ml',
        topicIds: ['ai-agents'],
        isExcluded: false,
      })),
      // Recently revisited (2x in last 7d)
      ...[0, 1].map((idx) => ({
        visitKey: `recent_${idx}`,
        url: 'https://arxiv.org/abs/agent-memory',
        normalizedUrl: 'https://arxiv.org/abs/agent-memory',
        domain: 'arxiv.org',
        title: 'Agent Memory Systems Paper',
        visitTime: now - (idx + 1) * 3600_000,
        transitionType: 'link' as const,
        categoryId: 'ai-ml',
        topicIds: ['ai-agents'],
        isExcluded: false,
      })),
      // Forgotten gem (>=3 visits, >14d untouched)
      ...[18, 20, 22].map((days, idx) => ({
        visitKey: `gem_${idx}`,
        url: 'https://d3js.org/force',
        normalizedUrl: 'https://d3js.org/force',
        domain: 'd3js.org',
        title: 'D3 Force Simulation Guide',
        visitTime: now - days * DAY_MS,
        transitionType: 'link' as const,
        categoryId: 'development',
        topicIds: ['d3'],
        isExcluded: false,
      })),
      // Continue exploring candidate (1 visit, matches important topic, >24h old)
      {
        visitKey: 'cont_1',
        url: 'https://langchain.com/docs/agents',
        normalizedUrl: 'https://langchain.com/docs/agents',
        domain: 'langchain.com',
        title: 'LangChain Agent Executor Guide',
        visitTime: now - 4 * DAY_MS,
        transitionType: 'link',
        categoryId: 'ai-ml',
        topicIds: ['ai-agents'],
        isExcluded: false,
      },
    ];

    await db.visits.bulkAdd(visits);

    const detail = await getMemoryDetailFromDB('https://github.com/agent-sdk');
    expect(detail).not.toBeNull();
    expect(detail!.relatedMemories.length).toBeGreaterThanOrEqual(2);
    expect(detail!.relatedMemories[0].reasons.some((r) => r.includes('Shared topics'))).toBe(true);

    const relatedDirect = await findRelatedMemoriesFromDB(detail!.item, 4);
    expect(relatedDirect.some((r) => r.item.domain === 'arxiv.org')).toBe(true);

    const rediscovery = await getMemoryRediscoveryFromDB(now);
    expect(rediscovery.frequentlyRevisited[0].item.domain).toBe('github.com');
    expect(rediscovery.recentlyRevisited[0].item.domain).toBe('arxiv.org');
    expect(rediscovery.forgottenGems[0].item.domain).toBe('d3js.org');
    expect(rediscovery.continueExploring.some((c) => c.item.domain === 'langchain.com')).toBe(
      true
    );
  });

  it('scales cleanly across 10,000+ and 50,000+ visits and 1,000+ saved memories with bounded pagination', async () => {
    const now = Date.now();
    const visitCountTotal = 50_000;
    const batchSize = 5_000;

    for (let start = 0; start < visitCountTotal; start += batchSize) {
      const batch: Visit[] = [];
      for (let i = 0; i < batchSize; i++) {
        const idx = start + i;
        const pageIdx = idx % 2000; // 2,000 unique pages across 50k visits
        batch.push({
          visitKey: `perf_${idx}`,
          url: `https://site${pageIdx % 40}.example.com/article-${pageIdx}`,
          normalizedUrl: `https://site${pageIdx % 40}.example.com/article-${pageIdx}`,
          domain: `site${pageIdx % 40}.example.com`,
          title:
            pageIdx === 42
              ? 'Quantum IndexedDB Performance Deep Dive'
              : `Engineering Article ${pageIdx}`,
          visitTime: now - idx * 5_000,
          transitionType: 'link',
          categoryId: pageIdx % 2 === 0 ? 'development' : 'ai-ml',
          topicIds: pageIdx % 3 === 0 ? ['typescript'] : ['ai-agents'],
          isExcluded: false,
        });
      }
      await db.visits.bulkAdd(batch);
    }

    // Seed 1,000 saved memories
    const savedBatch = Array.from({ length: 1_000 }, (_, i) => ({
      id: `perf_mem_${i}`,
      titleSnapshot:
        i === 17 ? 'Quantum IndexedDB Performance Deep Dive' : `Engineering Article ${i}`,
      normalizedUrl: `https://site${i % 40}.example.com/article-${i}`,
      url: `https://site${i % 40}.example.com/article-${i}`,
      domain: `site${i % 40}.example.com`,
      categoryId: i % 2 === 0 ? 'development' : 'ai-ml',
      topicIds: i % 3 === 0 ? ['typescript'] : ['ai-agents'],
      collectionIds: ['default'],
      firstVisitedAt: now - (i + 1) * 10_000,
      lastVisitedAt: now - i * 5_000,
      visitCount: 25,
      savedAt: now - i * 1_000,
      updatedAt: now - i * 1_000,
      isPinned: i < 25,
      deletedAt: null,
    }));
    await db.savedMemories.bulkPut(savedBatch);

    const t0 = performance.now();
    const firstPage = await queryMemoriesFromDB({
      search: 'Quantum IndexedDB',
      limit: 20,
      offset: 0,
    });
    const searchElapsedMs = performance.now() - t0;

    expect(firstPage.items.length).toBe(1);
    expect(firstPage.items[0].title).toBe('Quantum IndexedDB Performance Deep Dive');
    expect(firstPage.totalSavedCount).toBe(1_000);
    expect(firstPage.totalPinnedCount).toBe(25);
    expect(searchElapsedMs).toBeLessThan(15_000);

    // Cached repeat query should return sub-50ms
    const tCached = performance.now();
    const cachedPage = await queryMemoriesFromDB({
      search: 'Quantum IndexedDB',
      limit: 20,
      offset: 0,
    });
    expect(cachedPage.items.length).toBe(1);
    expect(performance.now() - tCached).toBeLessThan(50);

    // Bounded pagination over all 2,000 deduplicated pages
    const page1 = await queryMemoriesFromDB({ limit: 24, offset: 0 });
    expect(page1.items.length).toBe(24);
    expect(page1.hasMore).toBe(true);
    expect(page1.totalHistoryPagesCount).toBe(2_000);
  }, 60_000);
});
