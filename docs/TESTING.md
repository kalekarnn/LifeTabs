# Testing Strategy

## Automated Unit, Integration, Security & Scale Tests (Vitest + fake-indexeddb)
Run sequentially via `npm test` (`vitest run --fileParallelism=false`):
- `src/utils/url.test.ts`: Trackable URL checks, `isSafeHttpUrl()` `http:`/`https:` scheme whitelist enforcement, domain extraction, tracking param removal, Zod exclusion validation, local date keys.
- `src/services/privacy/urlProcessor.test.ts`: Credential stripping, expanded sensitive query parameter filtering (`token`, `jwt`, `bearer`, `oauth_token`, `client_secret`, `private_key`, `otp`, `pin`, `ssn`, `csrf`, `magic_link`, etc.), sensitive path rejection, subdomain exclusions, title sanitization, deterministic visit keys.
- `src/services/categorization/localCategorizer.test.ts`: Domain and keyword classification across the 15 LifeTabs categories.
- `src/services/intelligence/categorization.service.test.ts`: Multi-signal categorization, multi-purpose domain refinement, calibrated confidence monotonicity, manual overrides, and intelligence exclusions.
- `src/services/intelligence/topic-extraction.service.test.ts`: Canonical topic extraction, parent hierarchies, alias deduplication, generic stopword filtering, and user topic overrides (`add`, `remove`, `rename`).
- `src/services/intelligence/intelligence-orchestrator.service.test.ts`: Recurring/emerging/conservative declining interest detection, co-occurring topic pairs, Dexie v5 checkpointed incremental processing & `AbortSignal` resume, override/exclusion persistence, and 10,000-visit bulk-update intelligence scaling.
- `src/services/analytics/sessionService.test.ts`: Deterministic 30-minute inactivity session grouping.
- `src/services/analytics/comparison.service.test.ts`: Local timezone date bounds (`today`, `yesterday`, `7d`, `30d`, `90d`, `all`, `custom`) and zero-division-safe period comparisons.
- `src/services/analytics/insights.service.test.ts`: Grounded structured insight types, `< 3` visit minimum threshold, and deduplication.
- `src/services/analytics/analytics.service.test.ts`: Real Dexie IndexedDB integration tests covering snapshot generation, manual domain reclassification propagation, domain detail queries, paginated filtered activity feeds, chunked aggregate rebuilds, and 10,000-visit query performance.
- `src/services/analytics/scale.test.ts`: Phase 10 `50,000`-visit scale benchmark verifying keyset cursor `rebuildAllAggregatesFromVisits()`, `buildDashboardSnapshotFromDB()`, and indexed `queryRecentActivityFromDB()` latency.
- `src/services/history/historySyncService.test.ts`: Real Dexie IndexedDB integration tests covering paginated import, retry handling, idempotent deduplication, pause/resume controls, incremental visits, deletion sync preserving pinned memories, batched retention cleanup, and 10,000 synthetic history records.
- `src/services/backup/backup.service.test.ts`: Phase 10 backup archive validation (rejecting malformed JSON, wrong formats, future schemas), unsafe `javascript:`/`data:` URL filtering & sensitive param stripping, `merge` vs `replace` Dexie v9 restoration, and `PreviewBrowserDataProvider` export->validate->restore parity.
- `src/db/migration.test.ts`: Dexie v1->v9 schema & seed verification (`INITIAL_CATEGORIES`, `DEFAULT_COLLECTION`, default local `assistantSettings`, `discoveryPreferences`) and non-destructive upgrade preservation.
- `src/background/serviceWorker.test.ts`: MV3 worker lifecycle (`onInstalled` + `onStartup`), idempotent alarm scheduling, dynamic optional `history` permission listener binding, and strict `sender.id === chrome.runtime.id` IPC rejection.
- `src/services/memory/memory.service.test.ts` & `memory-search.service.test.ts`: Phase 5 Dexie v6 persistence, relevance search, related memories, rediscovery, and 50,000-visit + 1,000-memory scaling.
- `src/services/universe/universe-graph.service.test.ts` & `universe-interaction.service.test.ts`: Phase 6 graph transformation, privacy filtering, search, Focus Mode, camera math, and 100–1,000-node layout benchmarks.
- `src/services/journey/streak.service.test.ts`, `achievement.service.test.ts`, `journey.service.test.ts`: Phase 7 streaks, 18 achievements, exploration calendar, non-destructive resets, and 50,000-visit benchmarks.
- `src/services/discover/discovery-generator.service.test.ts`, `discovery-ranking.service.test.ts`, `discover.service.test.ts`: Phase 8 discovery rules, feedback ranking, reports, and 10,000-visit scaling.
- `src/services/assistant/query-understanding.service.test.ts`, `ai-provider.interface.test.ts`, `assistant.service.test.ts`: Phase 9 11-intent NLP, prompt-injection & Zod verification, fallback guarantees, and 50,000-visit + 1,000-memory scaling.

## Type Checking, Linting & Release Build Verification
- `npm run lint`: Strict TypeScript validation (`tsc --noEmit`).
- `npm run build`: Builds the multi-entry extension UI (`index.html`, `dashboard.html`, `popup.html`, `options.html`, `newtab.html`) and standalone ES module MV3 `background.js` with `sourcemap: false`.

## Live Chrome Extension Verification (`NOT TESTED` in Headless Sandbox)
Unpacked loading inside Google Chrome (`chrome://extensions`), real `chrome.history` import/sync, live `chrome.permissions.request`, popup window rendering at `380×520`, and browser restart alarm continuity cannot execute inside the Linux Node build container and require manual validation on Chrome desktop prior to store submission (see `docs/RELEASE_CHECKLIST.md`).
