import { z } from 'zod';
import { db, ensureSeededCategories, ensureSeededCollections, INITIAL_CATEGORIES } from '../../db/schema';
import { getTopicDefinitionById } from '../intelligence/topic-normalization.service';
import { processAndFilterUrl, sanitizeTitle } from '../privacy/urlProcessor';
import { getMemoryNotesMap, upsertMemoryNoteInDB } from './memory-notes.service';
import { addTagToMemoryInDB, getTagsByMemoryMap } from './memory-tags.service';
import type {
  MemoryCollection,
  MemoryItem,
  MemoryNote,
  MemoryTag,
  SaveMemoryInput,
  SavedMemory,
} from './memory.types';

let invalidateCacheHook: (() => void) | null = null;

export function registerMemoryServiceCacheInvalidator(fn: () => void): void {
  invalidateCacheHook = fn;
}

const ExportArchiveSchema = z.object({
  version: z.string().optional(),
  exportedAt: z.string().optional(),
  collections: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        description: z.string().default(''),
        createdAt: z.number(),
        updatedAt: z.number(),
      })
    )
    .default([]),
  savedMemories: z
    .array(
      z.object({
        id: z.string().min(1),
        titleSnapshot: z.string().min(1),
        normalizedUrl: z.string().min(1),
        url: z.string().min(1),
        domain: z.string().min(1),
        faviconUrl: z.string().optional(),
        categoryId: z.string().default('other'),
        topicIds: z.array(z.string()).default([]),
        collectionIds: z.array(z.string()).default(['default']),
        firstVisitedAt: z.number(),
        lastVisitedAt: z.number(),
        visitCount: z.number().int().min(1),
        savedAt: z.number(),
        updatedAt: z.number(),
        isPinned: z.boolean(),
      })
    )
    .default([]),
  notes: z
    .array(
      z.object({
        id: z.string().min(1),
        memoryId: z.string().min(1),
        content: z.string(),
        createdAt: z.number(),
        updatedAt: z.number(),
      })
    )
    .default([]),
  tags: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        normalizedName: z.string().min(1),
        color: z.string().optional(),
        createdAt: z.number(),
      })
    )
    .default([]),
  tagRelations: z
    .array(
      z.object({
        id: z.string().min(1),
        memoryId: z.string().min(1),
        tagId: z.string().min(1),
        createdAt: z.number(),
      })
    )
    .default([]),
});

export function buildMemoryItemFromSaved(
  saved: SavedMemory,
  options: {
    note?: MemoryNote | null;
    tags?: MemoryTag[];
    categoryMap?: Map<string, { name: string; color: string }>;
    topicNameMap?: Map<string, string>;
  }
): MemoryItem {
  const cat = options.categoryMap?.get(saved.categoryId) ??
    INITIAL_CATEGORIES.find((c) => c.id === saved.categoryId) ?? {
      name: 'Other',
      color: '#94A3B8',
    };

  const topicNames = (saved.topicIds ?? []).map(
    (tid) => options.topicNameMap?.get(tid) ?? getTopicDefinitionById(tid)?.name ?? tid
  );

  return {
    id: saved.id,
    memoryId: saved.id,
    normalizedUrl: saved.normalizedUrl,
    url: saved.url,
    title: saved.titleSnapshot,
    domain: saved.domain,
    faviconUrl: saved.faviconUrl,
    categoryId: saved.categoryId,
    categoryName: cat.name,
    categoryColor: cat.color,
    topicIds: saved.topicIds ?? [],
    topicNames,
    firstVisitedAt: saved.firstVisitedAt,
    lastVisitedAt: saved.lastVisitedAt,
    visitCount: saved.visitCount,
    isSaved: true,
    isPinned: Boolean(saved.isPinned),
    savedAt: saved.savedAt,
    updatedAt: saved.updatedAt,
    note: options.note ?? null,
    tags: options.tags ?? [],
    collectionIds: saved.collectionIds?.length ? saved.collectionIds : ['default'],
  };
}

/**
 * Saves a visited page as a persistent memory, preventing duplicates by normalizedUrl.
 */
