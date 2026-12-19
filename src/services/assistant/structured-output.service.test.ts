import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_ASSISTANT_SETTINGS } from '../../db/schema';
import type { AssistantQueryPlan, AssistantSourceReference } from '../../types/lifetabs';
import type { AssistantRetrievalStats } from './assistant.types';
import { GeminiAssistantProvider } from './gemini-provider.service';
import {
  executeWithValidationRetry,
  validateStructuredAssistantOutput,
} from './structured-output.service';

const ALLOWED_SOURCES: AssistantSourceReference[] = [
  {
    id: 'src_valid_1',
    kind: 'page',
    title: 'React Docs (Local Verified Title)',
    domain: 'react.dev',
    url: 'https://react.dev/reference/react',
    normalizedUrl: 'https://react.dev/reference/react',
    lastVisitedAt: Date.now(),
    firstVisitedAt: Date.now(),
    visitCount: 3,
    categoryId: 'development',
    categoryName: 'Development',
    categoryColor: '#818CF8',
    topicIds: ['react'],
    topicNames: ['React'],
    isSaved: false,
    isPinned: false,
    relevanceScore: 90,
    matchedFields: ['title'],
  },
];

const SAMPLE_PLAN: AssistantQueryPlan = {
  intent: 'TOPIC_SEARCH',
  rawQuery: 'What did I read about React?',
  normalizedQuery: 'what did i read about react',
  searchTerms: ['react'],
  topicIds: ['react'],
  topicNames: ['React'],
  categoryIds: ['development'],
  domains: ['react.dev'],
  dateRange: null,
  resultType: 'pages',
  filters: { savedOnly: false, pinnedOnly: false },
  sortBy: 'relevance',
  limit: 8,
  isFollowUp: false,
};

const SAMPLE_STATS: AssistantRetrievalStats = {
  totalMatchingPages: 1,
  totalMatchingVisits: 3,
  uniqueDomainsCount: 1,
  savedMatchCount: 0,
  dateLabel: 'All history',
  topTopics: [{ id: 'react', name: 'React', visits: 3 }],
  topDomains: [{ domain: 'react.dev', visits: 3 }],
  categoryBreakdown: [
    { categoryId: 'development', name: 'Development', color: '#818CF8', visits: 3, percentage: 100 },
  ],
  emergingTopics: [],
  decliningTopics: [],
  connectedPairs: [],
  rediscoveryCount: 0,
};

function makeRequest(signal?: AbortSignal) {
  return {
    question: SAMPLE_PLAN.rawQuery,
    plan: SAMPLE_PLAN,
    stats: SAMPLE_STATS,
    sources: ALLOWED_SOURCES,
    privacyPreferences: { ...DEFAULT_ASSISTANT_SETTINGS.privacyPreferences },
    signal,
  };
}

