import { db } from '../../db/schema';
import type { MemoryTag, MemoryTagWithCount } from './memory.types';

let invalidateCacheHook: (() => void) | null = null;

export function registerTagsCacheInvalidator(fn: () => void): void {
  invalidateCacheHook = fn;
}

export function normalizeTagName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function cleanTagLabel(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function makeTagSlugId(normalized: string): string {
  const slug = normalized.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  return `tag_${slug || Date.now().toString(36)}`;
}

export async function createOrGetTagInDB(
  rawName: string,
  color?: string
): Promise<MemoryTag | null> {
  const label = cleanTagLabel(rawName);
  const normalizedName = normalizeTagName(label);
  if (!normalizedName) return null;

  const existing = await db.memoryTags
    .where('normalizedName')
    .equals(normalizedName)
    .first();
  if (existing) return existing;

  const tag: MemoryTag = {
    id: makeTagSlugId(normalizedName),
    name: label,
    normalizedName,
    color,
    createdAt: Date.now(),
  };

  // Ensure unique ID even if slug collides on punctuation differences
  const idCollision = await db.memoryTags.get(tag.id);
  if (idCollision && idCollision.normalizedName !== normalizedName) {
    tag.id = `${tag.id}_${Math.random().toString(36).slice(2, 6)}`;
  }

  await db.memoryTags.put(tag);
  invalidateCacheHook?.();
  return tag;
}

export async function addTagToMemoryInDB(
  memoryId: string,
  rawTagName: string
): Promise<MemoryTag | null> {
  const tag = await createOrGetTagInDB(rawTagName);
  if (!tag) return null;

  const relId = `${memoryId}::${tag.id}`;
  const now = Date.now();
  await db.transaction('rw', [db.memoryTagRelations, db.savedMemories], async () => {
    const existing = await db.memoryTagRelations.get(relId);
    if (!existing) {
      await db.memoryTagRelations.put({
        id: relId,
        memoryId,
        tagId: tag.id,
        createdAt: now,
      });
    }
    await db.savedMemories.update(memoryId, { updatedAt: now });
  });

  invalidateCacheHook?.();
  return tag;
}

export async function removeTagFromMemoryInDB(
  memoryId: string,
  tagId: string
): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', [db.memoryTagRelations, db.savedMemories], async () => {
    await db.memoryTagRelations.delete(`${memoryId}::${tagId}`);
    await db.savedMemories.update(memoryId, { updatedAt: now });
  });
  invalidateCacheHook?.();
}

export async function renameTagInDB(
  tagId: string,
  newRawName: string
): Promise<MemoryTag | null> {
  const label = cleanTagLabel(newRawName);
  const normalizedName = normalizeTagName(label);
  if (!normalizedName) return null;

  const current = await db.memoryTags.get(tagId);
  if (!current) return null;

  // Check if target normalized name already exists -> merge relations into target tag
  const conflict = await db.memoryTags
    .where('normalizedName')
    .equals(normalizedName)
    .first();

  if (conflict && conflict.id !== tagId) {
    await db.transaction('rw', [db.memoryTags, db.memoryTagRelations], async () => {
      const oldRels = await db.memoryTagRelations
        .where('tagId')
        .equals(tagId)
        .toArray();
      for (const rel of oldRels) {
        const mergedId = `${rel.memoryId}::${conflict.id}`;
        const exists = await db.memoryTagRelations.get(mergedId);
        if (!exists) {
          await db.memoryTagRelations.put({
            id: mergedId,
            memoryId: rel.memoryId,
            tagId: conflict.id,
            createdAt: rel.createdAt,
          });
        }
        await db.memoryTagRelations.delete(rel.id);
      }
      await db.memoryTags.delete(tagId);
    });
    invalidateCacheHook?.();
    return conflict;
  }

  const updated: MemoryTag = {
    ...current,
    name: label,
    normalizedName,
  };
  await db.memoryTags.put(updated);
  invalidateCacheHook?.();
  return updated;
}

export async function deleteUnusedTagInDB(tagId: string): Promise<boolean> {
  const usageCount = await db.memoryTagRelations
    .where('tagId')
    .equals(tagId)
    .count();
  if (usageCount > 0) {
    return false;
  }
  await db.memoryTags.delete(tagId);
  invalidateCacheHook?.();
  return true;
}

export async function listAllTagsFromDB(): Promise<MemoryTagWithCount[]> {
  const [tags, relations] = await Promise.all([
    db.memoryTags.toArray(),
    db.memoryTagRelations.toArray(),
  ]);

  const counts = new Map<string, number>();
  for (const rel of relations) {
    counts.set(rel.tagId, (counts.get(rel.tagId) ?? 0) + 1);
  }

  return tags
    .map((t) => ({
      ...t,
      usageCount: counts.get(t.id) ?? 0,
    }))
    .sort((a, b) => b.usageCount - a.usageCount || a.name.localeCompare(b.name));
}

export async function getTagsByMemoryMap(): Promise<Map<string, MemoryTag[]>> {
  const [tags, relations] = await Promise.all([
    db.memoryTags.toArray(),
    db.memoryTagRelations.toArray(),
  ]);
  const tagMap = new Map(tags.map((t) => [t.id, t]));
  const result = new Map<string, MemoryTag[]>();

  for (const rel of relations) {
    const tag = tagMap.get(rel.tagId);
    if (!tag) continue;
    const list = result.get(rel.memoryId) ?? [];
    list.push(tag);
    result.set(rel.memoryId, list);
  }

  return result;
}
