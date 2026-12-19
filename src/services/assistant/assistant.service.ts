import { db, INITIAL_CATEGORIES } from '../../db/schema';
import type {
  AssistantFollowUpContext,
  AssistantMessageMetadata,
  AssistantQueryPlan,
  AssistantSettings,
  AssistantWorkspaceData,
  ConversationMessage,
  ExtensionSettings,
} from '../../types/lifetabs';
import {
  AIProviderError,
  type AIProvider,
  type AIStreamEvent,
  type AssistantProvider,
  type AssistantProviderRequest,
  type AssistantProviderResponse,
} from './ai-provider.interface';
import type { AssistantSourceRecordsSnapshot } from './assistant.types';
import {
  retrieveAssistantContextFromDB,
  retrieveAssistantContextFromRecords,
} from './context-builder.service';
import {
  appendConversationTurnInDB,
  getAssistantSettingsFromDB,
  getConversationMessagesFromDB,
  listConversationsFromDB,
  replaceAssistantMessageInDB,
} from './conversation.service';
import { defaultGeminiAssistantProvider } from './gemini-provider.service';
import { createProxyGeminiAssistantProvider } from './gemini-proxy-transport';
import { localAssistantProvider } from './local-answer.service';
import { understandAssistantQuery } from './query-understanding.service';
import { generateSuggestedQuestions } from './suggestions.service';

export interface AssistantStreamUpdate {
  stage: 'connecting' | 'streaming' | 'retrying' | 'fallback' | 'complete' | 'cancelled';
  text: string;
  label: string;
}

/**
 * Extracts a clean, human-readable answer preview while structured JSON is streaming.
 * If the chunk is already plain prose (e.g., LocalAssistantProvider), returns it directly.
 */
export function extractStreamingAnswerPreview(raw: string): string {
  const trimmed = raw.trimStart();
  if (!trimmed) return '';
  if (!trimmed.startsWith('{')) return raw;

  const match = trimmed.match(/"answer"\s*:\s*"([\s\S]*)/);
  if (!match?.[1]) return '';

  let out = '';
  const body = match[1];
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === '\\' && i + 1 < body.length) {
      const next = body[i + 1];
      if (next === 'n') out += '\n';
      else if (next === 't') out += '\t';
      else if (next === 'r') out += '';
      else if (next === '"' || next === '\\' || next === '/') out += next;
      else out += next;
      i += 1;
    } else if (ch === '"') {
      break;
    } else {
      out += ch;
    }
  }
  return out;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function extractLatestFollowUpContext(
  messages: ConversationMessage[]
): AssistantFollowUpContext | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg.role === 'assistant' && msg.metadata?.followUpContext) {
      return msg.metadata.followUpContext;
    }
  }
  return null;
}

function buildFollowUpContext(
  plan: AssistantQueryPlan,
  sources: Array<{ normalizedUrl: string; topicIds: string[]; categoryId: string; domain: string }>,
  summaryText: string
): AssistantFollowUpContext {
  const topicIds = new Set<string>(plan.topicIds);
  const categoryIds = new Set<string>(plan.categoryIds);
  const domains = new Set<string>(plan.domains);
  const referencedUrls: string[] = [];

  for (const s of sources.slice(0, 12)) {
    referencedUrls.push(s.normalizedUrl);
    for (const tid of s.topicIds) topicIds.add(tid);
    if (s.categoryId) categoryIds.add(s.categoryId);
    if (s.domain) domains.add(s.domain);
  }

  return {
    lastIntent: plan.intent,
    lastDateRange: plan.dateRange,
    topicIds: Array.from(topicIds).slice(0, 10),
    categoryIds: Array.from(categoryIds).slice(0, 8),
    domains: Array.from(domains).slice(0, 10),
    referencedUrls,
    savedOnly: plan.filters.savedOnly,
    summaryText: summaryText.slice(0, 280),
  };
}

let cachedProxyProvider: (AIProvider & AssistantProvider) | null = null;

function canUseSameOriginProxy(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof fetch === 'function' &&
    /^https?:$/.test(window.location?.protocol ?? '')
  );
}

