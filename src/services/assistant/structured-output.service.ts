import { z } from 'zod';
import {
  sanitizeUntrustedAssistantText,
  type AssistantSourceReference,
} from './ai-provider.interface';

export const StructuredAssistantStatusSchema = z.enum([
  'success',
  'insufficient_evidence',
  'error',
]);

export type StructuredAssistantStatus = z.infer<typeof StructuredAssistantStatusSchema>;

/**
 * Strict, shared runtime schema enforced on every Gemini response (server proxy & client).
 * Rejects arbitrary additional properties via `.strict()`.
 * Source IDs in `sources` are strictly allowlisted against retrieved IndexedDB records;
 * titles and URLs are always resolved locally, never from model output.
 */
export const StructuredAssistantResponseSchema = z
  .object({
    status: StructuredAssistantStatusSchema,
    answer: z.string().min(1).max(3500),
    insights: z.array(z.string().min(1).max(280)).max(5),
    suggestedActions: z.array(z.string().min(1).max(160)).max(4),
    sources: z.array(z.string().min(1).max(160)).max(25),
  })
  .strict();

export type StructuredAssistantResponse = z.infer<typeof StructuredAssistantResponseSchema>;

/**
 * Standard lowercase JSON Schema sent to Gemini Interactions API `response_format`.
 * Matches `StructuredAssistantResponseSchema` 1:1 with `additionalProperties: false`.
 */
export const STRUCTURED_ASSISTANT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    status: {
      type: 'string',
      enum: ['success', 'insufficient_evidence', 'error'],
      description: 'Outcome classification for the user question.',
    },
    answer: {
      type: 'string',
      description: 'Clear, grounded user-facing response citing only supplied records.',
    },
    insights: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 5 concise, factual takeaway bullets grounded in the supplied data.',
    },
    suggestedActions: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 4 concrete follow-up questions or next actions grounded in these records.',
    },
    sources: {
      type: 'array',
      items: { type: 'string' },
      description: 'Exact sourceId values from the provided records that support the answer.',
    },
  },
  required: ['status', 'answer', 'insights', 'suggestedActions', 'sources'],
  additionalProperties: false,
} as const;

/**
 * Safely parses JSON from raw model text, rejecting empty or malformed output.
 * Extracts fenced JSON blocks only when valid JSON is enclosed.
 */
export function extractJsonFromModelText(
  raw: string
): { ok: true; value: unknown } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: 'Model returned an empty response.' };
  }

  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    // Fall through to optional fenced block check
  }

  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced?.[1]) {
    try {
      return { ok: true, value: JSON.parse(fenced[1].trim()) };
    } catch {
      return { ok: false, reason: 'Response contained malformed JSON inside markdown fence.' };
    }
  }

  return { ok: false, reason: 'Response was not valid JSON.' };
}

export interface ValidatedStructuredOutput {
  ok: true;
  data: StructuredAssistantResponse;
  strippedSourceIds: string[];
}

export interface InvalidStructuredOutput {
  ok: false;
  reason: string;
  issues: string[];
}

/**
 * Validates raw parsed JSON or JSON text against strict `StructuredAssistantResponseSchema`,
 * sanitizes all untrusted text fields, and verifies every cited source ID belongs to
 * the caller's retrieved IndexedDB record set (stripping unknown/hallucinated IDs).
 */
