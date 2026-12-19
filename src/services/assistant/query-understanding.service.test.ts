import { describe, expect, it } from 'vitest';
import { INITIAL_CATEGORIES } from '../../db/schema';
import {
  AssistantQueryPlanSchema,
  type AssistantFollowUpContext,
  type Topic,
} from '../../types/lifetabs';
import { understandAssistantQuery } from './query-understanding.service';

const SAMPLE_TOPICS: Topic[] = [
  {
    id: 'ai-agents',
    slug: 'ai-agents',
    name: 'AI Agents',
    categoryId: 'ai-ml',
    keywords: ['ai agents', 'agentic'],
    visitCount: 8,
    firstSeenAt: 1000,
    lastSeenAt: 2000,
  },
  {
    id: 'langchain',
    slug: 'langchain',
    name: 'LangChain',
    categoryId: 'ai-ml',
    keywords: ['langchain', 'langgraph'],
    visitCount: 5,
    firstSeenAt: 1000,
    lastSeenAt: 2000,
  },
  {
    id: 'mcp',
    slug: 'mcp',
    name: 'MCP',
    categoryId: 'ai-ml',
    keywords: ['mcp', 'model context protocol'],
    visitCount: 4,
    firstSeenAt: 1000,
    lastSeenAt: 2000,
  },
  {
    id: 'java',
    slug: 'java',
    name: 'Java',
    categoryId: 'programming',
    keywords: ['java', 'spring boot'],
    visitCount: 3,
    firstSeenAt: 1000,
    lastSeenAt: 2000,
  },
  {
    id: 'microservices',
    slug: 'microservices',
    name: 'Microservices',
    categoryId: 'programming',
    keywords: ['microservices'],
    visitCount: 3,
    firstSeenAt: 1000,
    lastSeenAt: 2000,
  },
];

