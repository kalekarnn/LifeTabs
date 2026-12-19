import type {
  AssistantFollowUpAction,
  AssistantFollowUpContext,
  AssistantIntent,
} from './assistant.types';
import type { ExtractedQueryEntities } from './entity-extraction.service';

export interface IntentClassificationResult {
  intent: AssistantIntent;
  isFollowUp: boolean;
  followUpAction?: AssistantFollowUpAction;
  savedOnly: boolean;
  pinnedOnly: boolean;
  revisitMinCount?: number;
  rediscoverMinAgeDays?: number;
  sortBy: 'relevance' | 'recency' | 'frequency' | 'oldest';
}

export function classifyQueryIntent(
  rawQuery: string,
  entities: ExtractedQueryEntities,
  followUpContext?: AssistantFollowUpContext | null
): IntentClassificationResult {
  const q = rawQuery.trim().toLowerCase();

  const negatedSave = /\b(forgot to save|haven'?t saved|didn'?t save|never saved|not saved)\b/.test(q);
  const savedOnly =
    !negatedSave && /\b(saved|save|bookmarked|bookmark|memories|memory|pinned)\b/.test(q);
  const pinnedOnly = /\bpinned\b/.test(q);

  // 1. Follow-up detection when prior conversation context exists
  if (followUpContext && followUpContext.referencedUrls.length > 0) {
    const referencesPrior =
      /\b(which ones?|those|these|them|the ones|among those|from that|from those|(?:show|list|give)\s+(?:me\s+)?only|filter|only\s+show|narrow)\b/.test(
        q
      ) ||
      (/^(only|just)\s+/i.test(q) && q.split(/\s+/).length <= 5);

    if (referencesPrior) {
      if (/\b(revisit|revisited|most visited|often|frequent|frequently|top)\b/.test(q)) {
        return {
          intent: followUpContext.lastIntent,
          isFollowUp: true,
          followUpAction: 'revisit_sort',
          savedOnly: savedOnly || followUpContext.savedOnly,
          pinnedOnly,
          sortBy: 'frequency',
        };
      }
      if (savedOnly) {
        return {
          intent: 'MEMORY_SEARCH',
          isFollowUp: true,
          followUpAction: 'filter_saved',
          savedOnly: true,
          pinnedOnly,
          sortBy: 'relevance',
        };
      }
      if (/\b(summarize|summary|recap|explain)\b/.test(q)) {
        return {
          intent: 'TIME_RANGE_SUMMARY',
          isFollowUp: true,
          followUpAction: 'summarize',
          savedOnly: savedOnly || followUpContext.savedOnly,
          pinnedOnly,
          sortBy: 'relevance',
        };
      }
      if (entities.domains.length > 0) {
        return {
          intent: 'DOMAIN_SEARCH',
          isFollowUp: true,
          followUpAction: 'filter_domain',
          savedOnly: savedOnly || followUpContext.savedOnly,
          pinnedOnly,
          sortBy: 'relevance',
        };
      }
      if (entities.categoryIds.length > 0 && entities.topicIds.length === 0) {
        return {
          intent: 'CATEGORY_ANALYSIS',
          isFollowUp: true,
          followUpAction: 'filter_category',
          savedOnly: savedOnly || followUpContext.savedOnly,
          pinnedOnly,
          sortBy: 'relevance',
        };
      }
      return {
        intent: entities.topicIds.length > 0 ? 'TOPIC_SEARCH' : followUpContext.lastIntent,
        isFollowUp: true,
        followUpAction: entities.topicIds.length > 0 ? 'filter_topic' : 'refine',
        savedOnly: savedOnly || followUpContext.savedOnly,
        pinnedOnly,
        sortBy: 'relevance',
      };
    }
  }

  // 2. Page Rediscovery ("Find a website I visited several weeks ago", "forgot to save")
  if (
    negatedSave ||
    /\b(haven'?t revisited|haven'?t visited|not revisited|forgotten|rediscover|old page|weeks ago|months ago)\b/.test(
      q
    )
  ) {
    return {
      intent: 'PAGE_REDISCOVERY',
      isFollowUp: false,
      savedOnly: false,
      pinnedOnly: false,
      rediscoverMinAgeDays: 14,
      sortBy: 'oldest',
    };
  }

  // 3. Related Content ("Show me websites related to MCP servers", "similar to my saved MCP memory")
  if (
    /\b(related to|similar to|connected to|associated with)\b/.test(q) &&
    (entities.topicIds.length > 0 || entities.searchTerms.length > 0 || savedOnly)
  ) {
    return {
      intent: 'RELATED_CONTENT',
      isFollowUp: false,
      savedOnly: false,
      pinnedOnly: false,
      sortBy: 'relevance',
    };
  }

  // 4. Saved Memory search ("Find the articles I saved about investing", "Which pages did I save about cloud architecture?")
  if (savedOnly) {
    return {
      intent: 'MEMORY_SEARCH',
      isFollowUp: false,
      savedOnly: true,
      pinnedOnly,
      sortBy: /\brecent\b|\blast\b/.test(q) ? 'recency' : 'relevance',
    };
  }

  // 5. Trend Analysis ("What changed in my interests over the last 30 days?", "trending", "rising", "growing")
  if (
    /\b(changed|change|shift|shifted|trending|trend|trends|rising|growing|emerging|declining|compare|comparison)\b/.test(
      q
    )
  ) {
    return {
      intent: 'TREND_ANALYSIS',
      isFollowUp: false,
      savedOnly: false,
      pinnedOnly: false,
      sortBy: 'frequency',
    };
  }

  // 6. Interest Analysis ("Which topics have I explored most frequently?", "What topics am I exploring recently?", "main topics")
  if (
    /\b(topics?|interests?)\b/.test(q) &&
    /\b(most|frequent|frequently|top|main|exploring|explored|recurring|focused)\b/.test(q) &&
    entities.topicIds.length === 0
  ) {
    return {
      intent: 'INTEREST_ANALYSIS',
      isFollowUp: false,
      savedOnly: false,
      pinnedOnly: false,
      sortBy: 'frequency',
    };
  }

  // 7. Category Analysis ("Which categories...", "category breakdown")
  if (
    /\b(category|categories|breakdown|mix|distribution)\b/.test(q) ||
    (entities.categoryIds.length > 0 &&
      entities.topicIds.length === 0 &&
      !/\b(pages?|articles?|websites?|sites?|visited|what did i|history|search|find)\b/.test(q))
  ) {
    return {
      intent: 'CATEGORY_ANALYSIS',
      isFollowUp: false,
      savedOnly: false,
      pinnedOnly: false,
      sortBy: 'frequency',
    };
  }

  // 8. Time Range Summary ("Summarize my last 30 days", "What did I research this week?", "Summarize what I explored about LangChain this month")
  if (
    /\b(summarize|summary|recap|highlights)\b/.test(q) ||
    (/\boverview\b/.test(q) && entities.dateRange !== null) ||
    (/^what\s+did\s+i\s+(research|explore|browse|visit)\b/.test(q) &&
      entities.dateRange !== null &&
      entities.topicIds.length === 0 &&
      entities.domains.length === 0 &&
      entities.searchTerms.length === 0)
  ) {
    return {
      intent: 'TIME_RANGE_SUMMARY',
      isFollowUp: false,
      savedOnly: false,
      pinnedOnly: false,
      sortBy: 'frequency',
    };
  }

  // 9. Explicit Domain Search
  if (entities.domains.length > 0 && entities.topicIds.length === 0) {
    return {
      intent: 'DOMAIN_SEARCH',
      isFollowUp: false,
      savedOnly: false,
      pinnedOnly: false,
      sortBy: 'recency',
    };
  }

  // 10. Topic Search vs History Search
  if (
    entities.topicIds.length > 0 &&
    !/\b(what websites|what was that website|which pages|find the|show me websites)\b/.test(q)
  ) {
    return {
      intent: 'TOPIC_SEARCH',
      isFollowUp: false,
      savedOnly: false,
      pinnedOnly: false,
      sortBy: 'relevance',
    };
  }

  // 11. History Search when looking for pages/websites/articles or specific terms
  if (
    entities.topicIds.length > 0 ||
    entities.searchTerms.length > 0 ||
    entities.categoryIds.length > 0 ||
    /\b(website|websites|page|pages|article|articles|visited|find|search|show)\b/.test(q)
  ) {
    return {
      intent: 'HISTORY_SEARCH',
      isFollowUp: false,
      savedOnly: false,
      pinnedOnly: false,
      sortBy: /\brevisit|most|frequent\b/.test(q) ? 'frequency' : 'relevance',
    };
  }

  return {
    intent: 'GENERAL_BROWSING_QUESTION',
    isFollowUp: false,
    savedOnly: false,
    pinnedOnly: false,
    sortBy: 'relevance',
  };
}
