import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, ensureSeededCategories, ensureSeededCollections } from '../../db/schema';
import { deleteMemoryNoteInDB, upsertMemoryNoteInDB } from './memory-notes.service';
import { invalidateMemorySearchCache } from './memory-search.service';
import {
  addTagToMemoryInDB,
  deleteUnusedTagInDB,
  listAllTagsFromDB,
  removeTagFromMemoryInDB,
  renameTagInDB,
} from './memory-tags.service';
import {
  assignMemoryCollectionInDB,
  createCollectionInDB,
  deleteMemoryPermanentlyInDB,
  exportMemoriesJsonFromDB,
  importMemoriesJsonToDB,
  listCollectionsFromDB,
  saveMemoryInDB,
  togglePinMemoryInDB,
  unsaveMemoryInDB,
} from './memory.service';

async function clearMemoryAndVisitTables() {
  await db.transaction(
    'rw',
    [
      db.visits,
      db.domains,
      db.categories,
      db.topics,
      db.memories,
      db.savedMemories,
      db.memoryNotes,
      db.memoryTags,
      db.memoryTagRelations,
      db.memoryCollections,
    ],
    async () => {
      await db.visits.clear();
      await db.domains.clear();
      await db.categories.clear();
      await db.topics.clear();
      await db.memories.clear();
      await db.savedMemories.clear();
      await db.memoryNotes.clear();
      await db.memoryTags.clear();
      await db.memoryTagRelations.clear();
      await db.memoryCollections.clear();
    }
  );
  await ensureSeededCategories();
  await ensureSeededCollections();
  invalidateMemorySearchCache();
}

