import type { MemoryItem, MemoryMatchField } from './memory.types';

export interface RankedMemoryScore {
  score: number;
  matchedFields: MemoryMatchField[];
}

export function normalizeSearchTokens(search: string): string[] {
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

/**
 * Deterministic multi-field search scoring across:
 * 1. Exact title match (+140)
 * 2. Partial title match (+90 prefix / +65 substring / +22 per token)
 * 3. Domain match (+80 exact / +50 partial)
 * 4. URL match (+30)
 * 5. Topic match (+65 exact topic name / +38 partial)
 * 6. Category match (+30)
 * 7. Personal tag match (+75 exact / +45 partial)
 * 8. Personal note match (+55 phrase / +30 token)
 */
export function scoreMemoryCandidate(
  item: MemoryItem,
  rawQuery: string,
  tokens: string[]
): RankedMemoryScore {
  const query = rawQuery.trim().toLowerCase();
  if (!query || tokens.length === 0) {
    return { score: 0, matchedFields: [] };
  }

  let score = 0;
  const matchedSet = new Set<MemoryMatchField>();

  const titleLower = item.title.toLowerCase();
  const domainLower = item.domain.toLowerCase();
  const urlLower = item.normalizedUrl.toLowerCase();
  const categoryLower = item.categoryName.toLowerCase();
  const noteLower = item.note?.content?.toLowerCase() ?? '';
  const topicLowers = item.topicNames.map((t) => t.toLowerCase());
  const tagLowers = item.tags.map((t) => t.name.toLowerCase());

  // 1 & 2. Title matching (exact > prefix > substring > multi-token)
  if (titleLower === query) {
    score += 140;
    matchedSet.add('title');
  } else if (titleLower.startsWith(query)) {
    score += 95;
    matchedSet.add('title');
  } else if (titleLower.includes(query)) {
    score += 70;
    matchedSet.add('title');
  } else if (tokens.every((tok) => titleLower.includes(tok))) {
    score += 48 + Math.min(20, tokens.length * 6);
    matchedSet.add('title');
  } else {
    let titleTokenHits = 0;
    for (const tok of tokens) {
      if (titleLower.includes(tok)) titleTokenHits += 1;
    }
    if (titleTokenHits > 0) {
      score += titleTokenHits * 20;
      matchedSet.add('title');
    }
  }

  // 3. Domain matching
  if (domainLower === query || domainLower === `${query}.com` || domainLower.split('.')[0] === query) {
    score += 85;
    matchedSet.add('domain');
  } else if (domainLower.includes(query) || tokens.every((tok) => domainLower.includes(tok))) {
    score += 50;
    matchedSet.add('domain');
  }

  // 4. URL matching
  if (urlLower.includes(query) || (tokens.length > 1 && tokens.every((t) => urlLower.includes(t)))) {
    score += 28;
    matchedSet.add('url');
  }

  // 5. Topic matching
  if (topicLowers.some((t) => t === query)) {
    score += 65;
    matchedSet.add('topic');
  } else if (
    topicLowers.some((t) => t.includes(query)) ||
    tokens.some((tok) => topicLowers.some((t) => t.includes(tok)))
  ) {
    score += 40;
    matchedSet.add('topic');
  }

  // 6. Category matching
  if (categoryLower === query) {
    score += 35;
    matchedSet.add('category');
  } else if (categoryLower.includes(query) || tokens.some((tok) => categoryLower.includes(tok))) {
    score += 20;
    matchedSet.add('category');
  }

  // 7. Personal Tag matching
  if (tagLowers.some((t) => t === query)) {
    score += 78;
    matchedSet.add('tag');
  } else if (
    tagLowers.some((t) => t.includes(query)) ||
    tokens.some((tok) => tagLowers.some((t) => t.includes(tok)))
  ) {
    score += 46;
    matchedSet.add('tag');
  }

  // 8. Personal Note matching
  if (noteLower) {
    if (noteLower.includes(query)) {
      score += 56;
      matchedSet.add('note');
    } else if (tokens.every((tok) => noteLower.includes(tok))) {
      score += 36;
      matchedSet.add('note');
    } else if (tokens.some((tok) => noteLower.includes(tok))) {
      score += 18;
      matchedSet.add('note');
    }
  }

  if (matchedSet.size === 0) {
    return { score: 0, matchedFields: [] };
  }

  // Subtle signals for saved, pinned, and visit frequency without overpowering exact match relevance
  if (item.isPinned) score += 10;
  else if (item.isSaved) score += 5;

  score += Math.min(12, Math.log2(Math.max(1, item.visitCount)) * 3);

  return {
    score: Math.round(score * 100) / 100,
    matchedFields: Array.from(matchedSet),
  };
}
