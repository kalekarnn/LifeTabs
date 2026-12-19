import type {
  AssistantPrivacyPreferences,
  AssistantSourceReference,
} from '../../types/lifetabs';
import { isSafeHttpUrl } from '../../utils/url';
import { sanitizeTitle } from '../privacy/urlProcessor';
import type { RankedCandidateItem } from './answer-ranking.service';

export { isSafeHttpUrl };

function makeStableSourceId(itemId: string, index: number): string {
  const clean = itemId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return `src_${index + 1}_${clean}`;
}

export function buildVerifiedSourceReferences(
  ranked: RankedCandidateItem[],
  privacyPreferences: AssistantPrivacyPreferences,
  maxItems = 8
): AssistantSourceReference[] {
  const seenUrls = new Set<string>();
  const refs: AssistantSourceReference[] = [];

  for (const entry of ranked) {
    const { item } = entry;
    if (seenUrls.has(item.normalizedUrl)) continue;
    if (!isSafeHttpUrl(item.url || item.normalizedUrl)) continue;
    seenUrls.add(item.normalizedUrl);

    const safeUrl = isSafeHttpUrl(item.url) ? item.url : item.normalizedUrl;
    const rawNote = item.note?.content?.trim();

    refs.push({
      id: makeStableSourceId(item.id, refs.length),
      kind: item.isSaved ? 'memory' : 'page',
      title: sanitizeTitle(item.title, item.domain),
      domain: item.domain,
      url: safeUrl,
      normalizedUrl: item.normalizedUrl,
      faviconUrl: item.faviconUrl && isSafeHttpUrl(item.faviconUrl) ? item.faviconUrl : undefined,
      lastVisitedAt: item.lastVisitedAt,
      firstVisitedAt: item.firstVisitedAt,
      visitCount: Math.max(1, item.visitCount),
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      categoryColor: item.categoryColor,
      topicIds: [...item.topicIds].slice(0, 6),
      topicNames: [...item.topicNames].slice(0, 6),
      isSaved: item.isSaved,
      isPinned: item.isPinned,
      memoryId: item.memoryId,
      relevanceScore: entry.score,
      matchedFields: entry.matchedFields,
      ...(privacyPreferences.includeNotes && rawNote
        ? {
            noteSnippet:
              rawNote.length > 180 ? `${rawNote.slice(0, 177)}...` : rawNote,
          }
        : {}),
    });

    if (refs.length >= maxItems) break;
  }

  return refs;
}