function resolveActiveProvider(
  assistantSettings: AssistantSettings,
  overrideProvider?: AssistantProvider
): AssistantProvider {
  if (overrideProvider) return overrideProvider;
  if (
    assistantSettings.cloudAiEnabled &&
    assistantSettings.mode === 'optional_ai' &&
    assistantSettings.provider === 'gemini'
  ) {
    if (canUseSameOriginProxy()) {
      if (!cachedProxyProvider) {
        cachedProxyProvider = createProxyGeminiAssistantProvider();
      }
      return cachedProxyProvider;
    }
    return defaultGeminiAssistantProvider;
  }
  return localAssistantProvider;
}

function buildAssistantMetadata(options: {
  plan: AssistantQueryPlan;
  generated: AssistantProviderResponse;
  citedSources: Array<{ normalizedUrl: string; topicIds: string[]; categoryId: string; domain: string }>;
  startedAt: number;
}): AssistantMessageMetadata {
  const { plan, generated, citedSources, startedAt } = options;
  return {
    intent: plan.intent,
    providerUsed: generated.providerUsed,
    modeUsed: generated.modeUsed,
    modelUsed: generated.modelUsed,
    streamingUsed: generated.streamingUsed,
    validationRetries: generated.validationRetries,
    tokenUsage: generated.tokenUsage,
    structuredHighlights: generated.structuredHighlights,
    followUpSuggestions: generated.followUpSuggestions,
    confidence: generated.confidence,
    fallbackUsed: generated.fallbackUsed,
    fallbackReason: generated.fallbackReason,
    sections: generated.sections,
    followUpContext: buildFollowUpContext(plan, citedSources, generated.answer),
    querySummary: `${plan.intent} · ${plan.dateRange?.label ?? 'All history'}`,
    insufficientData: generated.insufficientData,
    noResults: generated.noResults,
    latencyMs: Math.max(1, Date.now() - startedAt),
  };
}

async function executeProviderRequest(options: {
  provider: AssistantProvider;
  request: AssistantProviderRequest & { modelId?: string };
  stream: boolean;
  onEvent?: (update: AssistantStreamUpdate) => void;
}): Promise<{ response: AssistantProviderResponse | null; cancelled: boolean }> {
  const { provider, request, stream, onEvent } = options;

  if (stream && typeof provider.streamResponse === 'function') {
    onEvent?.({ stage: 'connecting', text: '', label: 'Searching local browsing memory…' });
    let finalResponse: AssistantProviderResponse | null = null;
    for await (const evt of provider.streamResponse(request) as AsyncIterable<AIStreamEvent>) {
      if (evt.type === 'start') {
        onEvent?.({
          stage: 'streaming',
          text: '',
          label: evt.modelId ? `Generating with ${evt.modelId}…` : 'Generating local answer…',
        });
      } else if (evt.type === 'delta') {
        onEvent?.({
          stage: 'streaming',
          text: extractStreamingAnswerPreview(evt.accumulatedText),
          label: 'Streaming response…',
        });
      } else if (evt.type === 'validation_retry') {
        onEvent?.({
          stage: 'retrying',
          text: '',
          label: `Validating structured output (retry ${evt.attempt}/${evt.maxRetries})…`,
        });
      } else if (evt.type === 'fallback') {
        onEvent?.({
          stage: 'fallback',
          text: '',
          label: 'Falling back to offline local assistant…',
        });
      } else if (evt.type === 'error') {
        if (evt.code === 'cancelled') {
          onEvent?.({ stage: 'cancelled', text: '', label: 'Cancelled.' });
          return { response: null, cancelled: true };
        }
      } else if (evt.type === 'complete') {
        finalResponse = evt.response;
      }
    }
    if (finalResponse) {
      onEvent?.({ stage: 'complete', text: finalResponse.answer, label: 'Complete' });
      return { response: finalResponse, cancelled: false };
    }
    return { response: null, cancelled: Boolean(request.signal?.aborted) };
  }

  try {
    const generated =
      typeof provider.generateResponse === 'function'
        ? await provider.generateResponse(request)
        : await provider.generateAnswer(request);
    onEvent?.({ stage: 'complete', text: generated.answer, label: 'Complete' });
    return { response: generated, cancelled: false };
  } catch (err) {
    if (err instanceof AIProviderError && err.code === 'cancelled') {
      onEvent?.({ stage: 'cancelled', text: '', label: 'Cancelled.' });
      return { response: null, cancelled: true };
    }
    throw err;
  }
}

