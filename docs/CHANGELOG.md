# Changelog

## 1.0.0 — Phase 10 Production Readiness, Security Audit & Launch Preparation
- **MV3 Permissions & Worker Hardening**:
  - Updated `public/manifest.json` and `package.json` to `1.0.0`, added `minimum_chrome_version: "116"` and strict MV3 `content_security_policy`, moved `history` to `optional_permissions`, replaced `tabs` + `webNavigation` with least-privilege `activeTab`, and added `<meta name="description">` to all HTML entry points.
  - Hardened `src/background/serviceWorker.ts`: registered both `onInstalled` and `onStartup`, added idempotent alarm creation, dynamically attached `chrome.history` listeners on `permissions.onAdded`/`onRemoved`, tightened IPC `runtime.onMessage` to strictly reject non-matching `sender.id`, and avoided test-import side effects under `import.meta.env.VITEST`.
  - Updated `vite.config.ts` and `vite.extension.config.ts` to use `import.meta.dirname` and explicit `sourcemap: false` for release builds.
- **Security & Privacy Hardening**:
  - Centralized `isSafeHttpUrl()` in `src/utils/url.ts` and gated all external `<a href>` links in `RecentActivityPanel`, `WebsiteDetailDrawer`, `MemoryDetailDrawer`, `AssistantSourceCard`, and `NewTabApp`.
  - Expanded `SENSITIVE_PARAM_PATTERNS` in `src/services/privacy/urlProcessor.ts` (`bearer`, `oauth_token`, `client_secret`, `private_key`, `otp`, `pin`, `ssn`, `csrf`, `xsrf`, `nonce`, `recovery_token`, `reset_token`, `magic_link`, `auth_token`).
- **Validated Full Backup Export & Restore**:
  - Created `src/services/backup/backup.service.ts` with Zod archive validation, dry-run validation summaries, unsafe URL/excluded-item sanitization, and transactional `merge` vs `replace` import with automatic aggregate rebuild.
  - Wired `validateBackupImport` & `importLocalData` across `BrowserDataProvider`, `ChromeBrowserDataProvider`, `PreviewBrowserDataProvider` (fixing `exportLocalData()` session array serialization), `useAppStore`, and `SettingsView`.
- **UI/Settings Bug Fixes & Accessibility**:
  - Fixed `NewTabApp` quiet mode to honor `settings.newTabEnabled` and synchronized the single AI privacy opt-in toggle across `settings.aiEnabled` and `assistantSettings.cloudAiEnabled`.
  - Fixed `ChromeBrowserDataProvider` to subscribe cleanly to runtime broadcasts, removed internal `"Phase 2"` / legacy permission labels from user-facing UI, added `Escape`/backdrop close to `AssistantSettingsModal` & `DiscoverSettingsModal`, added responsive `< lg` mobile navigation drawer to `DashboardApp`, added `role="img"` ARIA descriptions to `ActivityCharts`, and tightened `PopupApp` viewport bounds.
- **Scaling & Verification**:
  - Converted `rebuildAllAggregatesFromVisits()` to keyset cursor pagination (`where('id').above(lastId)`), switched intelligence batch visit updates to `db.visits.bulkUpdate()`, bounded lazy UI-snapshot intelligence catch-up (`maxVisits: 1000`), and added Phase 10 backup, migration, service worker, URL security, and 50,000-visit scale tests plus full release documentation.

