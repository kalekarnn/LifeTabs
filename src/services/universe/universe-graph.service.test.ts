import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db, ensureSeededCategories } from '../../db/schema';
import { DEFAULT_UNIVERSE_FILTER } from './universe-filter.service';
import {
  buildUniverseGraphFromRecords,
  getUniverseGraphFromDB,
  getUniverseNodeDetailFromDB,
} from './universe-graph.service';
import { createUniverseSimulation, stepSimulationStatic } from './universe-layout.service';
import type { UniverseBuildSourceRecords } from './universe.types';

async function clearUniverseTestDB(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.visits,
      db.domains,
      db.topics,
      db.categoryOverrides,
      db.topicOverrides,
      db.savedMemories,
      db.memoryNotes,
      db.memoryTags,
      db.memoryTagRelations,
    ],
    async () => {
      await db.visits.clear();
      await db.domains.clear();
      await db.topics.clear();
      await db.categoryOverrides.clear();
      await db.topicOverrides.clear();
      await db.savedMemories.clear();
      await db.memoryNotes.clear();
      await db.memoryTags.clear();
      await db.memoryTagRelations.clear();
    }
  );
}

async function seedRichUniverseDB(now = Date.now()) {
  await ensureSeededCategories();
  const day = 24 * 60 * 60 * 1000;

  await db.topics.bulkPut([
    {
      id: 'artificial-intelligence',
      slug: 'artificial-intelligence',
      name: 'Artificial Intelligence',
      categoryId: 'ai-ml',
      keywords: ['ai', 'llm'],
      visitCount: 4,
      important: true,
      firstSeenAt: now - 10 * day,
      lastSeenAt: now - day,
    },
    {
      id: 'ai-agents',
      slug: 'ai-agents',
      name: 'AI Agents',
      categoryId: 'ai-ml',
      parentTopicId: 'artificial-intelligence',
      keywords: ['agent', 'mcp'],
      visitCount: 3,
      firstSeenAt: now - 5 * day,
      lastSeenAt: now - day,
    },
    {
      id: 'typescript',
      slug: 'typescript',
      name: 'TypeScript',
      categoryId: 'programming',
      keywords: ['typescript'],
      visitCount: 5,
      firstSeenAt: now - 12 * day,
      lastSeenAt: now - day,
    },
  ]);

  await db.domains.bulkPut([
    {
      id: 'github.com',
      domain: 'github.com',
      displayName: 'GitHub',
      categoryId: 'programming',
      firstVisitedAt: now - 12 * day,
      lastVisitedAt: now - day,
      visitCount: 5,
    },
    {
      id: 'arxiv.org',
      domain: 'arxiv.org',
      displayName: 'arXiv',
      categoryId: 'ai-ml',
      firstVisitedAt: now - 5 * day,
      lastVisitedAt: now - day,
      visitCount: 3,
    },
    {
      id: 'secret.bank.com',
      domain: 'secret.bank.com',
      displayName: 'Secret Bank',
      categoryId: 'finance',
      firstVisitedAt: now - 2 * day,
      lastVisitedAt: now - day,
      visitCount: 2,
    },
  ]);

  await db.visits.bulkAdd([
    {
      visitKey: 'v1',
      url: 'https://github.com/modelcontextprotocol/servers',
      normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
      domain: 'github.com',
      title: 'MCP Servers in TypeScript',
      visitTime: now - 1 * day,
      transitionType: 'link',
      categoryId: 'programming',
      topicIds: ['typescript', 'ai-agents'],
      isExcluded: false,
    },
    {
      visitKey: 'v2',
      url: 'https://github.com/modelcontextprotocol/servers',
      normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
      domain: 'github.com',
      title: 'MCP Servers in TypeScript',
      visitTime: now - 2 * day,
      transitionType: 'link',
      categoryId: 'programming',
      topicIds: ['typescript', 'ai-agents'],
      isExcluded: false,
    },
    {
      visitKey: 'v3',
      url: 'https://github.com/modelcontextprotocol/servers',
      normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
      domain: 'github.com',
      title: 'MCP Servers in TypeScript',
      visitTime: now - 3 * day,
      transitionType: 'link',
      categoryId: 'programming',
      topicIds: ['typescript', 'ai-agents'],
      isExcluded: false,
    },
    {
      visitKey: 'v4',
      url: 'https://arxiv.org/abs/2402.17764',
      normalizedUrl: 'https://arxiv.org/abs/2402.17764',
      domain: 'arxiv.org',
      title: 'Knowledge Graph AI Agents',
      visitTime: now - 4 * day,
      transitionType: 'typed',
      categoryId: 'ai-ml',
      topicIds: ['artificial-intelligence', 'ai-agents'],
      isExcluded: false,
    },
    {
      visitKey: 'v_old',
      url: 'https://github.com/legacy/repo',
      normalizedUrl: 'https://github.com/legacy/repo',
      domain: 'github.com',
      title: 'Legacy Repo Visit',
      visitTime: now - 60 * day,
      transitionType: 'link',
      categoryId: 'programming',
      topicIds: ['typescript'],
      isExcluded: false,
    },
    {
      visitKey: 'v_excluded_flag',
      url: 'https://github.com/hidden/flag',
      normalizedUrl: 'https://github.com/hidden/flag',
      domain: 'github.com',
      title: 'Hidden Visit',
      visitTime: now - day,
      transitionType: 'link',
      categoryId: 'programming',
      topicIds: ['typescript'],
      isExcluded: true,
    },
    {
      visitKey: 'v_excluded_domain',
      url: 'https://secret.bank.com/account',
      normalizedUrl: 'https://secret.bank.com/account',
      domain: 'secret.bank.com',
      title: 'Bank Account',
      visitTime: now - day,
      transitionType: 'typed',
      categoryId: 'finance',
      topicIds: [],
      isExcluded: false,
    },
  ]);

  await db.savedMemories.bulkPut([
    {
      id: 'mem_mcp',
      titleSnapshot: 'MCP Servers in TypeScript',
      normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
      url: 'https://github.com/modelcontextprotocol/servers',
      domain: 'github.com',
      categoryId: 'programming',
      topicIds: ['typescript', 'ai-agents'],
      collectionIds: ['default'],
      firstVisitedAt: now - 3 * day,
      lastVisitedAt: now - day,
      visitCount: 3,
      savedAt: now - 2 * day,
      updatedAt: now - day,
      isPinned: true,
      deletedAt: null,
    },
    {
      id: 'mem_deleted',
      titleSnapshot: 'Deleted Memory',
      normalizedUrl: 'https://arxiv.org/abs/deleted',
      url: 'https://arxiv.org/abs/deleted',
      domain: 'arxiv.org',
      categoryId: 'ai-ml',
      topicIds: ['artificial-intelligence'],
      collectionIds: ['default'],
      firstVisitedAt: now - 3 * day,
      lastVisitedAt: now - day,
      visitCount: 1,
      savedAt: now - 2 * day,
      updatedAt: now - day,
      isPinned: false,
      deletedAt: now - 1000,
    },
  ]);

  await db.memoryNotes.put({
    id: 'note_mem_mcp',
    memoryId: 'mem_mcp',
    content: 'Reference implementation for MCP resources and tools',
    createdAt: now - 2 * day,
    updatedAt: now - day,
  });

  await db.memoryTags.put({
    id: 'tag_reference',
    name: 'Reference',
    normalizedName: 'reference',
    createdAt: now - 2 * day,
  });

  await db.memoryTagRelations.put({
    id: 'mem_mcp::tag_reference',
    memoryId: 'mem_mcp',
    tagId: 'tag_reference',
    createdAt: now - 2 * day,
  });
}