export async function getAssistantWorkspaceFromDB(options?: {
  activeConversationId?: string | null;
  settings?: ExtensionSettings;
  nowMs?: number;
}): Promise<AssistantWorkspaceData> {
  const nowMs = options?.nowMs ?? Date.now();
  const [conversations, assistantSettings, recentVisits, topicsCatalog, savedMemories, categories] =
    await Promise.all([
      listConversationsFromDB(),
      getAssistantSettingsFromDB(),
      db.visits
        .where('visitTime')
        .aboveOrEqual(nowMs - 90 * DAY_MS)
        .limit(1000)
        .toArray(),
      db.topics.toArray(),
      db.savedMemories.toArray(),
      db.categories.toArray(),
    ]);

  const activeConversationId =
    options?.activeConversationId &&
    conversations.some((c) => c.id === options.activeConversationId)
      ? options.activeConversationId
      : conversations[0]?.id ?? null;

  const messages = activeConversationId
    ? await getConversationMessagesFromDB(activeConversationId)
    : [];

  const activeCatMap = new Map(
    (categories.length > 0 ? categories : INITIAL_CATEGORIES).map((c) => [c.id, c.name])
  );
  const topicNameMap = new Map(topicsCatalog.map((t) => [t.id, t.name]));

  const suggestions = generateSuggestedQuestions({
    visits: recentVisits,
    topicsCatalog,
    savedMemories: savedMemories
      .filter((m) => !m.deletedAt)
      .map((m) => ({
        domain: m.domain,
        categoryId: m.categoryId,
        categoryName: activeCatMap.get(m.categoryId) ?? 'Other',
        topicNames: m.topicIds.map((tid) => topicNameMap.get(tid) ?? tid),
        title: m.titleSnapshot,
        lastVisitedAt: m.lastVisitedAt,
      })),
    excludedDomains: options?.settings?.excludedDomains ?? [],
    dismissedIds: assistantSettings.dismissedSuggestionIds ?? [],
    nowMs,
  });

  const hasAnyHistory =
    recentVisits.length > 0 || savedMemories.some((m) => !m.deletedAt);

  return {
    conversations,
    activeConversationId,
    messages,
    suggestions,
    settings: assistantSettings,
    hasAnyHistory,
  };
}

export async function askAssistantInDB(options: {
  question: string;
  conversationId?: string | null;
  extensionSettings: ExtensionSettings;
  providerOverride?: AssistantProvider;
  nowMs?: number;
}): Promise<{
  conversationId: string;
  userMessage: ConversationMessage;
  assistantMessage: ConversationMessage;
}> {
  const startedAt = Date.now();
  const nowMs = options.nowMs ?? startedAt;
  const [assistantSettings, topicsCatalog, categories, domainsCatalog, priorMessages] =
    await Promise.all([
      getAssistantSettingsFromDB(),
      db.topics.toArray(),
      db.categories.toArray(),
      db.domains.toArray(),
      options.conversationId
        ? getConversationMessagesFromDB(options.conversationId)
        : Promise.resolve([]),
    ]);

  const followUpContext = extractLatestFollowUpContext(priorMessages);
  const plan = understandAssistantQuery({
    question: options.question,
    topicsCatalog,
    categories: categories.length > 0 ? categories : INITIAL_CATEGORIES,
    knownDomains: domainsCatalog.map((d) => d.domain),
    followUpContext,
    nowMs,
  });

  const retrieval = await retrieveAssistantContextFromDB({
    plan,
    excludedDomains: options.extensionSettings.excludedDomains ?? [],
    privacyPreferences: assistantSettings.privacyPreferences,
    followUpContext,
    nowMs,
  });

  const activeProvider = resolveActiveProvider(assistantSettings, options.providerOverride);
  const generated =
    typeof activeProvider.generateResponse === 'function'
      ? await activeProvider.generateResponse({
          question: options.question,
          plan,
          stats: retrieval.stats,
          sources: retrieval.sources,
          privacyPreferences: assistantSettings.privacyPreferences,
          priorSummary: followUpContext?.summaryText,
          modelId: assistantSettings.modelId,
        })
      : await activeProvider.generateAnswer({
          question: options.question,
          plan,
          stats: retrieval.stats,
          sources: retrieval.sources,
          privacyPreferences: assistantSettings.privacyPreferences,
          priorSummary: followUpContext?.summaryText,
        });

  const verifiedIds = new Set(generated.referencedSourceIds);
  const citedSources =
    verifiedIds.size > 0
      ? retrieval.sources.filter((s) => verifiedIds.has(s.id))
      : retrieval.sources;

  const metadata = buildAssistantMetadata({ plan, generated, citedSources, startedAt });

  const turn = await appendConversationTurnInDB({
    conversationId: options.conversationId,
    userText: options.question.trim(),
    assistantText: generated.answer,
    sources: citedSources,
    metadata,
    nowMs,
  });

  return {
    conversationId: turn.conversation.id,
    userMessage: turn.userMessage,
    assistantMessage: turn.assistantMessage,
  };
}

