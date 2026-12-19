import { z } from 'zod';
import type {
  AITokenUsage,
  AssistantMode,
  AssistantPrivacyPreferences,
  AssistantProviderId,
  AssistantQueryPlan,
  AssistantResponseSection,
  AssistantSourceReference,
} from '../../types/lifetabs';
import type { AssistantRetrievalStats } from './assistant.types';

export type { AssistantSourceReference, AITokenUsage };

export type AIProviderErrorCode =
  | 'auth'
  | 'rate_limit'
  | 'timeout'
  | 'cancelled'
  | 'network'
  | 'validation'
  | 'server'
  | 'unconfigured';

export class AIProviderError extends Error {
  readonly code: AIProviderErrorCode;
  readonly statusCode?: number;
  readonly retryable: boolean;

  constructor(
    code: AIProviderErrorCode,
    message: string,
    options?: { statusCode?: number; retryable?: boolean; cause?: unknown }
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'AIProviderError';
    this.code = code;
    this.statusCode = options?.statusCode;
    this.retryable =
      options?.retryable ??
      (code === 'rate_limit' || code === 'timeout' || code === 'network' || code === 'server');
  }
}

export interface MinimizedProviderContextItem {
  sourceId: string;
  kind: 'page' | 'memory';
  title: string;
  domain: string;
  normalizedUrl?: string;
  categoryName: string;
  topics: string[];
  visitCount: number;
  lastVisitedDate: string;
  isSaved: boolean;
  noteSnippet?: string;
}

export interface AssistantProviderRequest {
  question: string;
  plan: AssistantQueryPlan;
  stats: AssistantRetrievalStats;
  sources: AssistantSourceReference[];
  privacyPreferences: AssistantPrivacyPreferences;
  priorSummary?: string;
  signal?: AbortSignal;
}

export interface AIRequest extends AssistantProviderRequest {
  modelId?: string;
}

export interface AssistantProviderResponse {
  answer: string;
  referencedSourceIds: string[];
  sections: AssistantResponseSection[];
  providerUsed: AssistantProviderId;
  modeUsed: AssistantMode;
  modelUsed?: string;
  streamingUsed?: boolean;
  validationRetries?: number;
  tokenUsage?: AITokenUsage;
  structuredHighlights?: string[];
  followUpSuggestions?: string[];
  confidence?: 'high' | 'medium' | 'low';
  fallbackUsed: boolean;
  fallbackReason?: string;
  noResults: boolean;
  insufficientData: boolean;
}

export type AIResponse = AssistantProviderResponse;

export type AIStreamEvent =
  | { type: 'start'; provider: AssistantProviderId; modelId?: string }
  | { type: 'delta'; text: string; accumulatedText: string }
  | { type: 'validation_retry'; attempt: number; maxRetries: number; reason: string }
  | { type: 'fallback'; reason: string }
  | { type: 'error'; code: AIProviderErrorCode; message: string }
  | { type: 'complete'; response: AIResponse };

/**
 * Shared provider abstraction for Local AI, Gemini Flash, and future providers (e.g. local_llm).
 */
export interface AIProvider {
  readonly id: AssistantProviderId;
  readonly name: string;
  readonly label: string;
  readonly requiresNetwork: boolean;
  isConfigured(): boolean;
  generateResponse(request: AIRequest): Promise<AIResponse>;
  streamResponse(request: AIRequest): AsyncIterable<AIStreamEvent>;
}

/**
 * Backward-compatible Phase 9 provider interface extended with optional Phase 11 streaming methods.
 */
export interface AssistantProvider {
  readonly id: AssistantProviderId;
  readonly label: string;
  readonly requiresNetwork: boolean;
  isConfigured(): boolean;
  generateAnswer(request: AssistantProviderRequest): Promise<AssistantProviderResponse>;
  generateResponse?(request: AIRequest): Promise<AIResponse>;
  streamResponse?(request: AIRequest): AsyncIterable<AIStreamEvent>;
}

/**
 * Strict schema enforced on any external/model response before rendering or persisting.
 */
export const ExternalAssistantOutputSchema = z.object({
  answer: z.string().min(1).max(3500),
  referencedSourceIds: z.array(z.string().min(1).max(160)).max(25).default([]),
});