## 0.9.0 — Phase 9 LifeTabs AI (Personal Browsing Assistant)
- Upgraded Dexie schema to Version 9 (`conversations`, `conversationMessages`, `assistantSettings`) with default-local assistant settings (`ensureSeededAssistantSettings`).
- Built modular Phase 9 assistant engine (`src/services/assistant/`): `entity-extraction.service.ts`, `intent-classifier.service.ts`, `query-planner.service.ts`, `query-understanding.service.ts`, `answer-ranking.service.ts`, `source-linking.service.ts`, `context-builder.service.ts`, `local-answer.service.ts`, `gemini-provider.service.ts`, `suggestions.service.ts`, `conversation.service.ts`, and `assistant.service.ts`.
- Implemented 100% offline `LocalAssistantProvider` (Mode A, mandatory default) supporting all 11 query intents, local-timezone date parsing, multi-turn follow-up resolution, verified source cards, structured analytical sections, and data-grounded suggested questions.
- Implemented disabled-by-default `GeminiAssistantProvider` abstraction (Mode B) with zero extension-bundled API keys, explicit opt-in consent & privacy controls (`includeNotes`, `includeUrls`, locked excluded/sensitive filtering), context minimization, prompt-injection sanitization, strict Zod + source-ID validation, and automatic fallback to `LocalAssistantProvider`.
- Built `AssistantView`, `ConversationList`, `AssistantMessageBubble`, `AssistantSourceCard`, and `AssistantSettingsModal`, plus Sidebar `LifeTabs AI` navigation and `SettingsView` assistant privacy controls.
- Updated `ChromeBrowserDataProvider`, `PreviewBrowserDataProvider` (full Phase 9 parity), `serviceWorker.ts`, `useAppStore.ts`, `exportLocalData` (`0.9.0`), and `clearLocalData`, and added Phase 9 unit, Dexie v9 integration, and 50,000-visit + 1,000-memory scaling tests.

## 0.8.0 — Phase 8 Discover (Personalized Discoveries & Weekly Intelligence)
- Upgraded Dexie schema to Version 8 (`discoveries`, `discoveryFeedback`, `discoveryPreferences`, `discoveryRunMetadata`) with seeded default preferences (`ensureSeededDiscoveryPreferences`).
- Built modular offline Discover engine (`src/services/discover/`): `trending-topics.service.ts`, `new-discoveries.service.ts`, `rediscovery.service.ts`, `connected-interests.service.ts`, `discovery-feedback.service.ts`, `discovery-ranking.service.ts`, `discovery-generator.service.ts`, `discovery-scheduler.service.ts`, and `discover.service.ts`.
- Generated structured, evidence-backed discoveries across 11 discovery types and 6 sections (`Today's Discoveries`, `Trending Topics`, `New Interests & Explorations`, `Rediscover`, `Connected Interests`, `Weekly & Monthly Highlights`) with minimum-evidence thresholds and insufficient-data suppression.
- Built navigable `WeeklyReportCard` and `MonthlyReportCard` intelligence reports (up to 12 prior periods) featuring overview stats, period-over-period deltas, top topics, rising topics, new discoveries, category shifts, saved memory counts, and suggested next explorations.
- Added editorial `DiscoverView`, specialized discovery cards, expandable `DiscoveryEvidencePanel`, inline `DiscoveryFeedbackControls` (`More like this`, `Less like this`, `Hide category`, `Exclude domain`, `Dismiss`), and `DiscoverSettingsModal` plus `SettingsView` Discover Preferences controls.
- Integrated Discover retention pruning (`pruneExpiredDiscoveriesInDB`), `onVisitRemoved` cache invalidation, MV3 `lifetabs_discover_refresh` background alarm, `PreviewBrowserDataProvider` parity, and Phase 8 unit, Dexie v8 integration, and 10,000-visit scaling tests.

## 0.7.0 — Phase 7 My Journey (Gamification & Digital Growth)
- Upgraded Dexie schema to Version 7 (`achievementDefinitions`, `userAchievements`, `journeyEvents`, `explorationDays`, `journeyMilestones`, `journeyMetadata`) and tagged imported vs live visits (`Visit.isImported`).
- Built modular local Journey services (`src/services/journey/`): `streak.service.ts`, `achievement-rules.service.ts`, `achievement.service.ts`, `milestone.service.ts`, `journey-timeline.service.ts`, `journey-analytics.service.ts`, and `journey.service.ts`.
- Implemented non-manipulative local-timezone qualifying exploration streaks and `0–4` Exploration Calendar heatmap with day-level topic/category/memory breakdowns and visual distinction between pre-collection dates and inactive days.
- Added 18 idempotent achievements across `Discovery`, `Learning`, `Diversity`, `Memory`, and `Consistency`, plus subtle non-blocking `AchievementUnlockBanner` acknowledgement.
- Built Personal Milestones, filterable Exploration Timeline, Recharts Topic Discovery & Exploration Growth chart, navigable Weekly & Monthly summaries with prior-period comparisons, and data-grounded Exploration Reflections with insufficient-data guards.
- Added Journey privacy controls in both `MyJourneyView` and `SettingsView` (`Pause Journey`, `Achievement Unlock Notifications`, `Include Imported History in Journey`, `Include Imported History in Streaks`, and non-destructive `Reset Journey Statistics`), full `PreviewBrowserDataProvider` parity, and Phase 7 Vitest + 50,000-visit scaling suites.