export async function streamAssistantInDB(options: {
  question: string;
  conversationId?: string | null;
  extensionSettings: ExtensionSettings;
  providerOverride?: AssistantProvider;
  signal?: AbortSignal;
  onEvent?: (update: AssistantStreamUpdate) => void;
  nowMs?: number;
}): Promise<{
  conversationId: string;
  userMessage: ConversationMessage;
  assistantMessage: ConversationMessage;
} | null> {
  const startedAt = Date.now();
  const nowMs = options.nowMs ?? startedAt;
  const [assistantSettings, topicsCatalog, categories, domainsCatalog, priorMessages] =
    await Promise.all([
      getAssistantSettingsFromDB(),
      db.topics.toArray(),
      db.categories.toArray(),
      db.domains.toArray(),
      options.conversationId
        ? getConversationMessagesFromDB(options.conversationId)
        : Promise.resolve([]),
    ]);

  const followUpContext = extractLatestFollowUpContext(priorMessages);
  const plan = understandAssistantQuery({
    question: options.question,
    topicsCatalog,
    categories: categories.length > 0 ? categories : INITIAL_CATEGORIES,
    knownDomains: domainsCatalog.map((d) => d.domain),
    followUpContext,
    nowMs,
  });

  const retrieval = await retrieveAssistantContextFromDB({
    plan,
    excludedDomains: options.extensionSettings.excludedDomains ?? [],
    privacyPreferences: assistantSettings.privacyPreferences,
    followUpContext,
    nowMs,
  });

  const activeProvider = resolveActiveProvider(assistantSettings, options.providerOverride);
  const { response: generated, cancelled } = await executeProviderRequest({
    provider: activeProvider,
    request: {
      question: options.question,
      plan,
      stats: retrieval.stats,
      sources: retrieval.sources,
      privacyPreferences: assistantSettings.privacyPreferences,
      priorSummary: followUpContext?.summaryText,
      modelId: assistantSettings.modelId,
      signal: options.signal,
    },
    stream: assistantSettings.streamingEnabled !== false,
    onEvent: options.onEvent,
  });

  if (cancelled || !generated) return null;

  const verifiedIds = new Set(generated.referencedSourceIds);
  const citedSources =
    verifiedIds.size > 0
      ? retrieval.sources.filter((s) => verifiedIds.has(s.id))
      : retrieval.sources;

  const metadata = buildAssistantMetadata({ plan, generated, citedSources, startedAt });
  const turn = await appendConversationTurnInDB({
    conversationId: options.conversationId,
    userText: options.question.trim(),
    assistantText: generated.answer,
    sources: citedSources,
    metadata,
    nowMs,
  });

  return {
    conversationId: turn.conversation.id,
    userMessage: turn.userMessage,
    assistantMessage: turn.assistantMessage,
  };
}