describe('Phase 5 — Memory CRUD, Notes, Tags, Collections & Export/Import', () => {
  beforeEach(async () => {
    await clearMemoryAndVisitTables();
  });

  it('saves a visited page as a memory, gathers visit stats, and prevents duplicate normalizedUrl entries', async () => {
    const now = Date.now();
    await db.visits.bulkAdd([
      {
        visitKey: 'k1',
        url: 'https://github.com/modelcontextprotocol/servers',
        normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
        domain: 'github.com',
        title: 'MCP TypeScript Servers',
        visitTime: now - 3 * 24 * 60 * 60 * 1000,
        transitionType: 'link',
        categoryId: 'development',
        topicIds: ['typescript', 'ai-agents'],
        isExcluded: false,
      },
      {
        visitKey: 'k2',
        url: 'https://github.com/modelcontextprotocol/servers',
        normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
        domain: 'github.com',
        title: 'MCP TypeScript Servers',
        visitTime: now - 60_000,
        transitionType: 'typed',
        categoryId: 'development',
        topicIds: ['typescript'],
        isExcluded: false,
      },
    ]);

    const firstSave = await saveMemoryInDB({
      normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
      url: 'https://github.com/modelcontextprotocol/servers?utm_source=test',
      title: 'MCP TypeScript Servers',
      domain: 'github.com',
    });

    expect(firstSave.isSaved).toBe(true);
    expect(firstSave.visitCount).toBe(2);
    expect(firstSave.topicIds).toContain('ai-agents');
    expect(firstSave.categoryId).toBe('development');

    // Saving same normalizedUrl again merges instead of duplicating
    const secondSave = await saveMemoryInDB({
      normalizedUrl: 'https://github.com/modelcontextprotocol/servers',
      title: 'MCP TypeScript Servers — Updated',
      domain: 'github.com',
      isPinned: true,
    });

    const totalSaved = await db.savedMemories.count();
    expect(totalSaved).toBe(1);
    expect(secondSave.memoryId).toBe(firstSave.memoryId);
    expect(secondSave.isPinned).toBe(true);
  });

  it('toggles pin, unsaves, and permanently deletes a saved memory while preserving browsing history', async () => {
    const now = Date.now();
    await db.visits.add({
      visitKey: 'v_hist_1',
      url: 'https://arxiv.org/abs/2402.17764',
      normalizedUrl: 'https://arxiv.org/abs/2402.17764',
      domain: 'arxiv.org',
      title: 'AI Agents Paper',
      visitTime: now,
      transitionType: 'link',
      categoryId: 'ai-ml',
      topicIds: ['ai-agents'],
      isExcluded: false,
    });

    const saved = await saveMemoryInDB({
      normalizedUrl: 'https://arxiv.org/abs/2402.17764',
      title: 'AI Agents Paper',
      domain: 'arxiv.org',
      noteContent: 'Key architecture comparison',
      tags: ['AI Research'],
    });

    await togglePinMemoryInDB(saved.memoryId!, true);
    let stored = await db.savedMemories.get(saved.memoryId!);
    expect(stored?.isPinned).toBe(true);

    await togglePinMemoryInDB(saved.memoryId!, false);
    stored = await db.savedMemories.get(saved.memoryId!);
    expect(stored?.isPinned).toBe(false);

    // Unsave removes saved entry + note + tag links, but keeps db.visits intact
    await unsaveMemoryInDB(saved.memoryId!);
    expect(await db.savedMemories.count()).toBe(0);
    expect(await db.memoryNotes.count()).toBe(0);
    expect(await db.memoryTagRelations.count()).toBe(0);
    expect(await db.visits.count()).toBe(1);

    // Re-save and permanently delete -> history still remains intact
    const reSaved = await saveMemoryInDB({
      normalizedUrl: 'https://arxiv.org/abs/2402.17764',
      title: 'AI Agents Paper',
      domain: 'arxiv.org',
    });
    await deleteMemoryPermanentlyInDB(reSaved.memoryId!);
    expect(await db.savedMemories.count()).toBe(0);
    expect(await db.visits.count()).toBe(1);
  });

  it('adds, edits, and deletes personal notes cleanly', async () => {
    const saved = await saveMemoryInDB({
      normalizedUrl: 'https://dexie.org/docs/Tutorial/React',
      title: 'Dexie React Guide',
      domain: 'dexie.org',
    });

    const created = await upsertMemoryNoteInDB(saved.memoryId!, 'Use liveQuery or explicit stores.');
    expect(created?.content).toBe('Use liveQuery or explicit stores.');

    const updated = await upsertMemoryNoteInDB(saved.memoryId!, 'Updated Dexie schema notes.');
    expect(updated?.content).toBe('Updated Dexie schema notes.');
    expect(await db.memoryNotes.count()).toBe(1);

    await deleteMemoryNoteInDB(saved.memoryId!);
    expect(await db.memoryNotes.count()).toBe(0);
  });

  it('creates, assigns multiple tags, removes, renames/merges, and deletes unused tags safely', async () => {
    const mem1 = await saveMemoryInDB({
      normalizedUrl: 'https://example.com/one',
      title: 'Example One',
      domain: 'example.com',
    });
    const mem2 = await saveMemoryInDB({
      normalizedUrl: 'https://example.com/two',
      title: 'Example Two',
      domain: 'example.com',
    });

    const t1 = await addTagToMemoryInDB(mem1.memoryId!, 'AI Research');
    const t2 = await addTagToMemoryInDB(mem1.memoryId!, 'Reference');
    const t3 = await addTagToMemoryInDB(mem2.memoryId!, 'ML Study');
    expect(t1 && t2 && t3).toBeTruthy();

    let allTags = await listAllTagsFromDB();
    expect(allTags.length).toBe(3);

    // Renaming 'ML Study' to 'AI Research' merges tag relations without duplicates
    await renameTagInDB(t3!.id, 'AI Research');
    allTags = await listAllTagsFromDB();
    expect(allTags.length).toBe(2);
    const aiTag = allTags.find((t) => t.name === 'AI Research');
    expect(aiTag?.usageCount).toBe(2);

    // Removing a tag from all memories leaves it unused, allowing safe deletion
    expect(await deleteUnusedTagInDB(t2!.id)).toBe(false);
    await removeTagFromMemoryInDB(mem1.memoryId!, t2!.id);
    expect(await deleteUnusedTagInDB(t2!.id)).toBe(true);
  });

  it('supports collections, JSON export/import deduplication, and retains legacy memory access', async () => {
    const mem = await saveMemoryInDB({
      normalizedUrl: 'https://recharts.org/en-US/api/PieChart',
      title: 'Recharts PieChart API',
      domain: 'recharts.org',
      noteContent: 'Great for category donut charts.',
      tags: ['Visualization', 'Reference'],
    });

    const col = await createCollectionInDB('Charting Docs', 'UI chart references');
    await assignMemoryCollectionInDB(mem.memoryId!, col.id, true);
    const cols = await listCollectionsFromDB();
    expect(cols.some((c) => c.name === 'Charting Docs')).toBe(true);

    const exportedJson = await exportMemoriesJsonFromDB();

    // Clear and import back twice -> second import deduplicates
    await clearMemoryAndVisitTables();
    const firstImport = await importMemoriesJsonToDB(exportedJson);
    expect(firstImport.importedMemories).toBe(1);
    expect(firstImport.importedTags).toBe(2);

    const secondImport = await importMemoriesJsonToDB(exportedJson);
    expect(secondImport.importedMemories).toBe(0);
    expect(secondImport.importedTags).toBe(0);
    expect(await db.savedMemories.count()).toBe(1);
    expect(await db.memoryNotes.count()).toBe(1);
  });
});
