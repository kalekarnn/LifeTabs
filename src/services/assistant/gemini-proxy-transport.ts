import { AIProviderError, type AIProviderErrorCode } from './ai-provider.interface';
import {
  GeminiAssistantProvider,
  type MinimizedGeminiPayload,
  type OptionalAiStreamTransport,
  type OptionalAiTransport,
} from './gemini-provider.service';

export interface GeminiProxyClientConfig {
  /** Base origin for the server proxy (empty string uses same-origin `/api/assistant`). */
  baseUrl?: string;
  timeoutMs?: number;
}

export interface GeminiProxyHealthStatus {
  reachable: boolean;
  geminiConfigured: boolean;
  defaultModelId?: string;
  error?: string;
}

/**
 * Checks whether the server-side Gemini proxy is reachable and has GEMINI_API_KEY configured.
 * Note: This does NOT verify that an actual Gemini generation call succeeded — never display
 * Gemini as "connected/verified" based on health alone.
 */
export async function fetchGeminiProxyHealth(
  baseUrl?: string
): Promise<GeminiProxyHealthStatus> {
  if (typeof window !== 'undefined' && !/^https?:$/.test(window.location?.protocol ?? '') && !baseUrl) {
    return {
      reachable: false,
      geminiConfigured: false,
      error: 'Standalone Chrome Extension has no configured backend proxy URL.',
    };
  }
  try {
    const res = await fetch(buildEndpoint(baseUrl, '/api/assistant/health'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return {
        reachable: false,
        geminiConfigured: false,
        error: `Backend proxy returned HTTP ${res.status}.`,
      };
    }
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      geminiConfigured?: boolean;
      defaultModelId?: string;
    } | null;
    if (!body?.ok) {
      return {
        reachable: false,
        geminiConfigured: false,
        error: 'Unexpected response from backend proxy.',
      };
    }
    return {
      reachable: true,
      geminiConfigured: Boolean(body.geminiConfigured),
      defaultModelId: body.defaultModelId,
      ...(!body.geminiConfigured
        ? { error: 'Server GEMINI_API_KEY secret is not configured.' }
        : {}),
    };
  } catch {
    return {
      reachable: false,
      geminiConfigured: false,
      error: 'Backend proxy is unreachable.',
    };
  }
}

function mapHttpErrorCode(status: number, serverCode?: string): AIProviderErrorCode {
  if (serverCode === 'auth' || status === 401 || status === 403) return 'auth';
  if (serverCode === 'rate_limit' || status === 429) return 'rate_limit';
  if (serverCode === 'timeout' || status === 408 || status === 504) return 'timeout';
  if (serverCode === 'validation' || status === 400 || status === 422) return 'validation';
  if (serverCode === 'unconfigured' || status === 503) return 'unconfigured';
  if (status >= 500) return 'server';
  return 'network';
}

function buildEndpoint(baseUrl: string | undefined, path: string): string {
  const trimmed = (baseUrl ?? '').trim().replace(/\/+$/, '');
  return trimmed ? `${trimmed}${path}` : path;
}

/**
 * Browser-safe transport that calls ONLY the server-side Gemini proxy endpoints.
 * Zero API keys or `@google/genai` SDK code are ever imported or transmitted from the client.
 */
export function createGeminiProxyTransport(config?: GeminiProxyClientConfig): {
  transport: OptionalAiTransport;
  streamTransport: OptionalAiStreamTransport;
} {
  const generateUrl = buildEndpoint(config?.baseUrl, '/api/assistant/generate');
  const streamUrl = buildEndpoint(config?.baseUrl, '/api/assistant/stream');

  const transport: OptionalAiTransport = async (payload: MinimizedGeminiPayload, signal?: AbortSignal) => {
    const res = await fetch(generateUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'LifeTabs-Client',
      },
      body: JSON.stringify(payload),
      signal,
    });

    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      data?: unknown;
      error?: string;
      code?: string;
    } | null;

    if (!res.ok || !body?.ok) {
      throw new AIProviderError(
        mapHttpErrorCode(res.status, body?.code),
        body?.error || `Proxy request failed (${res.status}).`,
        { statusCode: res.status }
      );
    }

    return body.data;
  };

  const streamTransport: OptionalAiStreamTransport = async function* (
    payload: MinimizedGeminiPayload,
    signal?: AbortSignal
  ) {
    const res = await fetch(streamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'X-Requested-With': 'LifeTabs-Client',
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
      throw new AIProviderError(
        mapHttpErrorCode(res.status, errBody?.code),
        errBody?.error || `Proxy streaming failed (${res.status}).`,
        { statusCode: res.status }
      );
    }

    if (!res.body) {
      throw new AIProviderError('network', 'Streaming body unavailable from proxy.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const dataLines = frame
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (dataLines.length === 0) continue;
          const rawJson = dataLines.join('\n');
          if (!rawJson || rawJson === '[DONE]') continue;

          try {
            const parsed = JSON.parse(rawJson) as
              | { type: 'delta'; text: string }
              | { type: 'validation_retry'; attempt: number; maxRetries: number; reason: string }
              | {
                  type: 'result';
                  payload: unknown;
                  retriesUsed?: number;
                  modelUsed?: string;
                  tokenUsage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
                }
              | { type: 'error'; code: AIProviderErrorCode; message: string };
            yield parsed;
          } catch {
            // Skip malformed SSE keepalive frame
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  };

  return { transport, streamTransport };
}

/**
 * Resolves a runtime Gemini provider wired to the server-side proxy when running
 * in an environment with HTTP `/api/assistant` access (never bundling API keys).
 */
export function createProxyGeminiAssistantProvider(
  config?: GeminiProxyClientConfig
): GeminiAssistantProvider {
  const { transport, streamTransport } = createGeminiProxyTransport(config);
  return new GeminiAssistantProvider({
    transport,
    streamTransport,
    timeoutMs: config?.timeoutMs ?? 60_000,
    maxValidationRetries: 1,
  });
}