export async function saveMemoryInDB(input: SaveMemoryInput): Promise<MemoryItem> {
  await Promise.all([ensureSeededCategories(), ensureSeededCollections()]);

  const processed = processAndFilterUrl(input.normalizedUrl || input.url || '', []);
  const canonicalUrl = processed.accepted ? processed.normalizedUrl : input.normalizedUrl;
  const domain = (input.domain || (processed.accepted ? processed.domain : 'unknown'))
    .trim()
    .toLowerCase();
  const cleanTitle = sanitizeTitle(input.title, domain);
  const now = Date.now();

  // Check existing saved memory by normalizedUrl to prevent duplicates
  const existing = await db.savedMemories
    .where('normalizedUrl')
    .equals(canonicalUrl)
    .first();

  // Gather accurate visit stats from db.visits if present
  const matchingVisits = await db.visits
    .where('normalizedUrl')
    .equals(canonicalUrl)
    .toArray();

  let firstVisitedAt = input.firstVisitedAt ?? now;
  let lastVisitedAt = input.lastVisitedAt ?? now;
  let visitCount = input.visitCount ?? 1;
  let inferredCategoryId = input.categoryId ?? 'other';
  const topicSet = new Set<string>(input.topicIds ?? []);

  if (matchingVisits.length > 0) {
    visitCount = Math.max(visitCount, matchingVisits.length);
    firstVisitedAt = matchingVisits.reduce(
      (min, v) => Math.min(min, v.visitTime),
      matchingVisits[0].visitTime
    );
    lastVisitedAt = matchingVisits.reduce(
      (max, v) => Math.max(max, v.visitTime),
      matchingVisits[0].visitTime
    );
    const latest = [...matchingVisits].sort((a, b) => b.visitTime - a.visitTime)[0];
    if (!input.categoryId && latest?.categoryId) {
      inferredCategoryId = latest.categoryId;
    }
    for (const v of matchingVisits) {
      for (const tid of v.topicIds ?? []) topicSet.add(tid);
    }
  }

  const domainRecord = await db.domains.get(domain);
  const memoryId =
    existing?.id ??
    `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const record: SavedMemory = {
    id: memoryId,
    visitKey: input.visitKey ?? existing?.visitKey,
    titleSnapshot: cleanTitle || existing?.titleSnapshot || domain,
    normalizedUrl: canonicalUrl,
    url: input.url ?? existing?.url ?? canonicalUrl,
    domain,
    faviconUrl: input.faviconUrl ?? existing?.faviconUrl ?? domainRecord?.faviconUrl,
    categoryId: existing?.categoryId ?? inferredCategoryId,
    topicIds: Array.from(new Set([...(existing?.topicIds ?? []), ...topicSet])),
    collectionIds:
      input.collectionIds && input.collectionIds.length > 0
        ? Array.from(new Set(input.collectionIds))
        : existing?.collectionIds?.length
        ? existing.collectionIds
        : ['default'],
    firstVisitedAt: existing
      ? Math.min(existing.firstVisitedAt, firstVisitedAt)
      : firstVisitedAt,
    lastVisitedAt: existing
      ? Math.max(existing.lastVisitedAt, lastVisitedAt)
      : lastVisitedAt,
    visitCount: existing ? Math.max(existing.visitCount, visitCount) : visitCount,
    savedAt: existing?.savedAt ?? now,
    updatedAt: now,
    isPinned: input.isPinned ?? existing?.isPinned ?? false,
    deletedAt: null,
  };

  await db.savedMemories.put(record);

  if (input.noteContent !== undefined) {
    await upsertMemoryNoteInDB(memoryId, input.noteContent);
  }

  if (input.tags && input.tags.length > 0) {
    for (const t of input.tags) {
      await addTagToMemoryInDB(memoryId, t);
    }
  }

  const [notesMap, tagsMap, topicsCatalog] = await Promise.all([
    getMemoryNotesMap([memoryId]),
    getTagsByMemoryMap(),
    db.topics.toArray(),
  ]);

  invalidateCacheHook?.();

  return buildMemoryItemFromSaved(record, {
    note: notesMap.get(memoryId) ?? null,
    tags: tagsMap.get(memoryId) ?? [],
    topicNameMap: new Map(topicsCatalog.map((t) => [t.id, t.name])),
  });
}

export async function togglePinMemoryInDB(
  memoryId: string,
  isPinned: boolean
): Promise<void> {
  await db.savedMemories.update(memoryId, {
    isPinned,
    updatedAt: Date.now(),
  });
  invalidateCacheHook?.();
}

/**
 * Unsave removes the saved memory entry (plus its notes/tag links)
 * without touching the underlying browsing history in `db.visits`.
 */
export async function unsaveMemoryInDB(memoryId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.savedMemories, db.memoryNotes, db.memoryTagRelations, db.memories],
    async () => {
      await db.savedMemories.delete(memoryId);
      await db.memoryNotes.where('memoryId').equals(memoryId).delete();
      await db.memoryTagRelations.where('memoryId').equals(memoryId).delete();
      await db.memories.delete(memoryId);
    }
  );
  invalidateCacheHook?.();
}

export async function deleteMemoryPermanentlyInDB(memoryId: string): Promise<void> {
  await unsaveMemoryInDB(memoryId);
}

export async function listCollectionsFromDB(): Promise<MemoryCollection[]> {
  await ensureSeededCollections();
  return db.memoryCollections.orderBy('createdAt').toArray();
}

export async function createCollectionInDB(
  name: string,
  description = ''
): Promise<MemoryCollection> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Collection name cannot be empty.');
  }
  const existing = await db.memoryCollections.where('name').equals(trimmed).first();
  if (existing) return existing;

  const now = Date.now();
  const collection: MemoryCollection = {
    id: `col_${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}_${now.toString(36)}`,
    name: trimmed,
    description: description.trim(),
    createdAt: now,
    updatedAt: now,
  };
  await db.memoryCollections.put(collection);
  invalidateCacheHook?.();
  return collection;
}

export async function assignMemoryCollectionInDB(
  memoryId: string,
  collectionId: string,
  assigned: boolean
): Promise<void> {
  const current = await db.savedMemories.get(memoryId);
  if (!current) return;

  const set = new Set(current.collectionIds ?? ['default']);
  if (assigned) {
    set.add(collectionId);
  } else {
    set.delete(collectionId);
  }
  const next = set.size > 0 ? Array.from(set) : ['default'];

  await db.savedMemories.update(memoryId, {
    collectionIds: next,
    updatedAt: Date.now(),
  });
  invalidateCacheHook?.();
}

/**
 * Exports only the personal knowledge base (saved memories, notes, tags, tag relations, collections)
 * cleanly without leaking unrelated raw browsing history.
 */
export async function exportMemoriesJsonFromDB(): Promise<string> {
  await ensureSeededCollections();
  const [collections, savedMemories, notes, tags, tagRelations] = await Promise.all([
    db.memoryCollections.toArray(),
    db.savedMemories.toArray(),
    db.memoryNotes.toArray(),
    db.memoryTags.toArray(),
    db.memoryTagRelations.toArray(),
  ]);

  const activeMemories = savedMemories.filter((m) => !m.deletedAt);
  const activeIds = new Set(activeMemories.map((m) => m.id));

  return JSON.stringify(
    {
      version: '0.5.0',
      exportedAt: new Date().toISOString(),
      collections,
      savedMemories: activeMemories,
      notes: notes.filter((n) => activeIds.has(n.memoryId)),
      tags,
      tagRelations: tagRelations.filter((r) => activeIds.has(r.memoryId)),
    },
    null,
    2
  );
}

export async function importMemoriesJsonToDB(
  rawJson: string
): Promise<{ importedMemories: number; importedTags: number }> {
  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Please select a valid LifeTabs memory export.');
  }

  const parsed = ExportArchiveSchema.safeParse(parsedRaw);
  if (!parsed.success) {
    throw new Error('JSON file does not match LifeTabs memory archive structure.');
  }

  const data = parsed.data;
  await ensureSeededCollections();

  let importedMemories = 0;
  let importedTags = 0;

  await db.transaction(
    'rw',
    [
      db.memoryCollections,
      db.savedMemories,
      db.memoryNotes,
      db.memoryTags,
      db.memoryTagRelations,
    ],
    async () => {
      for (const col of data.collections) {
        const existing = await db.memoryCollections.get(col.id);
        if (!existing) {
          await db.memoryCollections.put(col);
        }
      }

      const tagIdRemap = new Map<string, string>();
      for (const tag of data.tags) {
        const byNorm = await db.memoryTags
          .where('normalizedName')
          .equals(tag.normalizedName)
          .first();
        if (byNorm) {
          tagIdRemap.set(tag.id, byNorm.id);
        } else {
          await db.memoryTags.put(tag);
          tagIdRemap.set(tag.id, tag.id);
          importedTags += 1;
        }
      }

      const memIdRemap = new Map<string, string>();
      for (const mem of data.savedMemories) {
        const byUrl = await db.savedMemories
          .where('normalizedUrl')
          .equals(mem.normalizedUrl)
          .first();
        if (byUrl) {
          memIdRemap.set(mem.id, byUrl.id);
        } else {
          await db.savedMemories.put({ ...mem, deletedAt: null });
          memIdRemap.set(mem.id, mem.id);
          importedMemories += 1;
        }
      }

      for (const note of data.notes) {
        const targetMemoryId = memIdRemap.get(note.memoryId) ?? note.memoryId;
        const existingNote = await db.memoryNotes
          .where('memoryId')
          .equals(targetMemoryId)
          .first();
        if (!existingNote && note.content.trim()) {
          await db.memoryNotes.put({
            ...note,
            id: `note_${targetMemoryId}`,
            memoryId: targetMemoryId,
          });
        }
      }

      for (const rel of data.tagRelations) {
        const targetMemoryId = memIdRemap.get(rel.memoryId) ?? rel.memoryId;
        const targetTagId = tagIdRemap.get(rel.tagId) ?? rel.tagId;
        const relId = `${targetMemoryId}::${targetTagId}`;
        const exists = await db.memoryTagRelations.get(relId);
        if (!exists) {
          await db.memoryTagRelations.put({
            id: relId,
            memoryId: targetMemoryId,
            tagId: targetTagId,
            createdAt: rel.createdAt,
          });
        }
      }
    }
  );

  invalidateCacheHook?.();
  return { importedMemories, importedTags };
}
