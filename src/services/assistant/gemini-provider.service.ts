import { DEFAULT_GEMINI_MODEL_ID } from '../../types/lifetabs';
import {
  AIProviderError,
  buildMinimizedProviderPayload,
  type AIProvider,
  type AIRequest,
  type AIResponse,
  type AIStreamEvent,
  type AssistantProvider,
  type AssistantProviderRequest,
  type AssistantProviderResponse,
} from './ai-provider.interface';
import { localAssistantProvider } from './local-answer.service';
import {
  executeWithValidationRetry,
  validateStructuredAssistantOutput,
  type StructuredAssistantResponse,
  type ValidationRetryFeedback,
} from './structured-output.service';

export type MinimizedGeminiPayload = ReturnType<typeof buildMinimizedProviderPayload> & {
  modelId: string;
  priorSummary?: string;
  retryFeedback?: {
    attempt: number;
    previousReason: string;
    issues: string[];
    previousRawPreview: string;
  };
};

export type OptionalAiTransport = (
  payload: MinimizedGeminiPayload,
  signal?: AbortSignal
) => Promise<unknown>;

export type OptionalAiStreamTransport = (
  payload: MinimizedGeminiPayload,
  signal?: AbortSignal
) => AsyncIterable<
  | { type: 'delta'; text: string }
  | { type: 'validation_retry'; attempt: number; maxRetries: number; reason: string }
  | {
      type: 'result';
      payload: unknown;
      retriesUsed?: number;
      modelUsed?: string;
      tokenUsage?: AIResponse['tokenUsage'];
    }
  | { type: 'error'; code: AIProviderError['code']; message: string }
>;

export interface GeminiAssistantProviderOptions {
  /**
   * Never embed or ship API keys in the extension bundle.
   * An external transport communicates exclusively with a server-side proxy
   * (or an injected mock transport in unit tests / evaluation suites).
   */
  transport?: OptionalAiTransport | null;
  streamTransport?: OptionalAiStreamTransport | null;
  defaultModelId?: string;
  timeoutMs?: number;
  maxValidationRetries?: number;
}

function normalizeError(err: unknown): AIProviderError {
  if (err instanceof AIProviderError) return err;
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new AIProviderError('cancelled', 'Request cancelled.', { retryable: false, cause: err });
  }
  const msg = err instanceof Error ? err.message : 'Optional AI unavailable';
  if (/timeout|timed out/i.test(msg)) {
    return new AIProviderError('timeout', msg, { retryable: true, cause: err });
  }
  if (/429|rate limit|quota|resource_exhausted/i.test(msg)) {
    return new AIProviderError('rate_limit', msg, { statusCode: 429, retryable: true, cause: err });
  }
  if (/401|403|api key|permission_denied|unauthorized/i.test(msg)) {
    return new AIProviderError('auth', msg, { statusCode: 403, retryable: false, cause: err });
  }
  if (/abort|cancel/i.test(msg)) {
    return new AIProviderError('cancelled', msg, { retryable: false, cause: err });
  }
  if (/fetch|network|offline|econnrefused/i.test(msg)) {
    return new AIProviderError('network', msg, { retryable: true, cause: err });
  }
  return new AIProviderError('server', msg, { retryable: true, cause: err });
}

function toFriendlyFallbackMessage(err: AIProviderError, context: string): string {
  switch (err.code) {
    case 'unconfigured':
      return 'Gemini server proxy is not configured for this runtime. Answered locally on-device.';
    case 'auth':
      return 'Gemini proxy authentication failed. Verify the server-side API secret configuration. Answered locally on-device.';
    case 'rate_limit':
      return 'Gemini rate limit reached. Please try again shortly. Answered locally on-device.';
    case 'timeout':
      return 'Gemini request timed out. Answered locally on-device.';
    case 'validation':
      return `Gemini output did not pass schema validation (${err.message}); answered locally on-device.`;
    case 'network':
      return 'Unable to reach Gemini proxy (offline or unavailable). Answered locally on-device.';
    default:
      return `${context} (${err.message}); fell back to local answer.`;
  }
}

