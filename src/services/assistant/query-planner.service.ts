import {
  AssistantQueryPlanSchema,
  type AssistantFollowUpContext,
  type AssistantQueryPlan,
  type AssistantResultType,
} from '../../types/lifetabs';
import type { ExtractedQueryEntities } from './entity-extraction.service';
import type { IntentClassificationResult } from './intent-classifier.service';

const DAY_MS = 24 * 60 * 60 * 1000;

function inferResultType(
  intent: AssistantQueryPlan['intent']
): AssistantResultType {
  switch (intent) {
    case 'MEMORY_SEARCH':
      return 'memories';
    case 'TOPIC_SEARCH':
    case 'INTEREST_ANALYSIS':
      return 'topics';
    case 'DOMAIN_SEARCH':
      return 'domains';
    case 'CATEGORY_ANALYSIS':
      return 'categories';
    case 'TIME_RANGE_SUMMARY':
    case 'TREND_ANALYSIS':
      return 'summary';
    case 'HISTORY_SEARCH':
    case 'PAGE_REDISCOVERY':
    case 'RELATED_CONTENT':
      return 'pages';
    default:
      return 'mixed';
  }
}

/**
 * Constructs and strictly validates an AssistantQueryPlan against AssistantQueryPlanSchema.
 * Never derives executable code or raw query strings from user input.
 */
export function buildAndValidateQueryPlan(options: {
  rawQuery: string;
  entities: ExtractedQueryEntities;
  classification: IntentClassificationResult;
  followUpContext?: AssistantFollowUpContext | null;
  nowMs?: number;
}): AssistantQueryPlan {
  const nowMs = options.nowMs ?? Date.now();
  const { entities, classification, followUpContext } = options;

  let dateRange = entities.dateRange;
  if (!dateRange && classification.isFollowUp && followUpContext?.lastDateRange) {
    dateRange = followUpContext.lastDateRange;
  } else if (!dateRange && (classification.intent === 'TREND_ANALYSIS' || classification.intent === 'TIME_RANGE_SUMMARY')) {
    const d = new Date(nowMs);
    const todayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
    dateRange = {
      start: todayStart - 29 * DAY_MS,
      end: nowMs,
      label: 'Last 30 days',
      presetHint: '30d',
      isExplicit: false,
    };
  } else if (!dateRange && classification.intent === 'PAGE_REDISCOVERY') {
    dateRange = {
      start: nowMs - 365 * DAY_MS,
      end: nowMs,
      label: 'Up to 365 days',
      isExplicit: false,
    };
  }

  const candidatePlan: AssistantQueryPlan = {
    intent: classification.intent,
    rawQuery: options.rawQuery.trim().slice(0, 600),
    normalizedQuery: entities.normalizedQuery.slice(0, 600),
    searchTerms: entities.searchTerms.slice(0, 16),
    topicIds:
      entities.topicIds.length > 0
        ? entities.topicIds
        : classification.isFollowUp && followUpContext
        ? followUpContext.topicIds.slice(0, 12)
        : [],
    topicNames: entities.topicNames.slice(0, 12),
    categoryIds:
      entities.categoryIds.length > 0
        ? entities.categoryIds
        : classification.isFollowUp && followUpContext && classification.followUpAction !== 'filter_topic'
        ? followUpContext.categoryIds.slice(0, 10)
        : [],
    domains:
      entities.domains.length > 0
        ? entities.domains
        : classification.isFollowUp && followUpContext && classification.followUpAction === 'revisit_sort'
        ? followUpContext.domains.slice(0, 10)
        : [],
    dateRange,
    resultType: inferResultType(classification.intent),
    filters: {
      savedOnly: classification.savedOnly,
      pinnedOnly: classification.pinnedOnly,
      ...(classification.revisitMinCount ? { revisitMinCount: classification.revisitMinCount } : {}),
      ...(classification.rediscoverMinAgeDays
        ? { rediscoverMinAgeDays: classification.rediscoverMinAgeDays }
        : {}),
    },
    sortBy: classification.sortBy,
    limit: classification.intent === 'TIME_RANGE_SUMMARY' ? 8 : 10,
    isFollowUp: classification.isFollowUp,
    ...(classification.followUpAction ? { followUpAction: classification.followUpAction } : {}),
  };

  return AssistantQueryPlanSchema.parse(candidatePlan);
}
