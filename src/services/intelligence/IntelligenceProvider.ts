import type { DateRangeBounds } from '../analytics/analytics.types';
import type {
  CategoryOverrideRecord,
  ClassificationInput,
  ClassificationResult,
  Domain,
  ExtractedTopic,
  InterestAnalysisReport,
  PageTopicRecord,
  Topic,
  TopicOverrideRecord,
  Visit,
} from './intelligence.types';
import type { TopicExtractionInput } from './topic-extraction.service';

export interface InterestAnalysisContext {
  currentPageTopics: PageTopicRecord[];
  previousPageTopics: PageTopicRecord[];
  currentVisits: Visit[];
  topicsCatalog: Topic[];
  domainsCatalog: Domain[];
  categoryOverrides: CategoryOverrideRecord[];
  topicOverrides: TopicOverrideRecord[];
  bounds: DateRangeBounds;
  categoryFilter?: string | null;
}

/**
 * Provider abstraction separating local deterministic intelligence
 * from any future opt-in cloud intelligence implementation.
 */
export interface IntelligenceProvider {
  readonly providerId: string;
  readonly name: string;
  readonly isLocalOnly: boolean;

  classifyPage(input: ClassificationInput): ClassificationResult;
  extractTopics(input: TopicExtractionInput): ExtractedTopic[];
  analyzeInterests(context: InterestAnalysisContext): InterestAnalysisReport;
}