function buildVerifiedResponse(
  structured: StructuredAssistantResponse,
  localBaseline: AssistantProviderResponse,
  request: AssistantProviderRequest,
  meta: {
    modelUsed: string;
    streamingUsed: boolean;
    validationRetries: number;
    tokenUsage?: AIResponse['tokenUsage'];
  }
): AssistantProviderResponse {
  return {
    answer: structured.answer,
    referencedSourceIds:
      structured.sources.length > 0
        ? structured.sources
        : request.sources.map((s) => s.id),
    sections: localBaseline.sections,
    providerUsed: 'gemini',
    modeUsed: 'optional_ai',
    modelUsed: meta.modelUsed,
    streamingUsed: meta.streamingUsed,
    validationRetries: meta.validationRetries,
    tokenUsage: meta.tokenUsage,
    structuredHighlights: structured.insights,
    followUpSuggestions: structured.suggestedActions,
    confidence:
      structured.status === 'success'
        ? 'high'
        : structured.status === 'insufficient_evidence'
          ? 'low'
          : 'medium',
    fallbackUsed: false,
    noResults: localBaseline.noResults,
    insufficientData: structured.status === 'insufficient_evidence' || localBaseline.insufficientData,
  };
}

/**
 * Gemini Flash provider adapter implementing both Phase 11 `AIProvider`
 * (`generateResponse`, `streamResponse`) and Phase 9 `AssistantProvider` (`generateAnswer`).
 *
 * Security model:
 * - Zero API keys are ever stored, accepted, or bundled in client/extension code.
 * - All requests pass through a server-side proxy transport.
 * - Enforces context minimization, prompt-injection sanitization, strict Zod JSON
 *   validation with bounded automatic retry, timeouts, cancellation, and local fallback.
 */
export class GeminiAssistantProvider implements AIProvider, AssistantProvider {
  readonly id = 'gemini' as const;
  readonly name = 'Gemini Flash (Optional Cloud AI)';
  readonly label = 'Gemini (Optional Cloud AI)';
  readonly requiresNetwork = true;
  private readonly transport: OptionalAiTransport | null;
  private readonly streamTransport: OptionalAiStreamTransport | null;
  private readonly defaultModelId: string;
  private readonly timeoutMs: number;
  private readonly maxValidationRetries: number;

  constructor(options?: GeminiAssistantProviderOptions) {
    this.transport = options?.transport ?? null;
    this.streamTransport = options?.streamTransport ?? null;
    this.defaultModelId = options?.defaultModelId ?? DEFAULT_GEMINI_MODEL_ID;
    this.timeoutMs = options?.timeoutMs ?? 15_000;
    this.maxValidationRetries = Math.max(0, Math.min(1, options?.maxValidationRetries ?? 1));
  }

  isConfigured(): boolean {
    return this.transport !== null || this.streamTransport !== null;
  }

  private buildPayload(
    request: AIRequest,
    modelId: string,
    feedback?: ValidationRetryFeedback
  ): MinimizedGeminiPayload {
    const base = buildMinimizedProviderPayload(request);
    return {
      ...base,
      modelId,
      ...(request.priorSummary ? { priorSummary: request.priorSummary.slice(0, 280) } : {}),
      ...(feedback
        ? {
            retryFeedback: {
              attempt: feedback.attempt,
              previousReason: feedback.previousReason,
              issues: feedback.issues.slice(0, 5),
              previousRawPreview: feedback.previousRawPreview,
            },
          }
        : {}),
    };
  }

  async generateAnswer(
    request: AssistantProviderRequest
  ): Promise<AssistantProviderResponse> {
    return this.generateResponse(request);
  }

