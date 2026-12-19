import type {
  Category,
  CategoryOverrideRecord,
  DiscoverDashboardData,
  DiscoverFeedSections,
  Discovery,
  DiscoveryConfidence,
  DiscoveryEvidence,
  DiscoveryEvidencePage,
  DiscoveryFeedback,
  DiscoveryFeedbackType,
  DiscoveryFeedSection,
  DiscoveryFrequency,
  DiscoveryPreferences,
  DiscoveryRunMetadata,
  DiscoveryStatus,
  DiscoveryType,
  Domain,
  ExtensionSettings,
  InterestAnalysisReport,
  JourneyMilestone,
  MonthlyIntelligenceReport,
  PageTopicRecord,
  PeriodComparison,
  SavedMemory,
  Topic,
  TopicOverrideRecord,
  TopicPairRelationship,
  Visit,
  WeeklyIntelligenceReport,
} from '../../types/lifetabs';

export type {
  DiscoverDashboardData,
  DiscoverFeedSections,
  Discovery,
  DiscoveryConfidence,
  DiscoveryEvidence,
  DiscoveryEvidencePage,
  DiscoveryFeedback,
  DiscoveryFeedbackType,
  DiscoveryFeedSection,
  DiscoveryFrequency,
  DiscoveryPreferences,
  DiscoveryRunMetadata,
  DiscoveryStatus,
  DiscoveryType,
  ExtensionSettings,
  MonthlyIntelligenceReport,
  WeeklyIntelligenceReport,
};

export interface DiscoveryFeedbackProfile {
  typeWeights: Map<DiscoveryType, number>;
  categoryWeights: Map<string, number>;
  topicWeights: Map<string, number>;
  totalFeedbackCount: number;
}

export interface DiscoverSourceRecords {
  visits: Visit[];
  pageTopics: PageTopicRecord[];
  topicsCatalog: Topic[];
  domainsCatalog: Domain[];
  categories: Category[];
  categoryOverrides: CategoryOverrideRecord[];
  topicOverrides: TopicOverrideRecord[];
  savedMemories: SavedMemory[];
  milestones: JourneyMilestone[];
  feedbackRecords: DiscoveryFeedback[];
  existingDiscoveries: Discovery[];
  preferences: DiscoveryPreferences;
  nowMs?: number;
}

export interface DiscoveryGenerationContext {
  nowMs: number;
  weekKey: string;
  monthKey: string;
  recent7Start: number;
  prev7Start: number;
  recent30Start: number;
  prev30Start: number;
  recentVisits7: Visit[];
  prevVisits7: Visit[];
  recentVisits30: Visit[];
  prevVisits30: Visit[];
  allEligibleVisits: Visit[];
  interestReport7: InterestAnalysisReport;
  interestReport30: InterestAnalysisReport;
  topicsMap: Map<string, Topic>;
  categoryMap: Map<string, Category>;
  savedMemories: SavedMemory[];
  savedByUrl: Map<string, SavedMemory>;
  milestones: JourneyMilestone[];
  excludedDomainsSet: Set<string>;
  hiddenCategoriesSet: Set<string>;
}

export interface DiscoveryCandidate extends Omit<Discovery, 'status' | 'userFeedback'> {
  baseQualityScore: number;
  entityKeys: string[];
}

export type DiscoverPair = TopicPairRelationship;
export type DiscoverComparison = PeriodComparison;
