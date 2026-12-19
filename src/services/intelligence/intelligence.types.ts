export type {
  Category,
  CategoryOverrideRecord,
  ClassificationMethod,
  ClassificationResult,
  Domain,
  DomainFeedbackItem,
  ExplorationBreadthSummary,
  ExtractedTopic,
  IntelligenceMetadataRecord,
  InterestAnalysisReport,
  PageTopicRecord,
  RevisitPatternItem,
  StructuredInsight,
  Topic,
  TopicOverrideRecord,
  TopicPairRelationship,
  TopicStatus,
  TopicSummaryItem,
  TopicTimelinePoint,
  Visit,
} from '../../types/lifetabs';

export interface ClassificationInput {
  domain: string;
  title?: string;
  url?: string;
  manualOverride?: {
    categoryId: string;
    excludedFromIntelligence: boolean;
    isConfirmed: boolean;
  } | null;
  confirmedDomainCategoryId?: string | null;
}

export interface DomainRuleMatch {
  categoryId: string;
  secondaryCategoryId?: string;
  strength: 'strong' | 'multi_purpose';
  matchedPattern: string;
}

export interface KeywordCandidate {
  categoryId: string;
  score: number;
  matchedKeywords: string[];
}
