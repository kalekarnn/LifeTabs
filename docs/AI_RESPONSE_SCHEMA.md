# LifeTabs AI Response Schema

All Gemini Flash responses used by LifeTabs follow a strict, shared runtime schema validated with **Zod** (`StructuredAssistantResponseSchema` in `src/services/assistant/structured-output.service.ts`) and matched 1:1 by the JSON Schema sent to the Gemini Interactions API `response_format`.

## Strict Schema Definition

```json
{
  "type": "object",
  "properties": {
    "status": {
      "type": "string",
      "enum": ["success", "insufficient_evidence", "error"]
    },
    "answer": { "type": "string" },
    "insights": { "type": "array", "items": { "type": "string" } },
    "suggestedActions": { "type": "array", "items": { "type": "string" } },
    "sources": { "type": "array", "items": { "type": "string" } }
  },
  "required": ["status", "answer", "insights", "suggestedActions", "sources"],
  "additionalProperties": false
}
```

- **No extra keys allowed**: Zod uses `.strict()` and Gemini receives `additionalProperties: false`.
- **Source verification**: Every entry in `sources` is checked against the exact allowlist of `sourceId` values retrieved from IndexedDB for the current query. Unknown or fabricated IDs are stripped. Page titles and URLs are always resolved from local records — never from model-generated text.
- **Sanitization**: All text fields (`answer`, `insights`, `suggestedActions`) pass through `sanitizeUntrustedAssistantText` before rendering or persisting.

## Streaming, Validation, and Retry Flow

1. **Real streaming**: `POST /api/assistant/stream` streams chunks from `ai.interactions.create({ stream: true, store: false, response_format })` over Server-Sent Events (SSE).
2. **Buffer before finalizing**: Both server and client buffer incoming chunks until the complete JSON payload arrives. Incomplete JSON fragments are never treated as final validated responses.
3. **Progressive preview**: While buffering, the UI extracts readable preview text from the streamed `"answer"` string and displays a live streaming indicator plus a **Stop** button (`AbortController`).
4. **Post-stream validation**: Once the stream finishes, the complete response is parsed and validated against `StructuredAssistantResponseSchema`.
5. **Single automatic correction retry**: If JSON parsing or schema validation fails on attempt 1, the proxy performs **exactly one** automatic retry including the concrete Zod error message and field issues alongside the original question and context. Auth, rate-limit, timeout, and cancellation errors are **not** retried.
6. **Failure handling**: If attempt 2 also fails, retrying stops, a privacy-safe diagnostic (model ID, retry count, error reason — never URLs, titles, notes, or user questions) is logged on the server, and the client falls back cleanly to the offline Local Assistant with a clear user notice so the user can retry manually.
