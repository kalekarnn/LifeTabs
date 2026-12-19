import { db, INITIAL_CATEGORIES } from '../../db/schema';
import {
  GENERIC_STOPWORDS,
  getTopicDefinitionById,
} from '../intelligence/topic-normalization.service';
import { buildMemoryItemFromSaved } from './memory.service';
import { getMemoryNotesMap } from './memory-notes.service';
import { getTagsByMemoryMap } from './memory-tags.service';
import type { MemoryItem, RelatedMemoryItem, Visit } from './memory.types';

function extractMeaningfulKeywords(title: string): string[] {
  return title
    .toLowerCase()
    .split(/[^a-z0-9+#.-]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !GENERIC_STOPWORDS.has(w));
}

/**
 * Pure weighted similarity scoring between a target page/memory and candidate pages.
 */
export function scoreRelatedCandidates(
  target: MemoryItem,
  candidates: MemoryItem[],
  limit = 6
): RelatedMemoryItem[] {
  const targetTopics = new Set(target.topicIds);
  const targetTags = new Set(target.tags.map((t) => t.id));
  const targetKeywords = new Set(extractMeaningfulKeywords(target.title));

  const scored: RelatedMemoryItem[] = [];

  for (const cand of candidates) {
    if (cand.normalizedUrl === target.normalizedUrl) continue;

    let score = 0;
    const reasons: string[] = [];

    // 1. Shared extracted topics
    const sharedTopics: string[] = [];
    cand.topicIds.forEach((tid, idx) => {
      if (targetTopics.has(tid)) {
        sharedTopics.push(cand.topicNames[idx] ?? getTopicDefinitionById(tid)?.name ?? tid);
      }
    });
    if (sharedTopics.length > 0) {
      score += sharedTopics.length * 42;
      reasons.push(`Shared topics: ${sharedTopics.slice(0, 3).join(', ')}`);
    }

    // 2. Shared personal tags
    const sharedTags = cand.tags
      .filter((t) => targetTags.has(t.id))
      .map((t) => t.name);
    if (sharedTags.length > 0) {
      score += sharedTags.length * 28;
      reasons.push(`Shared tags: ${sharedTags.slice(0, 3).join(', ')}`);
    }

    // 3. Same category
    if (cand.categoryId === target.categoryId && cand.categoryId !== 'other') {
      score += 20;
      reasons.push(`Same category: ${cand.categoryName}`);
    }

    // 4. Shared meaningful title keywords
    const candKeywords = extractMeaningfulKeywords(cand.title);
    const sharedKw = Array.from(
      new Set(candKeywords.filter((kw) => targetKeywords.has(kw)))
    );
    if (sharedKw.length > 0) {
      score += Math.min(36, sharedKw.length * 12);
      reasons.push(`Similar keywords: ${sharedKw.slice(0, 3).join(', ')}`);
    }

    // 5. Same domain
    if (cand.domain === target.domain) {
      score += 14;
      reasons.push(`Visited on ${cand.domain}`);
    }

    if (score >= 20 && reasons.length > 0) {
      // Modest frequency weight so repeatedly visited references surface cleanly
      score += Math.min(8, Math.log2(Math.max(1, cand.visitCount)) * 2);
      scored.push({
        item: cand,
        similarityScore: Math.round(score * 100) / 100,
        reasons: reasons.slice(0, 3),
      });
    }
  }

  return scored
    .sort(
      (a, b) =>
        b.similarityScore - a.similarityScore ||
        b.item.lastVisitedAt - a.item.lastVisitedAt
    )
    .slice(0, limit);
}

/**
 * Queries bounded indexed candidates (saved memories + shared topic/category/domain visits)
 * to generate local related memories without scanning the full visits table.
 */
export async function findRelatedMemoriesFromDB(
  target: MemoryItem,
  limit = 6
): Promise<RelatedMemoryItem[]> {
  const [savedList, notesMap, tagsMap, categories, topics] = await Promise.all([
    db.savedMemories.toArray(),
    getMemoryNotesMap(),
    getTagsByMemoryMap(),
    db.categories.toArray(),
    db.topics.toArray(),
  ]);

  const activeCategories = categories.length > 0 ? categories : INITIAL_CATEGORIES;
  const catMap = new Map(activeCategories.map((c) => [c.id, { name: c.name, color: c.color }]));
  const topicNameMap = new Map(topics.map((t) => [t.id, t.name]));

  const candidateMap = new Map<string, MemoryItem>();
  for (const saved of savedList) {
    if (saved.deletedAt || saved.normalizedUrl === target.normalizedUrl) continue;
    candidateMap.set(
      saved.normalizedUrl,
      buildMemoryItemFromSaved(saved, {
        note: notesMap.get(saved.id) ?? null,
        tags: tagsMap.get(saved.id) ?? [],
        categoryMap: catMap,
        topicNameMap,
      })
    );
  }

  // Pull indexed visits sharing topics, category, or domain (bounded)
  const visitBuckets: Visit[][] = await Promise.all([
    target.topicIds.length > 0
      ? db.visits.where('topicIds').anyOf(target.topicIds).limit(250).toArray()
      : Promise.resolve([]),
    target.categoryId && target.categoryId !== 'other'
      ? db.visits
          .where('[categoryId+visitTime]')
          .between([target.categoryId, 0], [target.categoryId, Date.now()], true, true)
          .reverse()
          .limit(250)
          .toArray()
      : Promise.resolve([]),
    db.visits
      .where('[domain+visitTime]')
      .between([target.domain, 0], [target.domain, Date.now()], true, true)
      .reverse()
      .limit(120)
      .toArray(),
  ]);

  const visitAgg = new Map<
    string,
    {
      latest: Visit;
      count: number;
      first: number;
      last: number;
      topics: Set<string>;
    }
  >();

  for (const bucket of visitBuckets) {
    for (const v of bucket) {
      if (v.isExcluded || v.normalizedUrl === target.normalizedUrl) continue;
      const cur = visitAgg.get(v.normalizedUrl);
      if (cur) {
        cur.count += 1;
        cur.first = Math.min(cur.first, v.visitTime);
        if (v.visitTime >= cur.last) {
          cur.last = v.visitTime;
          cur.latest = v;
        }
        for (const tid of v.topicIds ?? []) cur.topics.add(tid);
      } else {
        visitAgg.set(v.normalizedUrl, {
          latest: v,
          count: 1,
          first: v.visitTime,
          last: v.visitTime,
          topics: new Set(v.topicIds ?? []),
        });
      }
    }
  }

  for (const [normUrl, agg] of visitAgg.entries()) {
    if (candidateMap.has(normUrl)) continue;
    const v = agg.latest;
    const cat = catMap.get(v.categoryId) ?? { name: 'Other', color: '#94A3B8' };
    const tids = Array.from(agg.topics);
    candidateMap.set(normUrl, {
      id: `page::${normUrl}`,
      normalizedUrl: normUrl,
      url: v.url,
      title: v.title,
      domain: v.domain,
      categoryId: v.categoryId,
      categoryName: cat.name,
      categoryColor: cat.color,
      topicIds: tids,
      topicNames: tids.map((tid) => topicNameMap.get(tid) ?? getTopicDefinitionById(tid)?.name ?? tid),
      firstVisitedAt: agg.first,
      lastVisitedAt: agg.last,
      visitCount: agg.count,
      isSaved: false,
      isPinned: false,
      note: null,
      tags: [],
      collectionIds: [],
    });
  }

  return scoreRelatedCandidates(target, Array.from(candidateMap.values()), limit);
}
