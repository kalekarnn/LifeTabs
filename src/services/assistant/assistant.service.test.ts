import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  db,
  DEFAULT_SETTINGS,
  ensureSeededAssistantSettings,
  ensureSeededCategories,
  ensureSeededCollections,
} from '../../db/schema';
import type { PageTopicRecord, Visit } from '../../types/lifetabs';
import { PreviewBrowserDataProvider } from '../browser/PreviewBrowserDataProvider';
import { saveMemoryInDB } from '../memory/memory.service';
import {
  askAssistantInDB,
  getAssistantWorkspaceFromDB,
  regenerateAssistantResponseInDB,
} from './assistant.service';
import {
  clearAllConversationsInDB,
  deleteConversationInDB,
  dismissAssistantSuggestionInDB,
  renameConversationInDB,
  updateAssistantSettingsInDB,
} from './conversation.service';
import { isSafeHttpUrl } from './source-linking.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

async function resetAssistantDB() {
  await db.transaction(
    'rw',
    [
      db.visits,
      db.domains,
      db.categories,
      db.topics,
      db.pageTopics,
      db.categoryOverrides,
      db.topicOverrides,
      db.savedMemories,
      db.memoryNotes,
      db.memoryTags,
      db.memoryTagRelations,
      db.memoryCollections,
      db.conversations,
      db.conversationMessages,
      db.assistantSettings,
    ],
    async () => {
      await db.visits.clear();
      await db.domains.clear();
      await db.categories.clear();
      await db.topics.clear();
      await db.pageTopics.clear();
      await db.categoryOverrides.clear();
      await db.topicOverrides.clear();
      await db.savedMemories.clear();
      await db.memoryNotes.clear();
      await db.memoryTags.clear();
      await db.memoryTagRelations.clear();
      await db.memoryCollections.clear();
      await db.conversations.clear();
      await db.conversationMessages.clear();
      await db.assistantSettings.clear();
    }
  );
  await ensureSeededCategories();
  await ensureSeededCollections();
  await ensureSeededAssistantSettings();
}