## 0.6.0 — Phase 6 My Universe (Interactive Visual Knowledge Graph)
- Built modular local graph engine (`src/services/universe/`): `universe-graph.service.ts`, `universe-filter.service.ts`, `universe-ranking.service.ts`, `universe-layout.service.ts`, and `universe-interaction.service.ts`.
- Transforms IndexedDB (`db.visits`, `db.topics`, `db.domains`, `db.categories`, `db.categoryOverrides`, and Phase 5 `db.savedMemories`/`memoryNotes`/`memoryTags`) into deduplicated nodes (`category`, `topic`, `subtopic`, `domain`, `page`, `memory`) and weighted evidence-backed edges (`category_contains_topic`, `topic_relates_to_topic`, `topic_belongs_to_page`, `page_belongs_to_domain`, `page_saved_as_memory`, `domain_belongs_to_category`).
- Implemented D3.js (`d3-force`, `d3-zoom`, `d3-drag`) 2D SVG knowledge graph (`UniverseCanvas`, `UniverseNode`, `UniverseEdge`, `UniverseLegend`) with cluster radial gravity, zoom-aware label culling, drag-vs-click disambiguation, hover highlight/dimming, reduced-motion static settle, and clean simulation teardown.
- Built `UniversePage`, `UniverseSearch` (keyboard-accessible entity search + camera centering), `UniverseControls` (date presets/custom range, node type toggles, category chips, activity focus, min-visit/topic/strength/max-node thresholds), `UniverseDetailPanel` (Recharts mini activity trend, connections, Focus Mode neighborhood isolation, and links to `MemoryDetailDrawer` / `WebsiteDetailDrawer`), and `UniverseAccessibleList` (non-visual table/cluster directory).
- Added Preview mode graph support (`PreviewBrowserDataProvider`) and Phase 6 unit, integration, and 100/300/500/1,000-node scaling benchmarks.

## 0.5.0 — Phase 5 My Memory & Personal Knowledge Base
- Upgraded Dexie schema to Version 6 (`savedMemories`, `memoryNotes`, `memoryTags`, `memoryTagRelations`, `memoryCollections`) with automatic non-destructive migration from legacy Phase 2 `memories` and seeded `Personal Library` collection.
- Built modular Phase 5 memory services (`src/services/memory/`): deduplicated memory CRUD (`&normalizedUrl`), pinning, unsaving/permanent delete (retaining browsing history), personal notes, custom tag autocomplete/rename+merge/safe deletion, collections, and Zod-validated JSON memory export/import.
- Implemented single-pass indexed cursor search (`queryMemoriesFromDB`) with LRU result caching, multi-field relevance ranking (`title`, `domain`, `url`, `topic`, `category`, `tag`, `note`), quick filters, multi-facet filtering, and pagination.
- Added offline weighted Related Memories scoring with explicit similarity reasons and deterministic Rediscovery shelves (`Frequently Revisited`, `Recently Revisited`, `Forgotten Gems`, `Continue Exploring`).
- Built `MyMemoryView`, `MemoryDetailDrawer`, `TagManagerModal`, and `SiteFavicon` with graceful domain fallback, inline deletion confirmation, safe external tab navigation, Today feed `"Save to Memory"` actions, and New Tab memory search integration.
- Added full Preview mode sample data (`PreviewBrowserDataProvider`) and Phase 5 unit/integration/scale tests verified across 50,000 visits and 1,000 saved memories.