describe('Phase 11 (Part 3) — Strict Structured JSON, Streaming & Retry Tests (12 Cases)', () => {
  // 1. Valid JSON response
  it('1. accepts a valid strict JSON response matching all required fields', () => {
    const raw = JSON.stringify({
      status: 'success',
      answer: 'You visited React Docs 3 times on react.dev.',
      insights: ['React is your top topic in this query.'],
      suggestedActions: ['Show more React pages'],
      sources: ['src_valid_1'],
    });
    const res = validateStructuredAssistantOutput(raw, ALLOWED_SOURCES);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.status).toBe('success');
      expect(res.data.sources).toEqual(['src_valid_1']);
      expect(res.strippedSourceIds).toEqual([]);
    }
  });

  // 2. Malformed JSON
  it('2. rejects malformed JSON strings', () => {
    const res = validateStructuredAssistantOutput('{"status":"success","answer":', ALLOWED_SOURCES);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason.toLowerCase()).toContain('json');
    }
  });

  // 3. Missing required properties
  it('3. rejects JSON missing required properties', () => {
    const res = validateStructuredAssistantOutput(
      { status: 'success', answer: 'Missing arrays.' },
      ALLOWED_SOURCES
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.length).toBeGreaterThan(0);
    }
  });

  // 4. Invalid enum values
  it('4. rejects invalid status enum values', () => {
    const res = validateStructuredAssistantOutput(
      {
        status: 'maybe_success',
        answer: 'Bad enum.',
        insights: [],
        suggestedActions: [],
        sources: ['src_valid_1'],
      },
      ALLOWED_SOURCES
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.some((i) => i.startsWith('status'))).toBe(true);
    }
  });

  // 5. Unexpected additional properties
  it('5. rejects unexpected additional properties via strict Zod schema', () => {
    const res = validateStructuredAssistantOutput(
      {
        status: 'success',
        answer: 'Extra key injected.',
        insights: [],
        suggestedActions: [],
        sources: ['src_valid_1'],
        extraForbiddenField: 'should-fail',
      },
      ALLOWED_SOURCES
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toContain('Schema validation failed');
    }
  });

  // 6. First attempt invalid, retry succeeds
  it('6. performs exactly one retry with error feedback and succeeds when second attempt is valid', async () => {
    const onRetry = vi.fn();
    let seenReason = '';
    const outcome = await executeWithValidationRetry({
      maxRetries: 1,
      invoke: async (attempt, feedback) => {
        if (attempt === 0) return '{"status":"bad_enum"}';
        seenReason = feedback?.previousReason ?? '';
        return JSON.stringify({
          status: 'success',
          answer: 'Corrected JSON on retry.',
          insights: ['Schema fixed'],
          suggestedActions: [],
          sources: ['src_valid_1'],
        });
      },
      validate: (raw) => {
        const check = validateStructuredAssistantOutput(raw, ALLOWED_SOURCES);
        return check.ok
          ? { ok: true, value: check.data }
          : { ok: false, reason: check.reason, issues: check.issues };
      },
      onRetry,
    });

    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.retriesUsed).toBe(1);
      expect(outcome.value.answer).toBe('Corrected JSON on retry.');
    }
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(seenReason).toContain('Schema validation failed');
  });

  // 7. Both attempts invalid
  it('7. stops after exactly 1 retry when both attempts are invalid', async () => {
    const invoke = vi.fn().mockResolvedValue('still broken json');
    const outcome = await executeWithValidationRetry({
      maxRetries: 1,
      invoke,
      validate: (raw) => {
        const check = validateStructuredAssistantOutput(raw, ALLOWED_SOURCES);
        return check.ok
          ? { ok: true, value: check.data }
          : { ok: false, reason: check.reason, issues: check.issues };
      },
    });

    expect(invoke).toHaveBeenCalledTimes(2);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.retriesUsed).toBe(1);
      expect(outcome.history).toHaveLength(2);
    }
  });

  // 8. Streaming response split across multiple chunks
  it('8. buffers streaming JSON split across multiple chunks and validates once complete', async () => {
    const fullJson = JSON.stringify({
      status: 'success',
      answer: 'Streamed across multiple chunks.',
      insights: ['Chunk buffering verified'],
      suggestedActions: ['View react.dev'],
      sources: ['src_valid_1'],
    });
    const chunks = [fullJson.slice(0, 22), fullJson.slice(22, 65), fullJson.slice(65)];

    const provider = new GeminiAssistantProvider({
      defaultModelId: 'gemini-helium',
      streamTransport: async function* () {
        for (const chunk of chunks) {
          yield { type: 'delta', text: chunk };
        }
      },
    });

    const events: string[] = [];
    let finalResp: Awaited<ReturnType<typeof provider.generateResponse>> | null = null;
    for await (const evt of provider.streamResponse(makeRequest())) {
      events.push(evt.type);
      if (evt.type === 'complete') finalResp = evt.response;
    }

    expect(events.filter((e) => e === 'delta')).toHaveLength(3);
    expect(finalResp?.providerUsed).toBe('gemini');
    expect(finalResp?.streamingUsed).toBe(true);
    expect(finalResp?.answer).toBe('Streamed across multiple chunks.');
    expect(finalResp?.referencedSourceIds).toEqual(['src_valid_1']);
  });

  // 9. Stream cancellation
  it('9. aborts streaming cleanly when AbortController cancels the request', async () => {
    const ac = new AbortController();
    const provider = new GeminiAssistantProvider({
      streamTransport: async function* () {
        yield { type: 'delta', text: '{"status":"success","answer":"Partial' };
        ac.abort();
        yield { type: 'delta', text: ' chunk"}' };
      },
    });

    const events: Array<{ type: string; code?: string }> = [];
    for await (const evt of provider.streamResponse(makeRequest(ac.signal))) {
      events.push({ type: evt.type, code: evt.type === 'error' ? evt.code : undefined });
    }

    expect(events.some((e) => e.type === 'error' && e.code === 'cancelled')).toBe(true);
    expect(events.some((e) => e.type === 'complete')).toBe(false);
  });

  // 10. Network interruption during streaming
  it('10. handles network interruption mid-stream gracefully by falling back to Local AI', async () => {
    const provider = new GeminiAssistantProvider({
      streamTransport: async function* () {
        yield { type: 'delta', text: '{"status":"success","answer":"Partial' };
        throw new Error('Network connection reset mid-stream');
      },
    });

    const events: string[] = [];
    let finalResp: Awaited<ReturnType<typeof provider.generateResponse>> | null = null;
    for await (const evt of provider.streamResponse(makeRequest())) {
      events.push(evt.type);
      if (evt.type === 'complete') finalResp = evt.response;
    }

    expect(events).toContain('fallback');
    expect(finalResp?.fallbackUsed).toBe(true);
    expect(finalResp?.providerUsed).toBe('local');
  });

  // 11. Invalid or unknown source references
  it('11. strips unknown/hallucinated source references and preserves only allowlisted local IDs', () => {
    const res = validateStructuredAssistantOutput(
      {
        status: 'success',
        answer: 'Citing one real source and one fabricated source.',
        insights: [],
        suggestedActions: [],
        sources: ['src_valid_1', 'hallucinated_source_url_999'],
      },
      ALLOWED_SOURCES
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.sources).toEqual(['src_valid_1']);
      expect(res.strippedSourceIds).toEqual(['hallucinated_source_url_999']);
    }
  });

  // 12. Empty response
  it('12. rejects empty responses cleanly', () => {
    expect(validateStructuredAssistantOutput('', ALLOWED_SOURCES).ok).toBe(false);
    expect(validateStructuredAssistantOutput('   \n\t  ', ALLOWED_SOURCES).ok).toBe(false);
  });
});