export async function regenerateAssistantResponseInDB(options: {
  conversationId: string;
  extensionSettings: ExtensionSettings;
  providerOverride?: AssistantProvider;
  nowMs?: number;
}): Promise<ConversationMessage | null> {
  const startedAt = Date.now();
  const nowMs = options.nowMs ?? startedAt;
  const messages = await getConversationMessagesFromDB(options.conversationId);
  if (messages.length === 0) return null;

  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx === -1) return null;

  const userQuestion = messages[lastUserIdx].content;
  const priorMessages = messages.slice(0, lastUserIdx);
  const trailingAssistant =
    messages.length - 1 > lastUserIdx && messages[messages.length - 1].role === 'assistant'
      ? messages[messages.length - 1]
      : undefined;

  const [assistantSettings, topicsCatalog, categories, domainsCatalog] = await Promise.all([
    getAssistantSettingsFromDB(),
    db.topics.toArray(),
    db.categories.toArray(),
    db.domains.toArray(),
  ]);

  const followUpContext = extractLatestFollowUpContext(priorMessages);
  const plan = understandAssistantQuery({
    question: userQuestion,
    topicsCatalog,
    categories: categories.length > 0 ? categories : INITIAL_CATEGORIES,
    knownDomains: domainsCatalog.map((d) => d.domain),
    followUpContext,
    nowMs,
  });

  const retrieval = await retrieveAssistantContextFromDB({
    plan,
    excludedDomains: options.extensionSettings.excludedDomains ?? [],
    privacyPreferences: assistantSettings.privacyPreferences,
    followUpContext,
    nowMs,
  });

  const activeProvider = resolveActiveProvider(assistantSettings, options.providerOverride);
  const generated =
    typeof activeProvider.generateResponse === 'function'
      ? await activeProvider.generateResponse({
          question: userQuestion,
          plan,
          stats: retrieval.stats,
          sources: retrieval.sources,
          privacyPreferences: assistantSettings.privacyPreferences,
          priorSummary: followUpContext?.summaryText,
          modelId: assistantSettings.modelId,
        })
      : await activeProvider.generateAnswer({
          question: userQuestion,
          plan,
          stats: retrieval.stats,
          sources: retrieval.sources,
          privacyPreferences: assistantSettings.privacyPreferences,
          priorSummary: followUpContext?.summaryText,
        });

  const verifiedIds = new Set(generated.referencedSourceIds);
  const citedSources =
    verifiedIds.size > 0
      ? retrieval.sources.filter((s) => verifiedIds.has(s.id))
      : retrieval.sources;

  const metadata = buildAssistantMetadata({ plan, generated, citedSources, startedAt });

  return replaceAssistantMessageInDB({
    conversationId: options.conversationId,
    targetMessageId: trailingAssistant?.id,
    assistantText: generated.answer,
    sources: citedSources,
    metadata,
    nowMs,
  });
}

/**
 * Pure answer computation shared with PreviewBrowserDataProvider and unit tests.
 */
