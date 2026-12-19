# Gemini Flash Integration & Security Model

## Provider Architecture

LifeTabs separates AI provider logic from UI and business logic using the shared `AIProvider` interface (`src/services/assistant/ai-provider.interface.ts`):

- **`LocalAssistantProvider`** (`local-answer.service.ts`): Default, 100% offline deterministic assistant using IndexedDB records.
- **`GeminiAssistantProvider`** (`gemini-provider.service.ts`): Optional cloud synthesis provider implementing `generateResponse`, `streamResponse`, `AbortController` cancellation, typed `AIProviderError` normalization, `validationRetries`, and `tokenUsage` reporting.
- **Extensibility**: Additional providers (such as a future `local_llm` provider) can implement `AIProvider` without changing UI components.

Supported Gemini models (Interactions API `ai.interactions.create`, `store: false`):
- `gemini-helium` (Gemini Flash — default)
- `gemini-3.5-flash-lite` (Gemini Flash Lite)
- `gemini-4-hydrogen` (Gemini 4 Hydrogen)

## API Key Security & Backend Proxy

- **Never bundle API keys**: No Gemini API key is ever hardcoded, stored in Chrome Storage, displayed in the UI, or bundled in the Chrome Extension `dist/` output.
- **Server-side proxy (`server.ts`)**: All live Gemini calls run strictly through the backend Express proxy reading `process.env.GEMINI_API_KEY`:
  - `GET /api/assistant/health` — Reports whether `GEMINI_API_KEY` is configured on the server (never claims Gemini is verified until a live generation request succeeds).
  - `POST /api/assistant/generate` — Non-streaming structured generation with strict Zod validation and 1 automatic retry.
  - `POST /api/assistant/stream` — Real SSE streaming from `ai.interactions.create({ stream: true, store: false })` with post-stream validation and 1 automatic retry.
- **Safeguards enforced by `server.ts`**:
  - `64kb` JSON request body limit
  - Per-IP sliding-window rate limit (`20` requests / minute with `Retry-After`)
  - Origin validation (same-origin, localhost dev, or comma-separated `ALLOWED_EXTENSION_ORIGINS` env var; no wildcard `*`)
  - Strict Zod request body validation and model allowlist
  - Security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` on `/api/*`, `Cache-Control: no-store`)
  - Zero prompt/response persistence (`store: false`)

## Environment Configuration

Configure only in the server environment (never commit secrets):

- `GEMINI_API_KEY`: Required on the backend server to enable live Gemini calls.
- `ALLOWED_EXTENSION_ORIGINS`: Optional comma-separated list of permitted `chrome-extension://<id>` or `https://` origins for Chrome Web Store deployments pointing to a hosted backend proxy.
- Note: The standalone Chrome Extension package keeps cloud requests disabled / falls back to offline Local AI unless paired with a configured HTTPS backend proxy.

## Verification Status

- Do not treat Gemini as "connected" or "operational" solely from `GET /api/assistant/health`. Live verification requires an actual successful generation request with a valid server-side `GEMINI_API_KEY`.
