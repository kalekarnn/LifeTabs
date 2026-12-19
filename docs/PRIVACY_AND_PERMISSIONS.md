# Privacy & Chrome Permissions

## Strict Privacy Guarantees
- No automatic history uploads, third-party analytics, crash telemetry, or hidden network beacons.
- No browsing data collection before explicit user consent and explicit Chrome optional `history` permission approval in Onboarding.
- No collection while paused or disabled.
- No incognito browsing access (`tab.incognito` ignored; Chrome `history` excludes incognito by design).
- No password, form input, screenshot, clipboard, or page DOM content collection.
- **Strict URL Sanitization & Safe Link Rendering**:
  - URL processing (`src/services/privacy/urlProcessor.ts`) strips embedded credentials, URL fragments, marketing/tracking query params (`utm_*`, `fbclid`, `gclid`, etc.), sensitive query parameters (`token`, `auth`, `password`, `api_key`, `jwt`, `bearer`, `oauth_token`, `client_secret`, `private_key`, `otp`, `pin`, `ssn`, `csrf`, `xsrf`, `nonce`, `recovery_token`, `reset_token`, `magic_link`, `auth_token`), and sensitive paths (`/login`, `/oauth`, `/checkout`, `/reset-password`, etc.).
  - Every UI external link (`RecentActivityPanel`, `WebsiteDetailDrawer`, `MemoryDetailDrawer`, `AssistantSourceCard`, `NewTabApp`) is gated via `isSafeHttpUrl()` allowing strictly `http:` and `https:` URLs with `rel="noopener noreferrer"`.
- **Backup Archive Sanitization**:
  - Restoring a JSON backup validates every record via Zod (`LifeTabsBackupArchiveSchema`), drops non-HTTP(S) or excluded records (`skippedUnsafeCount`), re-runs URL sanitization (`processAndFilterUrl`), and never trusts unvalidated HTML or script URLs.
- **Retention Isolation**:
  - Retention (`src/services/privacy/retentionService.ts`) prunes raw visits after 90 days (configurable) and daily aggregates after 365 days in 500-row batches while **never deleting pinned `savedMemories` or user notes**.

## Local Intelligence, Memory, Universe, Journey & Discover Guarantees
- **100% Offline Deterministic Execution**: Categorization, topic extraction, interest analysis, memory search & similarity, D3 knowledge graph construction, streak/achievement evaluation, discovery synthesis, and weekly/monthly reports execute locally inside Chrome IndexedDB with zero external AI calls or remote sync.
- **Strictly Neutral Topic Taxonomy**: Classification operates strictly within neutral subject areas (e.g., technology, programming, finance, education, travel, productivity) and avoids sensitive personal profiling.
- **Granular Exclusion & Non-Destructive Resets**: Users can exclude domains globally (`excludedDomains`) or from intelligence processing (`setDomainIntelligenceExcluded`), pause Journey or Discover, and reset Journey/Discover/Assistant state independently without erasing raw browsing history or saved memories.
- **Pre-Collection Historical Separation**: Imported Chrome history (`Visit.isImported = true`) is excluded from Journey streaks/achievements and Discover new-topic triggers by default unless explicitly opted in.

## LifeTabs AI Privacy & Security Guarantees
- **Offline-First Mandatory Default (`Mode A`)**: LifeTabs AI defaults to `LocalAssistantProvider` (`cloudAiEnabled: false`, `mode: 'local'`, `provider: 'local'`), answering all 11 query intents locally from IndexedDB. Single unified opt-in toggle in Assistant Settings & Privacy Settings keeps `settings.aiEnabled` and `assistantSettings.cloudAiEnabled` synchronized.
- **Explicit Opt-In & Zero Bundled API Keys (`Mode B`)**: Optional external AI synthesis is disabled by default, embeds zero API keys in the extension bundle, minimizes payloads (`maxContextRecords`), strips URLs (`includeUrls: false` by default) and personal notes (`includeNotes: false` by default), filters excluded/sensitive items, sanitizes prompt-injection patterns, validates output with Zod + source-ID whitelisting, and falls back to `LocalAssistantProvider` automatically on any error.

## Manifest V3 Permissions & Security Posture
| Permission / Policy | Scope & Purpose |
|---|---|
| `history` (`optional_permissions`) | Requested dynamically only when the user opts into history import/sync (`chrome.history.search` / `getVisits`, incremental `onVisited`, deletion `onVisitRemoved`). Can be revoked cleanly without breaking stored data views. |
| `activeTab` | Reads active tab URL/title solely when the user explicitly opens the Extension Popup (replaces broader `tabs` and `webNavigation` permissions). |
| `storage` | Persists local extension preferences, domain exclusions, consent status, and runtime flags in `chrome.storage.local` / `chrome.storage.session`. |
| `alarms` | Runs idempotent periodic background maintenance (`lifetabs_retention_cleanup`, `lifetabs_discover_refresh`). |
| `idle` | Detects browser idle/locked state so live capture status pauses accurately during inactivity. |
| `content_security_policy` | Strictly enforces `script-src 'self'; object-src 'self'` across all extension pages, forbidding inline scripts, `eval()`, and remote code execution. |
| Runtime IPC Validation | Service worker `onMessage` rejects messages where `sender?.id !== chrome.runtime.id`. |
| Source Maps | Production extension bundles (`vite build` and `vite.extension.config.ts`) emit with `sourcemap: false`. |
