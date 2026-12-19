import { db } from '../../db/schema';
import type { MemoryNote } from './memory.types';

let invalidateCacheHook: (() => void) | null = null;

export function registerNotesCacheInvalidator(fn: () => void): void {
  invalidateCacheHook = fn;
}

export async function upsertMemoryNoteInDB(
  memoryId: string,
  content: string
): Promise<MemoryNote | null> {
  const trimmed = content.trim();
  if (!trimmed) {
    await deleteMemoryNoteInDB(memoryId);
    return null;
  }

  const now = Date.now();
  const existing = await db.memoryNotes.where('memoryId').equals(memoryId).first();
  const record: MemoryNote = {
    id: existing?.id ?? `note_${memoryId}`,
    memoryId,
    content: trimmed,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await db.transaction('rw', [db.memoryNotes, db.savedMemories], async () => {
    await db.memoryNotes.put(record);
    await db.savedMemories.update(memoryId, { updatedAt: now });
  });

  invalidateCacheHook?.();
  return record;
}

export async function deleteMemoryNoteInDB(memoryId: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', [db.memoryNotes, db.savedMemories], async () => {
    await db.memoryNotes.where('memoryId').equals(memoryId).delete();
    await db.savedMemories.update(memoryId, { updatedAt: now });
  });
  invalidateCacheHook?.();
}

export async function getMemoryNotesMap(
  memoryIds?: string[]
): Promise<Map<string, MemoryNote>> {
  const notes =
    memoryIds && memoryIds.length > 0
      ? await db.memoryNotes.where('memoryId').anyOf(memoryIds).toArray()
      : await db.memoryNotes.toArray();
  return new Map(notes.map((n) => [n.memoryId, n]));
}
