import { describe, expect, it } from 'vitest';
import { DEFAULT_DISCOVERY_PREFERENCES, INITIAL_CATEGORIES } from '../../db/schema';
import type { PageTopicRecord, SavedMemory, Topic, Visit } from '../../types/lifetabs';
import { generateDiscoverOutput } from './discovery-generator.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

function makeVisit(params: {
  id: number;
  domain: string;
  url: string;
  title: string;
  categoryId: string;
  topicIds: string[];
  visitTime: number;
  isImported?: boolean;
}): { visit: Visit; pageTopic: PageTopicRecord } {
  const visitKey = `${params.url}::${params.id}`;
  return {
    visit: {
      id: params.id,
      visitKey,
      url: params.url,
      normalizedUrl: params.url,
      domain: params.domain,
      title: params.title,
      visitTime: params.visitTime,
      transitionType: 'link',
      categoryId: params.categoryId,
      topicIds: params.topicIds,
      isExcluded: false,
      isImported: params.isImported ?? false,
    },
    pageTopic: {
      id: params.id,
      visitKey,
      domain: params.domain,
      title: params.title,
      visitTime: params.visitTime,
      primaryCategoryId: params.categoryId,
      confidence: 0.9,
      method: 'domain_and_title',
      reason: 'Matched local rules',
      matchedSignals: params.topicIds,
      isManualOverride: false,
      topicIds: params.topicIds,
      topicNames: params.topicIds,
      primaryTopicId: params.topicIds[0],
      processedAt: params.visitTime,
    },
  };
}

