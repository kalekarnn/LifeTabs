import type { ExtractedTopic, TopicOverrideRecord } from './intelligence.types';
import {
  getAllSortedCanonicalAliases,
  isGenericStopword,
  normalizeTopicTerm,
  toTopicSlug,
} from './topic-normalization.service';

const SORTED_ALIASES = getAllSortedCanonicalAliases();

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface TopicExtractionInput {
  domain: string;
  title: string;
  url?: string;
  categoryId?: string;
  overrides?: TopicOverrideRecord[];
}

/**
 * Deterministic topic extraction from page titles and domains.
 * Uses longest-alias-first canonical matching + implicit parent promotion + user overrides.
 * Never treats every word in a title as an independent topic.
 */
export function extractTopicsFromVisit(input: TopicExtractionInput): ExtractedTopic[] {
  const domain = input.domain.trim().toLowerCase().replace(/^www\./, '');
  const title = (input.title ?? '').trim();
  const url = (input.url ?? '').trim();
  const overrides = input.overrides ?? [];

  const textLower = `${title} ${url}`.toLowerCase();
  const extractedMap = new Map<string, ExtractedTopic>();

  const removedIds = new Set<string>();
  const renameMap = new Map<string, { name: string; categoryId?: string }>();
  const customAdditions: TopicOverrideRecord[] = [];

  for (const ov of overrides) {
    const appliesToDomain = ov.domain === '*' || ov.domain === domain;
    if (!appliesToDomain) continue;
    if (ov.action === 'remove') {
      removedIds.add(ov.topicId);
    } else if (ov.action === 'rename' && ov.topicName) {
      renameMap.set(ov.topicId, { name: ov.topicName, categoryId: ov.categoryId });
    } else if (ov.action === 'add' && ov.domain === domain && ov.topicName) {
      customAdditions.push(ov);
    }
  }

  // Track character ranges consumed by longer phrases so sub-phrases aren't duplicated redundantly
  let workingText = textLower;

  for (const { alias, def } of SORTED_ALIASES) {
    if (alias.length < 2) continue;
    const regex = new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i');
    if (regex.test(workingText)) {
      if (!removedIds.has(def.id)) {
        const existing = extractedMap.get(def.id);
        if (existing) {
          if (!existing.matchedTerms.includes(alias)) {
            existing.matchedTerms.push(alias);
          }
        } else {
          extractedMap.set(def.id, {
            id: def.id,
            name: def.name,
            categoryId: def.categoryId,
            parentTopicId: def.parentTopicId,
            role: extractedMap.size === 0 ? 'primary' : 'secondary',
            matchedTerms: [alias],
            confidence: alias.includes(' ') ? 0.92 : 0.84,
          });
        }
      }
      // Blank matched phrase to avoid duplicate overlapping sub-tokens
      workingText = workingText.replace(new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'gi'), ' ');
    }
  }

  // Contextual rule inferences (e.g., "understanding mutual funds" -> Investing; "travel itinerary" -> Travel Planning; "performance optimization" -> Frontend Development if React present)
  if (
    extractedMap.has('mutual-funds') &&
    /\b(understanding|guide|basics|invest|investing)\b/i.test(textLower) &&
    !extractedMap.has('investing') &&
    !removedIds.has('investing')
  ) {
    extractedMap.set('investing', {
      id: 'investing',
      name: 'Investing',
      categoryId: 'finance',
      role: 'secondary',
      matchedTerms: ['investing context'],
      confidence: 0.78,
    });
  }

  if (
    extractedMap.has('switzerland') &&
    /\b(travel|trip|itinerary|vacation|rail)\b/i.test(textLower) &&
    !extractedMap.has('travel-planning') &&
    !removedIds.has('travel-planning')
  ) {
    extractedMap.set('travel-planning', {
      id: 'travel-planning',
      name: 'Travel Planning',
      categoryId: 'travel',
      role: 'secondary',
      matchedTerms: ['travel itinerary'],
      confidence: 0.86,
    });
  }

  // If title is purely generic (e.g., "Home", "Login", "Dashboard") and no canonical match was found,
  // avoid extracting garbage word tokens.
  const strippedTokens = title
    .split(/[\s|—–\-:/()[\],]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !isGenericStopword(t));

  if (extractedMap.size === 0 && strippedTokens.length > 0 && strippedTokens.length <= 4) {
    // Only promote domain-anchored or cleanly capitalized proper nouns if not generic
    for (const token of strippedTokens) {
      if (/^[A-Z][a-zA-Z0-9]+$/.test(token)) {
        const normalized = normalizeTopicTerm(token, input.categoryId ?? 'other');
        if (normalized && !removedIds.has(normalized.id) && !extractedMap.has(normalized.id)) {
          extractedMap.set(normalized.id, {
            id: normalized.id,
            name: normalized.name,
            categoryId: normalized.categoryId,
            parentTopicId: normalized.parentTopicId,
            role: extractedMap.size === 0 ? 'primary' : 'secondary',
            matchedTerms: [token],
            confidence: 0.62,
          });
          if (extractedMap.size >= 2) break;
        }
      }
    }
  }

  // Apply user custom domain topic additions
  for (const custom of customAdditions) {
    if (removedIds.has(custom.topicId)) continue;
    if (!extractedMap.has(custom.topicId)) {
      extractedMap.set(custom.topicId, {
        id: custom.topicId,
        name: custom.topicName!,
        categoryId: custom.categoryId ?? input.categoryId ?? 'other',
        role: extractedMap.size === 0 ? 'primary' : 'secondary',
        matchedTerms: ['user-added'],
        confidence: 1.0,
      });
    }
  }

  // Apply user renames / corrections
  const finalTopics: ExtractedTopic[] = [];
  const seenFinalIds = new Set<string>();

  for (const topic of extractedMap.values()) {
    const renamed = renameMap.get(topic.id);
    if (renamed) {
      const normalized = normalizeTopicTerm(
        renamed.name,
        renamed.categoryId ?? topic.categoryId
      );
      const targetId =
        normalized && normalized.id !== topic.id
          ? normalized.id
          : toTopicSlug(renamed.name) || topic.id;
      const targetName =
        normalized && normalized.id !== topic.id ? normalized.name : renamed.name.trim();
      if (targetId && !seenFinalIds.has(targetId) && !removedIds.has(targetId)) {
        seenFinalIds.add(targetId);
        finalTopics.push({
          ...topic,
          id: targetId,
          name: targetName,
          categoryId: normalized?.categoryId ?? topic.categoryId,
          parentTopicId: normalized && normalized.id !== topic.id ? normalized.parentTopicId : topic.parentTopicId,
          confidence: 1.0,
        });
      }
    } else if (!seenFinalIds.has(topic.id)) {
      seenFinalIds.add(topic.id);
      finalTopics.push(topic);
    }
  }

  // Ensure first topic is primary and subsequent are secondary, cap at 5 per visit
  return finalTopics.slice(0, 5).map((t, idx) => ({
    ...t,
    role: idx === 0 ? 'primary' : 'secondary',
  }));
}
