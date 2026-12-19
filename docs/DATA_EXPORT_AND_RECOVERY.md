# Data Export, Backup & Recovery Guide

LifeTabs stores all user data locally in your browser (`LifeTabsDB` IndexedDB v9 + `chrome.storage.local`). Because there is no remote cloud sync, **Settings -> Export & Backup** is your primary portability and recovery mechanism.

## 1. Full Archive Export (`Export Full Backup (JSON)`)
Available in **Options / Settings -> Data & Storage**:
- Exports a structured JSON archive (`version: "1.0.0"`) containing:
  - `settings` & `assistantSettings` (note: optional external cloud mode stays local-first by default)
  - `visits`, `domains`, `sessions`, `topics`, `categoryOverrides`, `topicOverrides`
  - `savedMemories`, `memoryNotes`, `memoryTags`, `memoryTagRelations`, `memoryCollections`
  - `discoveries`, `discoveryFeedback`, `discoveryPreferences`
  - `conversations`, `conversationMessages`
- Scoped **My Memory** export/import is also available inside the **My Memory** tab when you only want to back up or move saved bookmarks, notes, tags, and collections.

## 2. Restoring a Full Backup (`Merge` vs `Replace`)
In **Options / Settings -> Restore Backup**:
1. Upload a `.json` backup archive created by LifeTabs.
2. LifeTabs validates the archive using `LifeTabsBackupArchiveSchema` and displays a **Validation Preview**:
   - Archive format version, export timestamp, and valid vs invalid status
   - Record counts (`visits`, `domains`, `savedMemories`, `memoryNotes`, `memoryTags`, `memoryCollections`, `conversations`)
   - Count of omitted unsafe or non-HTTP(S) records (`skippedUnsafeCount`)
   - Warnings (such as unsupported non-HTTP links stripped automatically)
3. Choose a restore mode:
   - **Merge (Recommended for combining devices/sessions)**:
     - Preserves existing history, memories, notes, tags, collections, and conversations.
     - Deduplicates visits by `&visitKey` and memories by `&normalizedUrl`.
     - Merges custom domain/topic overrides, collection names, and tag relations cleanly without creating duplicate records.
   - **Replace (Clean slate restore)**:
     - Atomically clears user tables and replaces them with the validated archive contents.
     - Re-seeds base categories and default `Personal Library` collection automatically.
4. Both modes automatically rebuild `dailyStats` and `domains` aggregates so **Today**, **My Memory**, **My Universe**, **My Journey**, **Discover**, and **LifeTabs AI** reflect restored records immediately.

## 3. Privacy Safeguards During Import
- Every URL in `visits` and `savedMemories` is checked with `isSafeHttpUrl()` (`http:` / `https:` only) and re-processed through `processAndFilterUrl()` so credentials, fragments, tracking params, and sensitive tokens are never written back un-sanitized.
- Excluded domains and sensitive URLs/paths are dropped cleanly and counted in `skippedUnsafeCount`.