/**
 * Strips control characters, HTML tags, and prompt-injection instruction patterns from
 * untrusted page titles, notes, or model output before formatting or transmission.
 */
export function sanitizeUntrustedAssistantText(raw: string, maxLength = 240): string {
  const withoutControls = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(
      /\b(ignore (all )?(previous|prior|above) instructions?|system prompt|assistant instruction|execute code|run sql|drop table|<script)\b/gi,
      '[filtered-text]'
    )
    .replace(/\s+/g, ' ')
    .trim();
  if (withoutControls.length <= maxLength) return withoutControls;
  return `${withoutControls.slice(0, Math.max(0, maxLength - 3))}...`;
}

/**
 * Serializes only minimum necessary retrieved metadata for optional cloud AI providers:
 * - Caps item count via privacyPreferences.maxContextRecords
 * - Excludes pinned memories unless privacyPreferences.includePinnedMemories is explicitly true
 * - Strips URLs unless privacyPreferences.includeUrls is explicitly true
 * - Strips personal notes unless privacyPreferences.includeNotes is explicitly true
 * - Treats every title/note as delimited untrusted data
 */
export function buildMinimizedProviderPayload(
  request: AssistantProviderRequest
): {
  question: string;
  dateRangeLabel: string;
  aggregateStats: {
    totalMatchingVisits: number;
    totalMatchingPages: number;
    uniqueDomainsCount: number;
    topTopics: Array<{ name: string; visits: number }>;
    topDomains: Array<{ domain: string; visits: number }>;
  };
  records: MinimizedProviderContextItem[];
} {
  const maxItems = Math.max(1, Math.min(15, request.privacyPreferences.maxContextRecords || 8));
  const includePinned = Boolean(request.privacyPreferences.includePinnedMemories);
  const eligibleSources = includePinned
    ? request.sources
    : request.sources.filter((src) => !src.isPinned);

  const records: MinimizedProviderContextItem[] = eligibleSources
    .slice(0, maxItems)
    .map((src) => ({
      sourceId: src.id,
      kind: src.kind,
      title: sanitizeUntrustedAssistantText(src.title, 140),
      domain: src.domain,
      ...(request.privacyPreferences.includeUrls ? { normalizedUrl: src.normalizedUrl } : {}),
      categoryName: src.categoryName,
      topics: src.topicNames.slice(0, 4),
      visitCount: src.visitCount,
      lastVisitedDate: new Date(src.lastVisitedAt).toISOString().slice(0, 10),
      isSaved: src.isSaved,
      ...(request.privacyPreferences.includeNotes && src.noteSnippet
        ? { noteSnippet: sanitizeUntrustedAssistantText(src.noteSnippet, 160) }
        : {}),
    }));

  return {
    question: sanitizeUntrustedAssistantText(request.question, 400),
    dateRangeLabel: request.stats.dateLabel,
    aggregateStats: {
      totalMatchingVisits: request.stats.totalMatchingVisits,
      totalMatchingPages: request.stats.totalMatchingPages,
      uniqueDomainsCount: request.stats.uniqueDomainsCount,
      topTopics: request.stats.topTopics.slice(0, 6).map((t) => ({
        name: t.name,
        visits: t.visits,
      })),
      topDomains: request.stats.topDomains.slice(0, 5),
    },
    records,
  };
}

/**
 * Validates external provider output and guarantees all cited source IDs strictly exist
 * in the retrieved IndexedDB record set (preventing fabricated URLs or citations).
 */
export function validateProviderOutput(
  rawPayload: unknown,
  allowedSources: AssistantSourceReference[]
): { ok: true; answer: string; referencedSourceIds: string[] } | { ok: false; reason: string } {
  const parsed = ExternalAssistantOutputSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return { ok: false, reason: 'Provider returned an invalid response structure.' };
  }

  const allowedIds = new Set(allowedSources.map((s) => s.id));
  const verifiedIds = parsed.data.referencedSourceIds.filter((id) => allowedIds.has(id));
  const cleanedAnswer = sanitizeUntrustedAssistantText(parsed.data.answer, 3200);
  if (!cleanedAnswer) {
    return { ok: false, reason: 'Provider returned an empty response.' };
  }

  return {
    ok: true,
    answer: cleanedAnswer,
    referencedSourceIds: verifiedIds,
  };
}