export function validateStructuredAssistantOutput(
  rawInput: unknown,
  allowedSources: AssistantSourceReference[]
): ValidatedStructuredOutput | InvalidStructuredOutput {
  let candidate: unknown = rawInput;
  if (typeof rawInput === 'string') {
    const extracted = extractJsonFromModelText(rawInput);
    if (!extracted.ok) {
      return { ok: false, reason: extracted.reason, issues: [extracted.reason] };
    }
    candidate = extracted.value;
  }

  if (candidate === null || candidate === undefined || typeof candidate !== 'object') {
    return {
      ok: false,
      reason: 'Response must be a JSON object.',
      issues: ['root: Expected a JSON object.'],
    };
  }

  const parsed = StructuredAssistantResponseSchema.safeParse(candidate);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (i) => `${i.path.join('.') || 'root'}: ${i.message}`
    );
    return {
      ok: false,
      reason: `Schema validation failed (${issues.slice(0, 3).join('; ')})`,
      issues,
    };
  }

  const allowedIds = new Set(allowedSources.map((s) => s.id));
  const verifiedSourceIds: string[] = [];
  const strippedSourceIds: string[] = [];
  for (const id of parsed.data.sources) {
    if (allowedIds.has(id)) {
      if (!verifiedSourceIds.includes(id)) verifiedSourceIds.push(id);
    } else {
      strippedSourceIds.push(id);
    }
  }

  const cleanedAnswer = sanitizeUntrustedAssistantText(parsed.data.answer, 3200);
  if (!cleanedAnswer) {
    return {
      ok: false,
      reason: 'Sanitized answer was empty.',
      issues: ['answer: Answer content cannot be empty after sanitization.'],
    };
  }

  return {
    ok: true,
    data: {
      status: parsed.data.status,
      answer: cleanedAnswer,
      insights: parsed.data.insights
        .map((h) => sanitizeUntrustedAssistantText(h, 240))
        .filter(Boolean)
        .slice(0, 5),
      suggestedActions: parsed.data.suggestedActions
        .map((q) => sanitizeUntrustedAssistantText(q, 140))
        .filter(Boolean)
        .slice(0, 4),
      sources: verifiedSourceIds,
    },
    strippedSourceIds,
  };
}

export interface ValidationRetryFeedback {
  attempt: number;
  maxRetries: number;
  previousReason: string;
  issues: string[];
  previousRawPreview: string;
}

export interface ValidationRetryResult<T> {
  ok: true;
  value: T;
  retriesUsed: number;
  history: string[];
}

export interface ValidationRetryFailure {
  ok: false;
  reason: string;
  issues: string[];
  retriesUsed: number;
  history: string[];
}

/**
 * Runs a model call with exactly one automatic correction retry by default
 * when JSON parsing or Zod schema validation fails, passing concrete error
 * details back on retry.
 */
export async function executeWithValidationRetry<T>(options: {
  maxRetries?: number;
  invoke: (attempt: number, feedback?: ValidationRetryFeedback) => Promise<unknown>;
  validate: (rawOutput: unknown) => { ok: true; value: T } | { ok: false; reason: string; issues: string[] };
  onRetry?: (feedback: ValidationRetryFeedback) => void;
}): Promise<ValidationRetryResult<T> | ValidationRetryFailure> {
  const maxRetries = Math.max(0, Math.min(1, options.maxRetries ?? 1));
  const history: string[] = [];
  let lastFeedback: ValidationRetryFeedback | undefined;
  let lastReason = 'Validation failed.';
  let lastIssues: string[] = [];

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const raw = await options.invoke(attempt, lastFeedback);
    const checked = options.validate(raw);
    if (checked.ok) {
      return {
        ok: true,
        value: checked.value,
        retriesUsed: attempt,
        history,
      };
    }

    lastReason = checked.reason;
    lastIssues = checked.issues;
    history.push(`Attempt ${attempt + 1}: ${checked.reason}`);

    if (attempt < maxRetries) {
      const preview =
        typeof raw === 'string'
          ? raw.slice(0, 240)
          : (() => {
              try {
                return JSON.stringify(raw).slice(0, 240);
              } catch {
                return '[unserializable output]';
              }
            })();
      lastFeedback = {
        attempt: attempt + 1,
        maxRetries,
        previousReason: checked.reason,
        issues: checked.issues,
        previousRawPreview: preview,
      };
      options.onRetry?.(lastFeedback);
    }
  }

  return {
    ok: false,
    reason: lastReason,
    issues: lastIssues,
    retriesUsed: maxRetries,
    history,
  };
}
