# LifeTabs AI Privacy Controls

LifeTabs remains **local-first and offline by default**.

## Default Behaviour

- `cloudAiEnabled`: `false`
- `mode`: `'local'`
- `provider`: `'local'`
- `includeUrls`: `false` (domain names only unless explicitly opted in)
- `includeNotes`: `false` (personal memory notes excluded unless explicitly opted in)
- `includePinnedMemories`: `false` (pinned memories excluded unless explicitly opted in)
- `excludeSensitiveAndExcludedDomains`: always `true` (enforced, cannot be disabled)

## Data Minimization Before Any Cloud Request

When a user explicitly opts in to Gemini Flash via the backend proxy:

1. **No full history upload**: Only the top relevant records retrieved for the current question are serialized (capped by `maxContextRecords`, max 15).
2. **No incognito or excluded domains**: Incognito activity is never collected, and excluded/sensitive domains are stripped before payload construction.
3. **Opt-in protections**:
   - Full page URLs are stripped unless `includeUrls` is enabled.
   - Personal My Memory note snippets are stripped unless `includeNotes` is enabled.
   - Pinned memories are stripped unless `includePinnedMemories` is enabled.
4. **Prompt-injection sanitization**: Untrusted titles, notes, and model text are stripped of control characters, HTML tags, code fences, and instruction-override phrases.
5. **Clear UI disclosure**: The LifeTabs AI composer displays an explicit notice stating whether the next request will use **Gemini via the server proxy** (including which opt-in categories are enabled) or **Local Assistant (offline)**.
6. **Zero storage on Gemini**: The server proxy always passes `store: false` to `ai.interactions.create`.
7. **Privacy-safe diagnostics**: Validation failure logs on the server record only `modelId`, `retriesUsed`, and the schema error reason — never URLs, page titles, notes, or user questions.