  async generateResponse(request: AIRequest): Promise<AIResponse> {
    const modelId = request.modelId || this.defaultModelId;
    const localBaseline = await localAssistantProvider.generateAnswer(request);

    if (request.sources.length === 0 && request.stats.totalMatchingVisits === 0) {
      return localBaseline;
    }

    if (!this.transport) {
      return {
        ...localBaseline,
        providerUsed: 'local',
        modeUsed: 'local',
        fallbackUsed: true,
        fallbackReason: toFriendlyFallbackMessage(
          new AIProviderError('unconfigured', 'No proxy transport configured'),
          'Optional AI unavailable'
        ),
      };
    }

    if (request.signal?.aborted) {
      throw new AIProviderError('cancelled', 'Request cancelled.', { retryable: false });
    }

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onAbort, { once: true });

    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => {
          controller.abort();
          reject(new AIProviderError('timeout', 'Provider request timed out.'));
        }, this.timeoutMs);
      });

      let capturedUsage: AIResponse['tokenUsage'];
      const runWithRetry = async () =>
        executeWithValidationRetry<StructuredAssistantResponse>({
          maxRetries: this.maxValidationRetries,
          invoke: async (_attempt, feedback) => {
            const payload = this.buildPayload(request, modelId, feedback);
            const raw = await this.transport!(payload, controller.signal);
            if (raw && typeof raw === 'object' && 'tokenUsage' in raw) {
              capturedUsage = (raw as { tokenUsage?: AIResponse['tokenUsage'] }).tokenUsage;
            }
            return raw;
          },
          validate: (rawOutput) => {
            // Support either direct structured payload or server envelope { data, retryCount, tokenUsage }
            const unwrapped =
              rawOutput &&
              typeof rawOutput === 'object' &&
              'data' in rawOutput &&
              'ok' in rawOutput &&
              (rawOutput as { ok?: unknown }).ok === true
                ? (rawOutput as { data: unknown }).data
                : rawOutput;
            const res = validateStructuredAssistantOutput(unwrapped, request.sources);
            if (!res.ok) {
              return { ok: false, reason: res.reason, issues: res.issues };
            }
            return { ok: true, value: res.data };
          },
        });

      const outcome = await Promise.race([runWithRetry(), timeoutPromise]);
      if (!outcome.ok) {
        return {
          ...localBaseline,
          providerUsed: 'local',
          modeUsed: 'local',
          validationRetries: outcome.retriesUsed,
          fallbackUsed: true,
          fallbackReason: `Optional AI output rejected (${outcome.reason}); fell back to local answer.`,
        };
      }

      return buildVerifiedResponse(outcome.value, localBaseline, request, {
        modelUsed: modelId,
        streamingUsed: false,
        validationRetries: outcome.retriesUsed,
        tokenUsage: capturedUsage,
      });
    } catch (err) {
      const typed = normalizeError(err);
      if (typed.code === 'cancelled' && request.signal?.aborted) {
        throw typed;
      }
      return {
        ...localBaseline,
        providerUsed: 'local',
        modeUsed: 'local',
        fallbackUsed: true,
        fallbackReason: toFriendlyFallbackMessage(typed, 'Optional AI failed'),
      };
    } finally {
      if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
      request.signal?.removeEventListener('abort', onAbort);
    }
  }

  async *streamResponse(request: AIRequest): AsyncIterable<AIStreamEvent> {
    const modelId = request.modelId || this.defaultModelId;
    yield { type: 'start', provider: 'gemini', modelId };

    if (request.sources.length === 0 && request.stats.totalMatchingVisits === 0) {
      const emptyLocal = await localAssistantProvider.generateAnswer(request);
      yield { type: 'complete', response: emptyLocal };
      return;
    }

    if (!this.streamTransport) {
      // If non-streaming transport exists, use it cleanly; otherwise fall back to local stream
      if (this.transport) {
        const res = await this.generateResponse(request);
        yield { type: 'delta', text: res.answer, accumulatedText: res.answer };
        yield { type: 'complete', response: res };
        return;
      }
      const reason = toFriendlyFallbackMessage(
        new AIProviderError('unconfigured', 'No proxy stream transport configured'),
        'Optional AI unavailable'
      );
      yield { type: 'fallback', reason };
      const localBaseline = await localAssistantProvider.generateAnswer(request);
      yield { type: 'delta', text: localBaseline.answer, accumulatedText: localBaseline.answer };
      yield {
        type: 'complete',
        response: {
          ...localBaseline,
          fallbackUsed: true,
          fallbackReason: reason,
        },
      };
      return;
    }

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onAbort, { once: true });
    const timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const payload = this.buildPayload(request, modelId);
      let accumulated = '';
      let finalPayload: unknown = null;
      let retriesUsed = 0;
      let resolvedModel = modelId;
      let tokenUsage: AIResponse['tokenUsage'];
      let sawResult = false;

      for await (const evt of this.streamTransport(payload, controller.signal)) {
        if (request.signal?.aborted) {
          yield { type: 'error', code: 'cancelled', message: 'Request cancelled.' };
          return;
        }

        if (evt.type === 'delta') {
          accumulated += evt.text;
          yield { type: 'delta', text: evt.text, accumulatedText: accumulated };
        } else if (evt.type === 'validation_retry') {
          accumulated = '';
          retriesUsed = Math.max(retriesUsed, evt.attempt);
          yield {
            type: 'validation_retry',
            attempt: evt.attempt,
            maxRetries: evt.maxRetries,
            reason: evt.reason,
          };
        } else if (evt.type === 'result') {
          finalPayload = evt.payload;
          if (typeof evt.retriesUsed === 'number') retriesUsed = evt.retriesUsed;
          if (evt.modelUsed) resolvedModel = evt.modelUsed;
          if (evt.tokenUsage) tokenUsage = evt.tokenUsage;
          sawResult = true;
        } else if (evt.type === 'error') {
          throw new AIProviderError(evt.code, evt.message);
        }
      }

      const localBaseline = await localAssistantProvider.generateAnswer(request);
      const rawCandidate = sawResult ? finalPayload : accumulated;
      const validated = validateStructuredAssistantOutput(rawCandidate, request.sources);

      if (!validated.ok) {
        // Exactly one automatic correction retry if not already retried
        if (this.transport && retriesUsed < this.maxValidationRetries) {
          yield {
            type: 'validation_retry',
            attempt: retriesUsed + 1,
            maxRetries: this.maxValidationRetries,
            reason: validated.reason,
          };
          const retryPayload = this.buildPayload(request, modelId, {
            attempt: retriesUsed + 1,
            maxRetries: this.maxValidationRetries,
            previousReason: validated.reason,
            issues: validated.issues,
            previousRawPreview:
              typeof rawCandidate === 'string'
                ? rawCandidate.slice(0, 240)
                : JSON.stringify(rawCandidate ?? '').slice(0, 240),
          });
          const retryRaw = await this.transport(retryPayload, controller.signal);
          const unwrapped =
            retryRaw &&
            typeof retryRaw === 'object' &&
            'data' in retryRaw &&
            'ok' in retryRaw &&
            (retryRaw as { ok?: unknown }).ok === true
              ? (retryRaw as { data: unknown }).data
              : retryRaw;
          const retryValidated = validateStructuredAssistantOutput(unwrapped, request.sources);
          if (retryValidated.ok) {
            yield {
              type: 'complete',
              response: buildVerifiedResponse(retryValidated.data, localBaseline, request, {
                modelUsed: resolvedModel,
                streamingUsed: true,
                validationRetries: retriesUsed + 1,
                tokenUsage,
              }),
            };
            return;
          }
          retriesUsed += 1;
        }

        const reason = `Optional AI output rejected (${validated.reason}); fell back to local answer.`;
        yield { type: 'fallback', reason };
        yield {
          type: 'complete',
          response: {
            ...localBaseline,
            providerUsed: 'local',
            modeUsed: 'local',
            validationRetries: retriesUsed,
            fallbackUsed: true,
            fallbackReason: reason,
          },
        };
        return;
      }

      yield {
        type: 'complete',
        response: buildVerifiedResponse(validated.data, localBaseline, request, {
          modelUsed: resolvedModel,
          streamingUsed: true,
          validationRetries: retriesUsed,
          tokenUsage,
        }),
      };
    } catch (err) {
      const typed = normalizeError(err);
      if (typed.code === 'cancelled' && request.signal?.aborted) {
        yield { type: 'error', code: 'cancelled', message: 'Request cancelled.' };
        return;
      }
      const reason = toFriendlyFallbackMessage(typed, 'Optional AI streaming failed');
      yield { type: 'fallback', reason };
      const localBaseline = await localAssistantProvider.generateAnswer(request);
      yield {
        type: 'complete',
        response: {
          ...localBaseline,
          providerUsed: 'local',
          modeUsed: 'local',
          fallbackUsed: true,
          fallbackReason: reason,
        },
      };
    } finally {
      clearTimeout(timeoutHandle);
      request.signal?.removeEventListener('abort', onAbort);
    }
  }
}

export const defaultGeminiAssistantProvider = new GeminiAssistantProvider({
  transport: null,
  streamTransport: null,
});
