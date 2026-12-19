import type {
  AssistantSuggestedQuestion,
  MemoryItem,
  Topic,
  Visit,
} from '../../types/lifetabs';
import { isDomainExcluded } from '../privacy/urlProcessor';

const DAY_MS = 24 * 60 * 60 * 1000;

const SENSITIVE_SUGGESTION_TERMS = /\b(health|medical|symptom|clinic|diagnosis|therapy|debt|loan)\b/i;

/**
 * Generates personalized suggested questions grounded in actual local browsing data,
 * avoiding sensitive inferences and respecting dismissed suggestions.
 */
export function generateSuggestedQuestions(options: {
  visits: Visit[];
  topicsCatalog: Topic[];
  savedMemories: Array<Pick<MemoryItem, 'domain' | 'categoryId' | 'categoryName' | 'topicNames' | 'title' | 'lastVisitedAt'>>;
  excludedDomains: string[];
  dismissedIds: string[];
  nowMs?: number;
}): AssistantSuggestedQuestion[] {
  const nowMs = options.nowMs ?? Date.now();
  const dismissed = new Set(options.dismissedIds);
  const eligibleVisits = options.visits.filter(
    (v) => !v.isExcluded && !isDomainExcluded(v.domain, options.excludedDomains)
  );

  const suggestions: AssistantSuggestedQuestion[] = [];
  const usedQuestions = new Set<string>();

  const pushSuggestion = (s: AssistantSuggestedQuestion) => {
    if (dismissed.has(s.id)) return;
    if (usedQuestions.has(s.question.toLowerCase())) return;
    if (SENSITIVE_SUGGESTION_TERMS.test(s.question)) return;
    usedQuestions.add(s.question.toLowerCase());
    suggestions.push(s);
  };

  if (eligibleVisits.length > 0) {
    // 1. Recent week research summary
    const cutoff7d = nowMs - 7 * DAY_MS;
    const recentVisits = eligibleVisits.filter((v) => v.visitTime >= cutoff7d);
    if (recentVisits.length > 0) {
      pushSuggestion({
        id: 'sug_this_week',
        question: 'What did I research this week?',
        rationale: `${recentVisits.length} visits recorded in the last 7 days`,
        intent: 'TIME_RANGE_SUMMARY',
        categoryLabel: 'Weekly summary',
      });
    }

    // 2. Top revisited / active topic comparison
    const topicFreq = new Map<string, number>();
    const cutoff14d = nowMs - 14 * DAY_MS;
    for (const v of eligibleVisits) {
      if (v.visitTime >= cutoff14d) {
        for (const tid of v.topicIds ?? []) {
          topicFreq.set(tid, (topicFreq.get(tid) ?? 0) + 1);
        }
      }
    }
    const topicNameById = new Map(options.topicsCatalog.map((t) => [t.id, t.name]));
    const topRecentTopic = Array.from(topicFreq.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topRecentTopic && topRecentTopic[1] >= 2) {
      const tName = topicNameById.get(topRecentTopic[0]) ?? topRecentTopic[0];
      pushSuggestion({
        id: `sug_topic_${topRecentTopic[0]}`,
        question: `What websites did I visit about ${tName}?`,
        rationale: `${topRecentTopic[1]} recent visits on ${tName}`,
        intent: 'TOPIC_SEARCH',
        categoryLabel: 'Topic recall',
      });
    }

    // 3. New or emerging topic detected
    const newestTopic = [...options.topicsCatalog]
      .filter((t) => (t.firstSeenAt ?? 0) >= nowMs - 14 * DAY_MS && t.visitCount >= 2)
      .sort((a, b) => (b.firstSeenAt ?? 0) - (a.firstSeenAt ?? 0))[0];
    if (newestTopic) {
      pushSuggestion({
        id: `sug_related_${newestTopic.id}`,
        question: `Show me websites related to ${newestTopic.name}.`,
        rationale: `Recently explored topic (${newestTopic.visitCount} visits)`,
        intent: 'RELATED_CONTENT',
        categoryLabel: 'Related pages',
      });
    }

    // 4. Forgotten page rediscovery (> 14 days untouched)
    const olderVisits = eligibleVisits.filter((v) => v.visitTime < nowMs - 14 * DAY_MS);
    if (olderVisits.length > 0) {
      pushSuggestion({
        id: 'sug_rediscover',
        question: "Find a website I visited several weeks ago but haven't revisited.",
        rationale: `${olderVisits.length} earlier visits eligible for rediscovery`,
        intent: 'PAGE_REDISCOVERY',
        categoryLabel: 'Rediscovery',
      });
    }

    // 5. 30-day interest shift
    pushSuggestion({
      id: 'sug_trends_30d',
      question: 'What changed in my interests over the last 30 days?',
      rationale: 'Compares your recent browsing focus against the prior period',
      intent: 'TREND_ANALYSIS',
      categoryLabel: 'Interest trends',
    });
  }

  // 6. Saved memories by top non-sensitive category
  if (options.savedMemories.length > 0) {
    const catCounts = new Map<string, number>();
    for (const m of options.savedMemories) {
      if (m.categoryId === 'health-fitness' || m.categoryId === 'other') continue;
      catCounts.set(m.categoryName, (catCounts.get(m.categoryName) ?? 0) + 1);
    }
    const topCat = Array.from(catCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topCat) {
      pushSuggestion({
        id: `sug_saved_${topCat[0].toLowerCase().replace(/\s+/g, '_')}`,
        question: `Find the articles I saved about ${topCat[0].toLowerCase()}.`,
        rationale: `${topCat[1]} saved memor${topCat[1] === 1 ? 'y' : 'ies'} in ${topCat[0]}`,
        intent: 'MEMORY_SEARCH',
        categoryLabel: 'Saved memory',
      });
    } else {
      pushSuggestion({
        id: 'sug_saved_all',
        question: 'Show my saved articles and bookmarks.',
        rationale: `${options.savedMemories.length} saved memories in My Memory`,
        intent: 'MEMORY_SEARCH',
        categoryLabel: 'Saved memory',
      });
    }
  }

  // Helpful neutral fallbacks if browsing history is very sparse
  if (suggestions.length < 3) {
    const defaults: AssistantSuggestedQuestion[] = [
      {
        id: 'sug_default_topics',
        question: 'Which topics have I explored most frequently?',
        rationale: 'Ranks your top recurring topics',
        intent: 'INTEREST_ANALYSIS',
      },
      {
        id: 'sug_default_30d',
        question: 'Summarize my last 30 days.',
        rationale: 'Overview of recent research, domains, and categories',
        intent: 'TIME_RANGE_SUMMARY',
      },
    ];
    for (const d of defaults) {
      if (suggestions.length >= 5) break;
      pushSuggestion(d);
    }
  }

  return suggestions.slice(0, 5);
}
