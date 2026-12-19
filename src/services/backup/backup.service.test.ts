import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DEFAULT_SETTINGS, ensureSeededCategories } from '../../db/schema';
import { PreviewBrowserDataProvider } from '../browser/PreviewBrowserDataProvider';
import {
  importLifeTabsBackupToDB,
  parseAndNormalizeBackup,
  validateLifeTabsBackup,
} from './backup.service';

describe('LifeTabs Backup Validation & Restore Service', () => {
  beforeEach(async () => {
    await db.visits.clear();
    await db.domains.clear();
    await db.sessions.clear();
    await db.dailyStats.clear();
    await db.topics.clear();
    await db.savedMemories.clear();
    await db.memoryNotes.clear();
    await db.memoryTags.clear();
    await db.memoryTagRelations.clear();
    await db.memoryCollections.clear();
    await db.conversations.clear();
    await db.conversationMessages.clear();
    await db.discoveries.clear();
    await ensureSeededCategories();
  });

  it('rejects malformed JSON and unrecognized objects without touching IndexedDB', async () => {
    await db.visits.add({
      visitKey: 'existing-1',
      url: 'https://react.dev/learn',
      normalizedUrl: 'https://react.dev/learn',
      domain: 'react.dev',
      title: 'React Learn',
      visitTime: Date.now(),
      transitionType: 'link',
      categoryId: 'programming',
      topicIds: [],
      isExcluded: false,
    });

    const malformed = validateLifeTabsBackup('{broken json');
    expect(malformed.valid).toBe(false);
    expect(malformed.errors[0]).toMatch(/Invalid JSON/i);

    const unrecognized = validateLifeTabsBackup(JSON.stringify({ hello: 'world' }));
    expect(unrecognized.valid).toBe(false);
    expect(unrecognized.errors[0]).toMatch(/Unrecognized archive format/i);

    await expect(importLifeTabsBackupToDB('{broken', 'replace')).rejects.toThrow();
    expect(await db.visits.count()).toBe(1);
  });

  it('filters out unsafe URL protocols and excluded/sensitive domains during validation and restore', async () => {
    const archive = JSON.stringify({
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      settings: {
        ...DEFAULT_SETTINGS,
        excludedDomains: ['secret.corp'],
      },
      visits: [
        {
          visitKey: 'v-xss',
          url: 'javascript:alert(1)',
          title: 'Malicious',
          visitTime: Date.now() - 1000,
        },
        {
          visitKey: 'v-excluded',
          url: 'https://mail.secret.corp/inbox',
          title: 'Secret',
          visitTime: Date.now() - 2000,
        },
        {
          visitKey: 'v-ok',
          url: 'https://www.typescriptlang.org/docs?utm_source=test',
          title: 'TypeScript Docs',
          visitTime: Date.now() - 3000,
          categoryId: 'programming',
        },
      ],
      savedMemories: [
        {
          id: 'm-bad',
          url: 'data:text/html,<script>alert(1)</script>',
          titleSnapshot: 'Bad memory',
        },
        {
          id: 'm-ok',
          url: 'https://typescriptlang.org/docs',
          titleSnapshot: 'TypeScript Docs',
          isPinned: true,
        },
      ],
      memoryNotes: [
        {
          id: 'n-ok',
          memoryId: 'm-ok',
          content: 'Key handbook sections.',
        },
      ],
    });

    const parsed = parseAndNormalizeBackup(archive);
    expect(parsed.validation.valid).toBe(true);
    expect(parsed.validation.skippedUnsafeCount).toBe(3);
    expect(parsed.validation.summary.visits).toBe(1);
    expect(parsed.validation.summary.savedMemories).toBe(1);

    const { result } = await importLifeTabsBackupToDB(archive, 'replace');
    expect(result.importedVisits).toBe(1);
    expect(result.importedMemories).toBe(1);
    expect(result.importedNotes).toBe(1);
    expect(result.skippedUnsafeCount).toBe(3);

    const storedVisits = await db.visits.toArray();
    expect(storedVisits).toHaveLength(1);
    expect(storedVisits[0].normalizedUrl).toBe('https://typescriptlang.org/docs');
  });

  it('supports deduplicated merge and destructive replace modes', async () => {
    const now = Date.now();
    await db.visits.add({
      visitKey: 'v-old',
      url: 'https://vite.dev/guide',
      normalizedUrl: 'https://vite.dev/guide',
      domain: 'vite.dev',
      title: 'Vite Guide',
      visitTime: now - 10_000,
      transitionType: 'link',
      categoryId: 'programming',
      topicIds: [],
      isExcluded: false,
    });

    const payload = JSON.stringify({
      version: '1.0.0',
      visits: [
        {
          visitKey: 'v-old',
          url: 'https://vite.dev/guide',
          normalizedUrl: 'https://vite.dev/guide',
          domain: 'vite.dev',
          title: 'Vite Guide',
          visitTime: now - 10_000,
          categoryId: 'programming',
        },
        {
          visitKey: 'v-new',
          url: 'https://dexie.org/docs',
          normalizedUrl: 'https://dexie.org/docs',
          domain: 'dexie.org',
          title: 'Dexie Docs',
          visitTime: now - 5_000,
          categoryId: 'programming',
        },
      ],
      savedMemories: [
        {
          id: 'm1',
          url: 'https://dexie.org/docs',
          titleSnapshot: 'Dexie Docs',
          isPinned: true,
        },
      ],
    });

    const merged = await importLifeTabsBackupToDB(payload, 'merge');
    expect(merged.result.importedVisits).toBe(1);
    expect(await db.visits.count()).toBe(2);
    expect(await db.savedMemories.count()).toBe(1);

    const replaced = await importLifeTabsBackupToDB(
      JSON.stringify({
        version: '1.0.0',
        visits: [
          {
            visitKey: 'v-fresh',
            url: 'https://react.dev',
            title: 'React',
            visitTime: now,
          },
        ],
      }),
      'replace'
    );
    expect(replaced.result.importedVisits).toBe(1);
    expect(await db.visits.count()).toBe(1);
    expect(await db.savedMemories.count()).toBe(0);
  });

  it('supports export -> validate -> restore parity in PreviewBrowserDataProvider', async () => {
    const preview = new PreviewBrowserDataProvider();
    const exported = await preview.exportLocalData();
    const validation = await preview.validateBackupImport(exported);
    expect(validation.valid).toBe(true);
    expect(validation.version).toBe('1.0.0');
    expect(validation.summary.visits).toBeGreaterThan(10);

    await preview.clearLocalData();
    const clearedSnap = await preview.getDashboardSnapshot({ preset: '30d' });
    expect(clearedSnap.totalVisits).toBe(0);

    const imported = await preview.importLocalData(exported, 'replace');
    expect(imported.importedVisits).toBeGreaterThan(10);

    const restoredSnap = await preview.getDashboardSnapshot({ preset: '30d' });
    expect(restoredSnap.totalVisits).toBeGreaterThan(10);
  });
});