async function seedAssistantDataset(now = Date.now()) {
  await db.topics.bulkPut([
    {
      id: 'ai-agents',
      slug: 'ai-agents',
      name: 'AI Agents',
      categoryId: 'ai-ml',
      keywords: ['ai agents', 'agentic'],
      visitCount: 6,
      firstSeenAt: now - 10 * DAY_MS,
      lastSeenAt: now - 1 * HOUR_MS,
    },
    {
      id: 'langchain',
      slug: 'langchain',
      name: 'LangChain',
      categoryId: 'ai-ml',
      keywords: ['langchain', 'langgraph'],
      visitCount: 4,
      firstSeenAt: now - 25 * DAY_MS,
      lastSeenAt: now - 2 * HOUR_MS,
    },
    {
      id: 'mcp',
      slug: 'mcp',
      name: 'MCP',
      categoryId: 'ai-ml',
      keywords: ['mcp'],
      visitCount: 3,
      firstSeenAt: now - 4 * DAY_MS,
      lastSeenAt: now - 3 * HOUR_MS,
    },
    {
      id: 'java',
      slug: 'java',
      name: 'Java',
      categoryId: 'programming',
      keywords: ['java', 'spring'],
      visitCount: 2,
      firstSeenAt: now - 5 * DAY_MS,
      lastSeenAt: now - 5 * DAY_MS,
    },
  ]);

  const rawVisits: Visit[] = [
    {
      visitKey: 'v1',
      url: 'https://arxiv.org/abs/2402.17764',
      normalizedUrl: 'https://arxiv.org/abs/2402.17764',
      domain: 'arxiv.org',
      title: 'Building AI Agents with Knowledge Graphs',
      visitTime: now - 1 * HOUR_MS,
      transitionType: 'link',
      categoryId: 'ai-ml',
      topicIds: ['ai-agents'],
      isExcluded: false,
    },
    {
      visitKey: 'v2',
      url: 'https://arxiv.org/abs/2402.17764',
      normalizedUrl: 'https://arxiv.org/abs/2402.17764',
      domain: 'arxiv.org',
      title: 'Building AI Agents with Knowledge Graphs',
      visitTime: now - 2 * DAY_MS,
      transitionType: 'link',
      categoryId: 'ai-ml',
      topicIds: ['ai-agents'],
      isExcluded: false,
    },
    {
      visitKey: 'v3',
      url: 'https://arxiv.org/abs/2402.17764',
      normalizedUrl: 'https://arxiv.org/abs/2402.17764',
      domain: 'arxiv.org',
      title: 'Building AI Agents with Knowledge Graphs',
      visitTime: now - 4 * DAY_MS,
      transitionType: 'link',
      categoryId: 'ai-ml',
      topicIds: ['ai-agents'],
      isExcluded: false,
    },
    {
      visitKey: 'v4',
      url: 'https://github.com/langchain-ai/langgraph',
      normalizedUrl: 'https://github.com/langchain-ai/langgraph',
      domain: 'github.com',
      title: 'LangChain Stateful AI Agents Workflows',
      visitTime: now - 2 * HOUR_MS,
      transitionType: 'link',
      categoryId: 'ai-ml',
      topicIds: ['ai-agents', 'langchain'],
      isExcluded: false,
    },
    {
      visitKey: 'v5',
      url: 'https://github.com/modelcontextprotocol/servers',
      normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
      domain: 'github.com',
      title: 'MCP Server Reference in TypeScript',
      visitTime: now - 3 * HOUR_MS,
      transitionType: 'link',
      categoryId: 'ai-ml',
      topicIds: ['mcp'],
      isExcluded: false,
    },
    {
      visitKey: 'v6',
      url: 'https://langchain.com/old-guide',
      normalizedUrl: 'https://langchain.com/old-guide',
      domain: 'langchain.com',
      title: 'Earlier LangChain Prompt Guide',
      visitTime: now - 21 * DAY_MS,
      transitionType: 'link',
      categoryId: 'ai-ml',
      topicIds: ['langchain'],
      isExcluded: false,
    },
    {
      visitKey: 'v7',
      url: 'https://spring.io/guides/gs/spring-boot/',
      normalizedUrl: 'https://spring.io/guides/gs/spring-boot/',
      domain: 'spring.io',
      title: 'Java Spring Boot Microservices',
      visitTime: now - 5 * DAY_MS,
      transitionType: 'link',
      categoryId: 'programming',
      topicIds: ['java'],
      isExcluded: false,
    },
    {
      visitKey: 'v_excluded_bank',
      url: 'https://accounts.google.com/signin',
      normalizedUrl: 'https://accounts.google.com/signin',
      domain: 'accounts.google.com',
      title: 'Private Account Login AI Agents Trap',
      visitTime: now - 30 * 60 * 1000,
      transitionType: 'link',
      categoryId: 'other',
      topicIds: ['ai-agents'],
      isExcluded: true,
    },
  ];

  const pageTopics: PageTopicRecord[] = rawVisits.map((v) => ({
    visitKey: v.visitKey,
    domain: v.domain,
    title: v.title,
    visitTime: v.visitTime,
    primaryCategoryId: v.categoryId,
    confidence: 0.92,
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

  await saveMemoryInDB({
    normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
    url: 'https://github.com/modelcontextprotocol/servers',
    title: 'MCP Server Reference in TypeScript',
    domain: 'github.com',
    categoryId: 'ai-ml',
    topicIds: ['mcp'],
    firstVisitedAt: now - 3 * HOUR_MS,
    lastVisitedAt: now - 3 * HOUR_MS,
    visitCount: 1,
    noteContent: 'Clean MCP protocol handlers',
  });
}

describe('Phase 9 — Dexie v9 LifeTabs AI Integration, Multi-Turn, Privacy & Scaling', () => {
  beforeEach(async () => {
    await resetAssistantDB();
  });

  it('retrieves deduplicated grounded sources, enforces domain exclusions, and handles multi-turn follow-ups', async () => {
    const now = Date.now();
    await seedAssistantDataset(now);

    // Turn 1: Topic search
    const turn1 = await askAssistantInDB({
      question: 'What did I research about AI agents?',
      extensionSettings: DEFAULT_SETTINGS,
      nowMs: now,
    });

    expect(turn1.assistantMessage.metadata?.providerUsed).toBe('local');
    expect(turn1.assistantMessage.metadata?.modeUsed).toBe('local');
    const sources1 = turn1.assistantMessage.sources ?? [];
    expect(sources1.length).toBeGreaterThanOrEqual(2);
    // Excluded domain must NEVER leak into answers or source cards
    expect(sources1.some((s) => s.domain === 'accounts.google.com')).toBe(false);
    // Repeated URL (3 visits to arxiv.org/abs/2402.17764) must be deduplicated into 1 card with visitCount 3
    const arxivCards = sources1.filter((s) => s.normalizedUrl === 'https://arxiv.org/abs/2402.17764');
    expect(arxivCards).toHaveLength(1);
    expect(arxivCards[0].visitCount).toBe(3);

    // Turn 2: Multi-turn follow-up ("Which ones did I revisit most?")
    const turn2 = await askAssistantInDB({
      question: 'Which ones did I revisit most?',
      conversationId: turn1.conversationId,
      extensionSettings: DEFAULT_SETTINGS,
      nowMs: now + 1000,
    });
    expect(turn2.assistantMessage.metadata?.intent).toBe('TOPIC_SEARCH');
    expect(turn2.assistantMessage.sources?.[0].normalizedUrl).toBe(
      'https://arxiv.org/abs/2402.17764'
    );

    // Turn 3: Narrow follow-up ("Show me only LangChain.")
    const turn3 = await askAssistantInDB({
      question: 'Show me only LangChain.',
      conversationId: turn1.conversationId,
      extensionSettings: DEFAULT_SETTINGS,
      nowMs: now + 2000,
    });
    const sources3 = turn3.assistantMessage.sources ?? [];
    expect(sources3.some((s) => s.normalizedUrl === 'https://github.com/langchain-ai/langgraph')).toBe(true);
    expect(sources3.some((s) => s.normalizedUrl === 'https://arxiv.org/abs/2402.17764')).toBe(false);
  });

  it('supports saved memory queries, rediscovery queries, helpful no-result answers, and safe URL checks', async () => {
    const now = Date.now();
    await seedAssistantDataset(now);

    const memTurn = await askAssistantInDB({
      question: 'Show my saved memories about MCP',
      extensionSettings: DEFAULT_SETTINGS,
      nowMs: now,
    });
    expect(memTurn.assistantMessage.metadata?.intent).toBe('MEMORY_SEARCH');
    expect(memTurn.assistantMessage.sources?.[0].domain).toBe('github.com');
    // Personal note snippet is hidden by default when includeNotes is false
    expect(memTurn.assistantMessage.sources?.[0].noteSnippet).toBeUndefined();

    const rediscoveryTurn = await askAssistantInDB({
      question: 'Which LangChain page did I look at several weeks ago and forgot to save?',
      extensionSettings: DEFAULT_SETTINGS,
      nowMs: now,
    });
    expect(rediscoveryTurn.assistantMessage.metadata?.intent).toBe('PAGE_REDISCOVERY');
    expect(
      rediscoveryTurn.assistantMessage.sources?.some(
        (s) => s.normalizedUrl === 'https://langchain.com/old-guide'
      )
    ).toBe(true);

    const noMatch = await askAssistantInDB({
      question: 'What did I read about quantum underwater basketweaving yesterday?',
      extensionSettings: DEFAULT_SETTINGS,
      nowMs: now,
    });
    expect(noMatch.assistantMessage.metadata?.noResults).toBe(true);
    expect(noMatch.assistantMessage.sources ?? []).toHaveLength(0);

    expect(isSafeHttpUrl('https://github.com')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>')).toBe(false);
  });

  it('persists conversations, rename, regenerate, delete, and clear without touching visits or saved memories', async () => {
    const now = Date.now();
    await seedAssistantDataset(now);

    const turn = await askAssistantInDB({
      question: 'Summarize my browsing on github.com',
      extensionSettings: DEFAULT_SETTINGS,
      nowMs: now,
    });
    const convoId = turn.conversationId;

    const renamed = await renameConversationInDB(convoId, 'GitHub Research Thread');
    expect(renamed?.title).toBe('GitHub Research Thread');

    const regen = await regenerateAssistantResponseInDB({
      conversationId: convoId,
      extensionSettings: DEFAULT_SETTINGS,
      nowMs: now + 500,
    });
    expect(regen?.id).toBe(turn.assistantMessage.id);

    // Dismiss a suggestion & verify persistence
    const ws1 = await getAssistantWorkspaceFromDB({
      activeConversationId: convoId,
      settings: DEFAULT_SETTINGS,
      nowMs: now,
    });
    expect(ws1.suggestions.length).toBeGreaterThan(0);
    const dismissedId = ws1.suggestions[0].id;
    await dismissAssistantSuggestionInDB(dismissedId);

    const ws2 = await getAssistantWorkspaceFromDB({
      activeConversationId: convoId,
      settings: DEFAULT_SETTINGS,
      nowMs: now,
    });
    expect(ws2.suggestions.some((s) => s.id === dismissedId)).toBe(false);

    // Enforces cloudAiEnabled=false => local mode
    const updatedSettings = await updateAssistantSettingsInDB({
      cloudAiEnabled: false,
      mode: 'optional_ai',
      provider: 'gemini',
    });
    expect(updatedSettings.mode).toBe('local');
    expect(updatedSettings.provider).toBe('local');

    // Delete single conversation preserves visits & saved memories
    await deleteConversationInDB(convoId);
    expect(await db.conversations.count()).toBe(0);
    expect(await db.conversationMessages.count()).toBe(0);
    expect(await db.visits.count()).toBe(8);
    expect(await db.savedMemories.count()).toBe(1);

    // Create & clear all conversations preserves visits & saved memories
    await askAssistantInDB({
      question: 'What are my top interests?',
      extensionSettings: DEFAULT_SETTINGS,
      nowMs: now,
    });
    await clearAllConversationsInDB();
    expect(await db.conversations.count()).toBe(0);
    expect(await db.visits.count()).toBe(8);
    expect(await db.savedMemories.count()).toBe(1);
  });

  it('maintains full Phase 9 LifeTabs AI parity in PreviewBrowserDataProvider', async () => {
    const preview = new PreviewBrowserDataProvider();
    const ws = await preview.getAssistantWorkspace();
    expect(ws.hasAnyHistory).toBe(true);
    expect(ws.settings.cloudAiEnabled).toBe(false);
    expect(ws.suggestions.length).toBeGreaterThan(0);

    const turn = await preview.askAssistant('What did I research about AI agents?');
    expect(turn.assistantMessage.sources?.length).toBeGreaterThan(0);
    expect(turn.assistantMessage.metadata?.providerUsed).toBe('local');

    const followUp = await preview.askAssistant(
      'Which ones did I revisit most?',
      turn.conversationId
    );
    expect(followUp.assistantMessage.sources?.length).toBeGreaterThan(0);

    await preview.clearAssistantConversations();
    const afterClear = await preview.getAssistantWorkspace();
    expect(afterClear.conversations).toHaveLength(0);
    // Sample history & saved memories remain intact
    const memories = await preview.queryMemories({ quickFilter: 'saved' });
    expect(memories.totalSavedCount).toBeGreaterThan(0);
  });

  it('handles 50,000+ stored visits and 1,000+ saved memories cleanly within performance budget', async () => {
    const now = Date.now();
    const totalVisits = 50000;
    const totalMemories = 1000;

    await db.topics.put({
      id: 'ai-agents',
      slug: 'ai-agents',
      name: 'AI Agents',
      categoryId: 'ai-ml',
      keywords: ['ai agents'],
      visitCount: 25000,
      firstSeenAt: now - 60 * DAY_MS,
      lastSeenAt: now,
    });

    const visits: Visit[] = new Array(totalVisits);
    for (let i = 0; i < totalVisits; i += 1) {
      const isAgent = i % 2 === 0;
      const domain = isAgent ? 'arxiv.org' : 'github.com';
      const url = `https://${domain}/item-${i % 400}`;
      visits[i] = {
        visitKey: `perf_${i}`,
        url,
        normalizedUrl: url,
        domain,
        title: isAgent ? `AI Agents Research Note ${i % 400}` : `TypeScript Guide ${i % 400}`,
        visitTime: now - (i % 60) * DAY_MS - (i % 24) * HOUR_MS,
        transitionType: 'link',
        categoryId: isAgent ? 'ai-ml' : 'programming',
        topicIds: isAgent ? ['ai-agents'] : ['typescript'],
        isExcluded: false,
      };
    }

    const memories = new Array(totalMemories);
    for (let j = 0; j < totalMemories; j += 1) {
      const url = `https://arxiv.org/item-${j}`;
      memories[j] = {
        id: `mem_perf_${j}`,
        titleSnapshot: `AI Agents Memory ${j}`,
        normalizedUrl: url,
        url,
        domain: 'arxiv.org',
        categoryId: 'ai-ml',
        topicIds: ['ai-agents'],
        collectionIds: ['default'],
        firstVisitedAt: now - 20 * DAY_MS,
        lastVisitedAt: now - (j % 10) * DAY_MS,
        visitCount: (j % 5) + 1,
        savedAt: now - 10 * DAY_MS,
        updatedAt: now - 1 * DAY_MS,
        isPinned: j < 10,
        deletedAt: null,
      };
    }

    await db.visits.bulkAdd(visits);
    await db.savedMemories.bulkAdd(memories);

    const start = performance.now();
    const res = await askAssistantInDB({
      question: 'What did I research about AI agents in the last 30 days?',
      extensionSettings: DEFAULT_SETTINGS,
      nowMs: now,
    });
    const elapsedMs = performance.now() - start;

    expect(res.assistantMessage.sources?.length).toBeGreaterThan(0);
    expect(res.assistantMessage.sources!.length).toBeLessThanOrEqual(8);
    expect(elapsedMs).toBeLessThan(6000);
  }, 20000);
});