describe('Phase 8 — Discovery Generator & Reports', () => {
  it('detects trending topics, new topics, connected interests, recurring interests, rediscovery, and weekly/monthly reports without speculative claims', () => {
    const now = Date.now();

    const topicsCatalog: Topic[] = [
      { id: 'ai-agents', name: 'AI Agents', categoryId: 'ai-ml', keywords: ['agent'], visitCount: 8, firstSeenAt: now - 10 * DAY_MS, lastSeenAt: now },
      { id: 'langchain', name: 'LangChain', categoryId: 'ai-ml', keywords: ['langchain'], visitCount: 4, firstSeenAt: now - 10 * DAY_MS, lastSeenAt: now },
      { id: 'rust', name: 'Rust', categoryId: 'programming', keywords: ['rust'], visitCount: 3, firstSeenAt: now - 2 * DAY_MS, lastSeenAt: now },
      { id: 'typescript', name: 'TypeScript', categoryId: 'programming', keywords: ['ts'], visitCount: 7, firstSeenAt: now - 25 * DAY_MS, lastSeenAt: now - 2 * DAY_MS },
      { id: 'd3', name: 'D3.js', categoryId: 'programming', keywords: ['d3'], visitCount: 3, firstSeenAt: now - 24 * DAY_MS, lastSeenAt: now - 18 * DAY_MS },
    ];

    const pairs = [
      // Trending AI Agents: 6 visits in last 7d across 3 domains/days vs 1 in prior 7d
      makeVisit({ id: 1, domain: 'arxiv.org', url: 'https://arxiv.org/abs/1', title: 'AI Agents Survey', categoryId: 'ai-ml', topicIds: ['ai-agents', 'langchain'], visitTime: now - 2 * HOUR_MS }),
      makeVisit({ id: 2, domain: 'github.com', url: 'https://github.com/agents/1', title: 'AI Agents Framework', categoryId: 'ai-ml', topicIds: ['ai-agents', 'langchain'], visitTime: now - 1 * DAY_MS }),
      makeVisit({ id: 3, domain: 'huggingface.co', url: 'https://huggingface.co/agents', title: 'Local AI Agents', categoryId: 'ai-ml', topicIds: ['ai-agents'], visitTime: now - 2 * DAY_MS }),
      makeVisit({ id: 4, domain: 'langchain.com', url: 'https://langchain.com/docs', title: 'LangChain Agents', categoryId: 'ai-ml', topicIds: ['ai-agents', 'langchain'], visitTime: now - 3 * DAY_MS }),
      makeVisit({ id: 5, domain: 'arxiv.org', url: 'https://arxiv.org/abs/2', title: 'Tool Use in Agents', categoryId: 'ai-ml', topicIds: ['ai-agents'], visitTime: now - 4 * DAY_MS }),
      makeVisit({ id: 6, domain: 'github.com', url: 'https://github.com/agents/2', title: 'Agent Memory', categoryId: 'ai-ml', topicIds: ['ai-agents'], visitTime: now - 5 * DAY_MS }),
      makeVisit({ id: 7, domain: 'arxiv.org', url: 'https://arxiv.org/abs/0', title: 'Old Agent Note', categoryId: 'ai-ml', topicIds: ['ai-agents'], visitTime: now - 10 * DAY_MS }),

      // Brand new topic Rust (0 prior visits, 3 recent live visits across 2 domains)
      makeVisit({ id: 8, domain: 'doc.rust-lang.org', url: 'https://doc.rust-lang.org/book/', title: 'The Rust Programming Language', categoryId: 'programming', topicIds: ['rust'], visitTime: now - 2 * DAY_MS }),
      makeVisit({ id: 9, domain: 'crates.io', url: 'https://crates.io/crates/tokio', title: 'Rust Tokio Runtime', categoryId: 'programming', topicIds: ['rust'], visitTime: now - 1 * DAY_MS }),
      makeVisit({ id: 10, domain: 'doc.rust-lang.org', url: 'https://doc.rust-lang.org/cargo/', title: 'Cargo Guide', categoryId: 'programming', topicIds: ['rust'], visitTime: now - 4 * HOUR_MS }),

      // Recurring TypeScript across >= 3 active days & >= 5 visits in 30d
      makeVisit({ id: 11, domain: 'typescriptlang.org', url: 'https://typescriptlang.org/docs/1', title: 'TS Generics', categoryId: 'programming', topicIds: ['typescript'], visitTime: now - 12 * DAY_MS }),
      makeVisit({ id: 12, domain: 'github.com', url: 'https://github.com/ts/1', title: 'TS Patterns', categoryId: 'programming', topicIds: ['typescript'], visitTime: now - 15 * DAY_MS }),
      makeVisit({ id: 13, domain: 'typescriptlang.org', url: 'https://typescriptlang.org/docs/2', title: 'TS Narrowing', categoryId: 'programming', topicIds: ['typescript'], visitTime: now - 20 * DAY_MS }),
      makeVisit({ id: 14, domain: 'totaltypescript.com', url: 'https://totaltypescript.com/tips', title: 'TS Tips', categoryId: 'programming', topicIds: ['typescript'], visitTime: now - 22 * DAY_MS }),
      makeVisit({ id: 15, domain: 'typescriptlang.org', url: 'https://typescriptlang.org/docs/3', title: 'TS Config', categoryId: 'programming', topicIds: ['typescript'], visitTime: now - 25 * DAY_MS }),

      // Forgotten gem (>= 3 visits, >= 14 days untouched)
      makeVisit({ id: 16, domain: 'd3js.org', url: 'https://d3js.org/force', title: 'D3 Force Simulation', categoryId: 'programming', topicIds: ['d3'], visitTime: now - 18 * DAY_MS }),
      makeVisit({ id: 17, domain: 'd3js.org', url: 'https://d3js.org/force', title: 'D3 Force Simulation', categoryId: 'programming', topicIds: ['d3'], visitTime: now - 20 * DAY_MS }),
      makeVisit({ id: 18, domain: 'd3js.org', url: 'https://d3js.org/force', title: 'D3 Force Simulation', categoryId: 'programming', topicIds: ['d3'], visitTime: now - 24 * DAY_MS }),

      // Prior week finance baseline to trigger INTEREST_SHIFT toward ai-ml
      makeVisit({ id: 19, domain: 'moneycontrol.com', url: 'https://moneycontrol.com/1', title: 'Mutual Funds', categoryId: 'finance', topicIds: [], visitTime: now - 9 * DAY_MS }),
      makeVisit({ id: 20, domain: 'moneycontrol.com', url: 'https://moneycontrol.com/2', title: 'Index Funds', categoryId: 'finance', topicIds: [], visitTime: now - 10 * DAY_MS }),
      makeVisit({ id: 21, domain: 'moneycontrol.com', url: 'https://moneycontrol.com/3', title: 'Bonds', categoryId: 'finance', topicIds: [], visitTime: now - 11 * DAY_MS }),
      makeVisit({ id: 22, domain: 'moneycontrol.com', url: 'https://moneycontrol.com/4', title: 'ETFs', categoryId: 'finance', topicIds: [], visitTime: now - 12 * DAY_MS }),
      makeVisit({ id: 23, domain: 'moneycontrol.com', url: 'https://moneycontrol.com/5', title: 'Savings', categoryId: 'finance', topicIds: [], visitTime: now - 13 * DAY_MS }),
    ];

    const savedMemories: SavedMemory[] = [
      {
        id: 'mem_d3',
        titleSnapshot: 'D3 Force Simulation',
        normalizedUrl: 'https://d3js.org/force',
        url: 'https://d3js.org/force',
        domain: 'd3js.org',
        categoryId: 'programming',
        topicIds: ['d3'],
        collectionIds: ['default'],
        firstVisitedAt: now - 24 * DAY_MS,
        lastVisitedAt: now - 18 * DAY_MS,
        visitCount: 3,
        savedAt: now - 18 * DAY_MS,
        updatedAt: now - 18 * DAY_MS,
        isPinned: true,
      },
    ];

    const output = generateDiscoverOutput({
      visits: pairs.map((p) => p.visit),
      pageTopics: pairs.map((p) => p.pageTopic),
      topicsCatalog,
      domainsCatalog: [],
      categories: INITIAL_CATEGORIES,
      categoryOverrides: [],
      topicOverrides: [],
      savedMemories,
      milestones: [],
      feedbackRecords: [],
      existingDiscoveries: [],
      preferences: DEFAULT_DISCOVERY_PREFERENCES,
      nowMs: now,
    });

    expect(output.insufficientData).toBe(false);
    const types = new Set(output.active.map((d) => d.type));
    expect(types.has('TRENDING_TOPIC')).toBe(true);
    expect(types.has('NEW_TOPIC')).toBe(true);
    expect(types.has('CONNECTED_INTERESTS')).toBe(true);
    expect(types.has('RECURRING_INTEREST')).toBe(true);
    expect(types.has('REDISCOVER_MEMORY')).toBe(true);
    expect(types.has('INTEREST_SHIFT')).toBe(true);
    expect(types.has('WEEKLY_HIGHLIGHT')).toBe(true);

    for (const d of output.active) {
      expect(d.evidence.metrics.length).toBeGreaterThan(0);
      expect(d.evidence.ruleSummary.length).toBeGreaterThan(5);
      expect(['high', 'medium', 'low']).toContain(d.confidence);
      expect(d.whyShown.length).toBeGreaterThan(10);
    }

    expect(output.weeklyReports.length).toBeGreaterThanOrEqual(1);
    expect(output.monthlyReports.length).toBeGreaterThanOrEqual(1);
    expect(output.weeklyReports[0].topicsExploredCount).toBeGreaterThan(0);
  });

  it('prevents false trending alerts from 1 isolated visit and guards insufficient data', () => {
    const now = Date.now();
    const single = makeVisit({
      id: 1,
      domain: 'example.com',
      url: 'https://example.com/one',
      title: 'Single Rust Post',
      categoryId: 'programming',
      topicIds: ['rust'],
      visitTime: now - 2 * HOUR_MS,
    });

    const sparse = generateDiscoverOutput({
      visits: [single.visit],
      pageTopics: [single.pageTopic],
      topicsCatalog: [{ id: 'rust', name: 'Rust', categoryId: 'programming', keywords: [], visitCount: 1 }],
      domainsCatalog: [],
      categories: INITIAL_CATEGORIES,
      categoryOverrides: [],
      topicOverrides: [],
      savedMemories: [],
      milestones: [],
      feedbackRecords: [],
      existingDiscoveries: [],
      preferences: DEFAULT_DISCOVERY_PREFERENCES,
      nowMs: now,
    });

    expect(sparse.insufficientData).toBe(true);
    expect(sparse.active.filter((d) => d.type === 'TRENDING_TOPIC')).toHaveLength(0);
    expect(sparse.active.filter((d) => d.type === 'NEW_TOPIC')).toHaveLength(0);
  });

  it('distinguishes imported historical topics from newly discovered live topics', () => {
    const now = Date.now();
    const importedOnly = [
      makeVisit({ id: 1, domain: 'go.dev', url: 'https://go.dev/a', title: 'Go Tour', categoryId: 'programming', topicIds: ['golang'], visitTime: now - 2 * DAY_MS, isImported: true }),
      makeVisit({ id: 2, domain: 'pkg.go.dev', url: 'https://pkg.go.dev/b', title: 'Go Packages', categoryId: 'programming', topicIds: ['golang'], visitTime: now - 1 * DAY_MS, isImported: true }),
      makeVisit({ id: 3, domain: 'go.dev', url: 'https://go.dev/c', title: 'Go Blog', categoryId: 'programming', topicIds: ['golang'], visitTime: now - 3 * DAY_MS, isImported: true }),
      makeVisit({ id: 4, domain: 'go.dev', url: 'https://go.dev/d', title: 'Go FAQ', categoryId: 'programming', topicIds: ['golang'], visitTime: now - 4 * DAY_MS, isImported: true }),
      makeVisit({ id: 5, domain: 'react.dev', url: 'https://react.dev/learn', title: 'React Docs', categoryId: 'programming', topicIds: ['react'], visitTime: now - 1 * HOUR_MS, isImported: false }),
      makeVisit({ id: 6, domain: 'github.com', url: 'https://github.com/facebook/react', title: 'React Repo', categoryId: 'programming', topicIds: ['react'], visitTime: now - 2 * HOUR_MS, isImported: false }),
    ];

    const out = generateDiscoverOutput({
      visits: importedOnly.map((x) => x.visit),
      pageTopics: importedOnly.map((x) => x.pageTopic),
      topicsCatalog: [
        { id: 'golang', name: 'Go', categoryId: 'programming', keywords: [], visitCount: 4 },
        { id: 'react', name: 'React', categoryId: 'programming', keywords: [], visitCount: 2 },
      ],
      domainsCatalog: [],
      categories: INITIAL_CATEGORIES,
      categoryOverrides: [],
      topicOverrides: [],
      savedMemories: [],
      milestones: [],
      feedbackRecords: [],
      existingDiscoveries: [],
      preferences: DEFAULT_DISCOVERY_PREFERENCES,
      nowMs: now,
    });

    const newTopicIds = out.active
      .filter((d) => d.type === 'NEW_TOPIC')
      .flatMap((d) => d.relatedTopicIds);
    expect(newTopicIds).toContain('react');
    expect(newTopicIds).not.toContain('golang');
  });
});