describe('Phase 9 — Query Understanding, Intents & Date Interpretation', () => {
  const fixedNow = new Date(2026, 5, 18, 14, 30, 0, 0).getTime();

  it('classifies all 11 query intents cleanly and validates with AssistantQueryPlanSchema', () => {
    const cases: Array<{ q: string; expected: string }> = [
      { q: 'Which pages did I visit on github.com?', expected: 'DOMAIN_SEARCH' },
      { q: 'Show my saved memories about MCP', expected: 'MEMORY_SEARCH' },
      { q: 'What did I research about AI agents?', expected: 'TOPIC_SEARCH' },
      { q: 'Which categories did I browse most this month?', expected: 'CATEGORY_ANALYSIS' },
      { q: 'What are my top interests this month?', expected: 'INTEREST_ANALYSIS' },
      { q: 'Summarize what I explored yesterday', expected: 'TIME_RANGE_SUMMARY' },
      {
        q: 'Which LangChain page did I look at several weeks ago and forgot to save?',
        expected: 'PAGE_REDISCOVERY',
      },
      { q: 'What related pages are similar to my saved MCP memory?', expected: 'RELATED_CONTENT' },
      { q: 'How have my interests changed over the last 30 days?', expected: 'TREND_ANALYSIS' },
      {
        q: 'Did I look at any Java or microservices articles earlier?',
        expected: 'TOPIC_SEARCH',
      },
      { q: 'Search my browsing history for stateful workflows', expected: 'HISTORY_SEARCH' },
      { q: 'Give me an overview of my browsing', expected: 'GENERAL_BROWSING_QUESTION' },
    ];

    for (const c of cases) {
      const plan = understandAssistantQuery({
        question: c.q,
        topicsCatalog: SAMPLE_TOPICS,
        categories: INITIAL_CATEGORIES,
        knownDomains: ['github.com', 'arxiv.org', 'spring.io'],
        nowMs: fixedNow,
      });
      expect(plan.intent).toBe(c.expected);
      expect(() => AssistantQueryPlanSchema.parse(plan)).not.toThrow();
    }
  });

  it('extracts topics, domains, and category scopes accurately', () => {
    const plan = understandAssistantQuery({
      question: 'What Java and Microservices docs did I read on spring.io?',
      topicsCatalog: SAMPLE_TOPICS,
      categories: INITIAL_CATEGORIES,
      knownDomains: ['spring.io', 'github.com'],
      nowMs: fixedNow,
    });

    expect(plan.topicIds).toContain('java');
    expect(plan.topicIds).toContain('microservices');
    expect(plan.domains).toContain('spring.io');
    expect(plan.intent).toBe('TOPIC_SEARCH');
  });

  it('interprets relative local-timezone date expressions reliably', () => {
    const todayPlan = understandAssistantQuery({
      question: 'What did I explore today?',
      topicsCatalog: SAMPLE_TOPICS,
      categories: INITIAL_CATEGORIES,
      nowMs: fixedNow,
    });
    expect(todayPlan.dateRange?.label).toBe('Today');
    expect(new Date(todayPlan.dateRange!.start).getDate()).toBe(18);

    const yesterdayPlan = understandAssistantQuery({
      question: 'What did I browse yesterday?',
      topicsCatalog: SAMPLE_TOPICS,
      categories: INITIAL_CATEGORIES,
      nowMs: fixedNow,
    });
    expect(yesterdayPlan.dateRange?.label).toBe('Yesterday');
    expect(new Date(yesterdayPlan.dateRange!.start).getDate()).toBe(17);

    const lastWeekPlan = understandAssistantQuery({
      question: 'Show my AI agents reading last week',
      topicsCatalog: SAMPLE_TOPICS,
      categories: INITIAL_CATEGORIES,
      nowMs: fixedNow,
    });
    expect(lastWeekPlan.dateRange?.label).toBe('Last week');
    expect(lastWeekPlan.dateRange!.end).toBeLessThan(fixedNow);

    const last30Plan = understandAssistantQuery({
      question: 'How have my interests changed in the last 30 days?',
      topicsCatalog: SAMPLE_TOPICS,
      categories: INITIAL_CATEGORIES,
      nowMs: fixedNow,
    });
    expect(last30Plan.dateRange?.label).toBe('Last 30 days');

    const severalWeeksPlan = understandAssistantQuery({
      question: 'Which page did I visit several weeks ago?',
      topicsCatalog: SAMPLE_TOPICS,
      categories: INITIAL_CATEGORIES,
      nowMs: fixedNow,
    });
    expect(severalWeeksPlan.dateRange?.label).toContain('Several weeks ago');
  });

  it('detects multi-turn follow-up constraints and inherits prior context safely', () => {
    const priorContext: AssistantFollowUpContext = {
      lastIntent: 'TOPIC_SEARCH',
      lastDateRange: {
        start: fixedNow - 14 * 86400000,
        end: fixedNow,
        label: 'Last 14 days',
        isExplicit: true,
      },
      topicIds: ['ai-agents', 'langchain'],
      categoryIds: ['ai-ml'],
      domains: ['arxiv.org', 'github.com'],
      referencedUrls: ['https://arxiv.org/abs/2402.17764', 'https://github.com/langchain-ai/langgraph'],
      savedOnly: false,
      summaryText: 'Found 2 pages about AI Agents.',
    };

    const revisitFollowUp = understandAssistantQuery({
      question: 'Which ones did I revisit most?',
      topicsCatalog: SAMPLE_TOPICS,
      categories: INITIAL_CATEGORIES,
      followUpContext: priorContext,
      nowMs: fixedNow,
    });
    expect(revisitFollowUp.isFollowUp).toBe(true);
    expect(revisitFollowUp.followUpAction).toBe('revisit_sort');
    expect(revisitFollowUp.sortBy).toBe('frequency');
    expect(revisitFollowUp.topicIds).toContain('ai-agents');

    const filterLangChain = understandAssistantQuery({
      question: 'Show me only LangChain.',
      topicsCatalog: SAMPLE_TOPICS,
      categories: INITIAL_CATEGORIES,
      followUpContext: priorContext,
      nowMs: fixedNow,
    });
    expect(filterLangChain.isFollowUp).toBe(true);
    expect(filterLangChain.followUpAction).toBe('filter_topic');
    expect(filterLangChain.topicIds).toEqual(['langchain']);

    const savedFollowUp = understandAssistantQuery({
      question: 'Which of those did I save?',
      topicsCatalog: SAMPLE_TOPICS,
      categories: INITIAL_CATEGORIES,
      followUpContext: priorContext,
      nowMs: fixedNow,
    });
    expect(savedFollowUp.isFollowUp).toBe(true);
    expect(savedFollowUp.followUpAction).toBe('filter_saved');
    expect(savedFollowUp.filters.savedOnly).toBe(true);
  });

  it('rejects blank queries cleanly', () => {
    expect(() =>
      understandAssistantQuery({
        question: '   ',
        topicsCatalog: SAMPLE_TOPICS,
        categories: INITIAL_CATEGORIES,
        nowMs: fixedNow,
      })
    ).toThrow();
  });
});
