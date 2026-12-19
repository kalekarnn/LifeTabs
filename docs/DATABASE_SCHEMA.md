# Database Schema (`LifeTabsDB`)

Managed by Dexie.js (IndexedDB) in `src/db/schema.ts`. Currently at **Schema Version 9**.

## Version History
- **Version 1**: Initial tables (`visits`, `domains`, `categories`, `topics`, `sessions`, `dailyStats`, `memories`, `achievements`, `syncState`, `settings`).
- **Version 2**: Added compound `[domain+visitTime]` index on `visits`.
- **Version 3 (Phase 2)**:
  - `visits`: `'++id, &visitKey, url, normalizedUrl, domain, visitTime, categoryId, *topicIds, sessionId, isExcluded, [domain+visitTime]'` with upgrade migration backfilling `visitKey` and `isExcluded`.
  - `domains`: `'id, &domain, categoryId, firstVisitedAt, lastVisitedAt, visitCount'`.
  - `syncState`: Tracks `lastSuccessfulSyncTimestamp`, `lastImportedDate`, `importRangeDays`, `syncStatus`, `checkpointTimestamp`, `totalProcessed`, `totalImported`, `initialImportComplete`, and `lastError`.
  - `sessions`: `'id, startTime, endTime, primaryCategory'`.
  - `dailyStats`: `'date, totalVisits, uniqueDomains'`.
- **Version 4 (Phase 3)**:
  - Added compound `[categoryId+visitTime]` index on `visits` to accelerate category-filtered activity pagination and date-window analytics.
- **Version 5 (Phase 4 — Local Intelligence)**:
  - Expanded seeded categories (`INITIAL_CATEGORIES`) to 15 categories (`Artificial Intelligence`, `Programming`, `Technology`, `Productivity`, `Business`, `Finance`, `Education`, `News`, `Entertainment`, `Shopping`, `Travel`, `Health & Fitness`, `Social Media`, `Lifestyle`, `Other`) via non-destructive `ensureSeededCategories()`.
  - Upgraded `topics`: `'id, &slug, name, categoryId, parentTopicId, visitCount, important, isCustom, firstSeenAt, lastSeenAt'`.
  - Added `categoryOverrides`, `topicOverrides`, `pageTopics`, and `intelligenceMetadata`.
- **Version 6 (Phase 5 — My Memory & Personal Knowledge Base)**:
  - Added `savedMemories` (`&normalizedUrl`), `memoryNotes` (`&memoryId`), `memoryTags` (`&normalizedName`), `memoryTagRelations`, and `memoryCollections` (seeded with `Personal Library`).
  - Upgrade migration automatically transfers legacy Phase 2 `memories` rows non-destructively into normalized v6 tables.
- **Version 7 (Phase 7 — My Journey)**:
  - Added `achievementDefinitions`, `userAchievements`, `journeyEvents`, `explorationDays`, `journeyMilestones`, and `journeyMetadata`.
- **Version 8 (Phase 8 — Discover)**:
  - Added `discoveries`, `discoveryFeedback`, `discoveryPreferences`, and `discoveryRunMetadata`.
- **Version 9 (Phase 9 — LifeTabs AI Personal Browsing Assistant)**:
  - Added `conversations`, `conversationMessages` (`[conversationId+createdAt]`), and `assistantSettings` (defaulting strictly to local offline mode).

## Phase 10 Data Integrity, Scaling & Backup Recovery
- **Indexed Keyset Cursor Aggregate Rebuild (`rebuildAllAggregatesFromVisits`)**: Replaces `offset()` paging with `db.visits.where('id').above(lastId).limit(1000)` to ensure `O(N)` aggregate reconstruction on 50,000+ stored visits.
- **Bulk Intelligence Persistence**: Batch intelligence runs write visit updates via `db.visits.bulkUpdate()` rather than per-row `update()` calls, keeping 10,000-visit runs fast and deterministic, while lazy dashboard-read catch-up bounds synchronous work (`maxVisits: 1000`) to avoid UI stalls.
- **Validated Full Archive Import (`src/services/backup/backup.service.ts`)**:
  - Exports/restores all user tables cleanly across `LifeTabsDB` v9 (`visits`, `domains`, `sessions`, `topics`, `categoryOverrides`, `topicOverrides`, `savedMemories`, `memoryNotes`, `memoryTags`, `memoryTagRelations`, `memoryCollections`, `discoveries`, `discoveryFeedback`, `discoveryPreferences`, `conversations`, `conversationMessages`, `assistantSettings`, `settings`).
  - Supports **Merge** (idempotent `visitKey`/`&normalizedUrl` deduplication and collection/tag remapping) and **Replace** (transactional wipe + clean restore + automatic rebuild of `dailyStats` and `domains`).
  - See `docs/DATA_EXPORT_AND_RECOVERY.md` for JSON archive specification and recovery procedures.
