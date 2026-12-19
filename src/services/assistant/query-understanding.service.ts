import type {
  AssistantFollowUpContext,
  AssistantQueryPlan,
  Category,
  Topic,
} from '../../types/lifetabs';
import { extractEntitiesFromQuery } from './entity-extraction.service';
import { classifyQueryIntent } from './intent-classifier.service';
import { buildAndValidateQueryPlan } from './query-planner.service';

export function understandAssistantQuery(options: {
  question: string;
  topicsCatalog?: Topic[];
  categories?: Category[];
  knownDomains?: string[];
  followUpContext?: AssistantFollowUpContext | null;
  nowMs?: number;
}): AssistantQueryPlan {
  const cleaned = options.question.trim();
  if (!cleaned) {
    throw new Error('Please enter a question about your browsing history or saved memories.');
  }

  const entities = extractEntitiesFromQuery(cleaned, {
    topicsCatalog: options.topicsCatalog,
    categories: options.categories,
    knownDomains: options.knownDomains,
    nowMs: options.nowMs,
  });

  const classification = classifyQueryIntent(
    cleaned,
    entities,
    options.followUpContext
  );

  return buildAndValidateQueryPlan({
    rawQuery: cleaned,
    entities,
    classification,
    followUpContext: options.followUpContext,
    nowMs: options.nowMs,
  });
}