export async function askAssistantWithRecords(options: {
  question: string;
  records: AssistantSourceRecordsSnapshot;
  priorMessages?: ConversationMessage[];
  providerOverride?: AssistantProvider;
}): Promise<{
  userMessage: Omit<ConversationMessage, 'id' | 'conversationId'>;
  assistantMessage: Omit<ConversationMessage, 'id' | 'conversationId'>;
}> {
  const startedAt = Date.now();
  const nowMs = options.records.nowMs ?? startedAt;
  const followUpContext = extractLatestFollowUpContext(options.priorMessages ?? []);

  const plan = understandAssistantQuery({
    question: options.question,
    topicsCatalog: options.records.topicsCatalog,
    categories:
      options.records.categories.length > 0 ? options.records.categories : INITIAL_CATEGORIES,
    knownDomains: options.records.domainsCatalog.map((d) => d.domain),
    followUpContext,
    nowMs,
  });

  const retrieval = retrieveAssistantContextFromRecords({
    plan,
    records: options.records,
    privacyPreferences: options.records.assistantSettings.privacyPreferences,
    followUpContext,
  });

  const activeProvider = resolveActiveProvider(
    options.records.assistantSettings,
    options.providerOverride
  );
  const generated =
    typeof activeProvider.generateResponse === 'function'
      ? await activeProvider.generateResponse({
          question: options.question,
          plan,
          stats: retrieval.stats,
          sources: retrieval.sources,
          privacyPreferences: options.records.assistantSettings.privacyPreferences,
          priorSummary: followUpContext?.summaryText,
          modelId: options.records.assistantSettings.modelId,
        })
      : await activeProvider.generateAnswer({
          question: options.question,
          plan,
          stats: retrieval.stats,
          sources: retrieval.sources,
          privacyPreferences: options.records.assistantSettings.privacyPreferences,
          priorSummary: followUpContext?.summaryText,
        });

  const verifiedIds = new Set(generated.referencedSourceIds);
  const citedSources =
    verifiedIds.size > 0
      ? retrieval.sources.filter((s) => verifiedIds.has(s.id))
      : retrieval.sources;

  const metadata = buildAssistantMetadata({ plan, generated, citedSources, startedAt });

  return {
    userMessage: {
      role: 'user',
      content: options.question.trim(),
      createdAt: nowMs,
      referencedEntityIds: [],
    },
    assistantMessage: {
      role: 'assistant',
      content: generated.answer,
      createdAt: nowMs + 1,
      referencedEntityIds: citedSources.map((s) => s.normalizedUrl),
      sources: citedSources,
      metadata,
    },
  };
}

export async function streamAssistantWithRecords(options: {
  question: string;
  records: AssistantSourceRecordsSnapshot;
  priorMessages?: ConversationMessage[];
  providerOverride?: AssistantProvider;
  signal?: AbortSignal;
  onEvent?: (update: AssistantStreamUpdate) => void;
}): Promise<{
  userMessage: Omit<ConversationMessage, 'id' | 'conversationId'>;
  assistantMessage: Omit<ConversationMessage, 'id' | 'conversationId'>;
} | null> {
  const startedAt = Date.now();
  const nowMs = options.records.nowMs ?? startedAt;
  const followUpContext = extractLatestFollowUpContext(options.priorMessages ?? []);

  const plan = understandAssistantQuery({
    question: options.question,
    topicsCatalog: options.records.topicsCatalog,
    categories:
      options.records.categories.length > 0 ? options.records.categories : INITIAL_CATEGORIES,
    knownDomains: options.records.domainsCatalog.map((d) => d.domain),
    followUpContext,
    nowMs,
  });

  const retrieval = retrieveAssistantContextFromRecords({
    plan,
    records: options.records,
    privacyPreferences: options.records.assistantSettings.privacyPreferences,
    followUpContext,
  });

  const activeProvider = resolveActiveProvider(
    options.records.assistantSettings,
    options.providerOverride
  );
  const { response: generated, cancelled } = await executeProviderRequest({
    provider: activeProvider,
    request: {
      question: options.question,
      plan,
      stats: retrieval.stats,
      sources: retrieval.sources,
      privacyPreferences: options.records.assistantSettings.privacyPreferences,
      priorSummary: followUpContext?.summaryText,
      modelId: options.records.assistantSettings.modelId,
      signal: options.signal,
    },
    stream: options.records.assistantSettings.streamingEnabled !== false,
    onEvent: options.onEvent,
  });

  if (cancelled || !generated) return null;

  const verifiedIds = new Set(generated.referencedSourceIds);
  const citedSources =
    verifiedIds.size > 0
      ? retrieval.sources.filter((s) => verifiedIds.has(s.id))
      : retrieval.sources;

  const metadata = buildAssistantMetadata({ plan, generated, citedSources, startedAt });

  return {
    userMessage: {
      role: 'user',
      content: options.question.trim(),
      createdAt: nowMs,
      referencedEntityIds: [],
    },
    assistantMessage: {
      role: 'assistant',
      content: generated.answer,
      createdAt: nowMs + 1,
      referencedEntityIds: citedSources.map((s) => s.normalizedUrl),
      sources: citedSources,
      metadata,
    },
  };
}