## 0.4.0 — Phase 4 Local Intelligence & Smart Categorization
- Upgraded Dexie schema to Version 5 (`categoryOverrides`, `topicOverrides`, `pageTopics`, `intelligenceMetadata`, upgraded `topics`) and expanded categories to 15 with non-destructive seeding.
- Built 100% offline `IntelligenceProvider` / `LocalRuleBasedProvider` (`src/services/intelligence/`) with zero network or external AI dependencies.
- Added multi-signal explainable categorization (`domain-rules`, `keyword-classifier`, `confidence`, `categorization`) supporting multi-purpose domain refinement, secondary categories, and manual overrides.
- Added canonical topic extraction and normalization (`topic-normalization`, `topic-extraction`) with synonym deduplication, generic stopword filtering, parent topic hierarchies, and custom topic overrides.
- Built `interest-analysis` and checkpointed `intelligence-orchestrator` detecting recurring, emerging, and conservative declining interests, exploration breadth (Shannon entropy), revisit patterns, and co-occurring topic relationships.
- Added `InsightsAndInterestsSection` (Top Topics clickable bar chart, Topic Activity timeline, Emerging & Recurring Interests with important star toggle, Related Topics, Discovered Topics, Revisit Patterns) and `ClassificationReviewModal` for reviewing and correcting categorizations, exclusions, and topics.
- Extended `WebsiteDetailDrawer`, `InsightsPanel`, `RecentActivityPanel`, `BrowserDataProvider`, and `useAppStore` with Phase 4 topic filtering and feedback persistence.
- Added Phase 4 unit, Dexie v5 integration, and 10,000-visit scaling tests.

## 0.3.0 — Phase 3 Dashboard Analytics and Data Visualization
- Upgraded Dexie schema to Version 4 adding `[categoryId+visitTime]` compound index on `visits`.
- Implemented modular Phase 3 analytics services (`analytics.service`, `daily-stats.service`, `domain-analytics.service`, `category-analytics.service`, `timeline.service`, `comparison.service`, `insights.service`).
- Added global date range presets (`Today`, `Yesterday`, `7D`, `30D`, `90D`, `All`, `Custom`) with local timezone boundary calculation and safe previous-period comparisons.
- Built 6 Daily Overview metric cards (`Total Visits`, `Unique Websites`, `Most Visited Domain`, `Most Explored Category`, `New Domains Discovered`, `Browsing Sessions`).
- Built interactive Recharts hourly/daily activity timeline and clickable Category Breakdown donut chart.
- Added sortable `TopWebsitesPanel`, slide-over `WebsiteDetailDrawer` with manual domain reclassification, paginated `RecentActivityPanel` with visit inspection, and all empty/loading/error states.
- Added Phase 3 unit and 10,000-visit IndexedDB integration tests.

## 0.2.0 — Phase 2 Chrome History Integration
- Upgraded Dexie schema to Version 3 with `&visitKey` deduplication index, `&domain` index, and durable `syncState` checkpoints.
- Added `urlProcessor` for URL normalization, credential/tracking/sensitive parameter stripping, and domain exclusion rules.
- Added `historySyncService` with paginated `chrome.history.search` / `getVisits` import, retry handling, cancellation, incremental `onVisited`, and `onVisitRemoved` deletion reconciliation.
- Added `domainService`, `sessionService` (30-minute gap), `dailyStatsService`, and `retentionService` (batched cleanup preserving pinned memories).
- Wired `HistoryOnboarding` UI with Chrome permission check/request, 7–365 day period selector, consent gate, live progress bar, and cancel button.
- Connected Today Dashboard, TopBar collection status, and Popup to real IndexedDB data and background update broadcasts.
- Added unit and 10,000-record Dexie integration tests using `vitest` and `fake-indexeddb`.

## 0.1.0 — Phase 1 Foundation
- Configured Manifest V3, multi-entry Vite build, `BrowserDataProvider` abstraction, Dexie IndexedDB schema, Today dashboard, Popup, New Tab, and Settings shell.