describe('universe-graph.service', () => {
  beforeEach(async () => {
    await clearUniverseTestDB();
  });

  afterEach(async () => {
    await clearUniverseTestDB();
  });

  it('builds deduplicated nodes & edges across all 6 node types and excludes deleted/excluded data', async () => {
    await seedRichUniverseDB();

    const graph = await getUniverseGraphFromDB(DEFAULT_UNIVERSE_FILTER, ['secret.bank.com']);

    const nodeIds = graph.nodes.map((n) => n.id);
    const edgeIds = graph.edges.map((e) => e.id);
    expect(new Set(nodeIds).size).toBe(nodeIds.length);
    expect(new Set(edgeIds).size).toBe(edgeIds.length);

    // All 6 node types present
    const types = new Set(graph.nodes.map((n) => n.type));
    expect(types.has('category')).toBe(true);
    expect(types.has('topic')).toBe(true);
    expect(types.has('subtopic')).toBe(true);
    expect(types.has('domain')).toBe(true);
    expect(types.has('page')).toBe(true);
    expect(types.has('memory')).toBe(true);

    // Excluded domain, excluded visit, and soft-deleted memory must never appear
    expect(nodeIds.some((id) => id.includes('secret.bank.com'))).toBe(false);
    expect(nodeIds.some((id) => id.includes('hidden/flag'))).toBe(false);
    expect(nodeIds.some((id) => id.includes('deleted'))).toBe(false);

    // Hierarchy edge topic -> subtopic + co-occurrence + saved memory edge
    const edgeTypes = new Set(graph.edges.map((e) => e.type));
    expect(edgeTypes.has('topic_relates_to_topic')).toBe(true);
    expect(edgeTypes.has('category_contains_topic')).toBe(true);
    expect(edgeTypes.has('domain_belongs_to_category')).toBe(true);
    expect(edgeTypes.has('page_belongs_to_domain')).toBe(true);
    expect(edgeTypes.has('topic_belongs_to_page')).toBe(true);
    expect(edgeTypes.has('page_saved_as_memory')).toBe(true);

    for (const edge of graph.edges) {
      expect(edge.evidence.length).toBeGreaterThan(3);
      expect(edge.weight).toBeGreaterThan(0);
      expect(edge.weight).toBeLessThanOrEqual(1);
    }

    expect(graph.metrics.savedMemoriesCount).toBe(1);
    expect(graph.metrics.connectedDomains).toBe(2);
  });

  it('respects date range, category, node type, activity, and threshold filters', async () => {
    await seedRichUniverseDB();

    // All-time includes legacy repo visit
    const allTime = await getUniverseGraphFromDB(
      { ...DEFAULT_UNIVERSE_FILTER, dateRange: { preset: 'all' } },
      ['secret.bank.com']
    );
    expect(allTime.nodes.some((n) => n.normalizedUrl === 'https://github.com/legacy/repo')).toBe(
      true
    );

    // 30d hides 60-day-old legacy repo
    const thirtyDays = await getUniverseGraphFromDB(DEFAULT_UNIVERSE_FILTER, ['secret.bank.com']);
    expect(thirtyDays.nodes.some((n) => n.normalizedUrl === 'https://github.com/legacy/repo')).toBe(
      false
    );

    // Filter by category ai-ml
    const aiOnly = await getUniverseGraphFromDB(
      { ...DEFAULT_UNIVERSE_FILTER, categoryIds: ['ai-ml'] },
      ['secret.bank.com']
    );
    expect(aiOnly.nodes.every((n) => n.categoryId === 'ai-ml')).toBe(true);

    // Activity filter: saved_and_pinned preserves saved memory + neighbors
    const savedOnly = await getUniverseGraphFromDB(
      { ...DEFAULT_UNIVERSE_FILTER, activityFilter: 'saved_and_pinned' },
      ['secret.bank.com']
    );
    expect(savedOnly.nodes.some((n) => n.type === 'memory' && n.isPinned)).toBe(true);

    // Threshold: minVisits = 3 excludes 1-visit arxiv page
    const minVisitsGraph = await getUniverseGraphFromDB(
      {
        ...DEFAULT_UNIVERSE_FILTER,
        thresholds: { ...DEFAULT_UNIVERSE_FILTER.thresholds, minVisits: 3 },
      },
      ['secret.bank.com']
    );
    expect(
      minVisitsGraph.nodes.some((n) => n.normalizedUrl === 'https://arxiv.org/abs/2402.17764')
    ).toBe(false);
    expect(
      minVisitsGraph.nodes.some(
        (n) => n.normalizedUrl === 'https://github.com/modelcontextprotocol/servers'
      )
    ).toBe(true);
  });

  it('returns empty graph safely when database has no visits or filters exclude all nodes', async () => {
    const emptyGraph = await getUniverseGraphFromDB(DEFAULT_UNIVERSE_FILTER, []);
    expect(emptyGraph.nodes).toHaveLength(0);
    expect(emptyGraph.edges).toHaveLength(0);
    expect(emptyGraph.metrics.mostConnectedTopic).toBeNull();

    await seedRichUniverseDB();
    const filteredOut = await getUniverseGraphFromDB(
      { ...DEFAULT_UNIVERSE_FILTER, categoryIds: ['travel'] },
      []
    );
    expect(filteredOut.nodes).toHaveLength(0);
    expect(filteredOut.edges).toHaveLength(0);
  });

  it('builds contextual UniverseNodeDetail with connections, trend, notes, and tags', async () => {
    await seedRichUniverseDB();

    const memDetail = await getUniverseNodeDetailFromDB(
      'memory:https://github.com/modelcontextprotocol/servers',
      DEFAULT_UNIVERSE_FILTER,
      ['secret.bank.com']
    );

    expect(memDetail).not.toBeNull();
    expect(memDetail?.node.isPinned).toBe(true);
    expect(memDetail?.noteContent).toContain('MCP resources and tools');
    expect(memDetail?.tags).toContain('Reference');
    expect(memDetail?.activityTrend.length).toBeGreaterThan(0);
    expect(memDetail?.connections.length).toBeGreaterThan(0);

    const catDetail = await getUniverseNodeDetailFromDB(
      'cat:programming',
      DEFAULT_UNIVERSE_FILTER,
      ['secret.bank.com']
    );
    expect(catDetail).not.toBeNull();
    expect(catDetail?.topDomains.some((d) => d.domain === 'github.com')).toBe(true);
    expect(catDetail?.savedMemories.length).toBe(1);
  });

  it('scales cleanly across 100, 300, 500, and 1000 node graphs + D3 simulation cleanup', () => {
    const now = Date.now();
    const sizes = [100, 300, 500, 1000];

    for (const targetNodes of sizes) {
      const visits = Array.from({ length: targetNodes }, (_, idx) => ({
        id: idx + 1,
        visitKey: `scale_${idx}`,
        url: `https://site-${idx % 40}.example.com/article-${idx}`,
        normalizedUrl: `https://site-${idx % 40}.example.com/article-${idx}`,
        domain: `site-${idx % 40}.example.com`,
        title: `Knowledge Graph Article ${idx}`,
        visitTime: now - (idx % 20) * 3600_000,
        transitionType: 'link',
        categoryId: idx % 2 === 0 ? 'programming' : 'ai-ml',
        topicIds: [`topic_${idx % 25}`],
        isExcluded: false,
      }));

      const records: UniverseBuildSourceRecords = {
        visits,
        domains: [],
        categories: [],
        topics: Array.from({ length: 25 }, (_, i) => ({
          id: `topic_${i}`,
          slug: `topic_${i}`,
          name: `Topic ${i}`,
          categoryId: i % 2 === 0 ? 'programming' : 'ai-ml',
          keywords: [],
          visitCount: 10,
        })),
        categoryOverrides: [],
        topicOverrides: [],
        savedMemories: [],
        memoryNotes: [],
        memoryTags: [],
        memoryTagRelations: [],
        excludedDomains: [],
      };

      const startBuild = performance.now();
      const graph = buildUniverseGraphFromRecords(records, {
        ...DEFAULT_UNIVERSE_FILTER,
        thresholds: { ...DEFAULT_UNIVERSE_FILTER.thresholds, maxNodes: targetNodes },
      });
      const buildMs = performance.now() - startBuild;

      expect(graph.nodes.length).toBeLessThanOrEqual(targetNodes);
      expect(graph.nodes.length).toBeGreaterThan(Math.min(50, targetNodes * 0.5));
      expect(buildMs).toBeLessThan(1500);

      const startLayout = performance.now();
      const handle = createUniverseSimulation({
        nodes: graph.nodes,
        edges: graph.edges,
        clusters: graph.clusters,
        width: 1000,
        height: 640,
        reducedMotion: true,
      });
      stepSimulationStatic(handle, 40);
      handle.stop();
      const layoutMs = performance.now() - startLayout;

      expect(layoutMs).toBeLessThan(2000);
      for (const simNode of handle.simNodes) {
        expect(Number.isFinite(simNode.x)).toBe(true);
        expect(Number.isFinite(simNode.y)).toBe(true);
      }
    }
  });
});
