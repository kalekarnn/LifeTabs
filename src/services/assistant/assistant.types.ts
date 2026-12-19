import type {
  AssistantDateRange,
  AssistantFollowUpAction,
  AssistantFollowUpContext,
  AssistantIntent,
  AssistantMessageMetadata,
  AssistantMode,
  AssistantPrivacyPreferences,
  AssistantProviderId,
  AssistantQueryPlan,
  AssistantResponseSection,
  AssistantResultType,
  AssistantSettings,
  AssistantSortOrder,
  AssistantSourceReference,
  AssistantSuggestedQuestion,
  AssistantWorkspaceData,
  Category,
  CategoryOverrideRecord,
  Conversation,
  ConversationMessage,
  Domain,
  ExtensionSettings,
  MemoryCollection,
  MemoryNote,
  MemoryTag,
  MemoryTagRelation,
  PageTopicRecord,
  SavedMemory,
  Topic,
  TopicOverrideRecord,
  Visit,
} from '../../types/lifetabs';

export type {
  AssistantDateRange,
  AssistantFollowUpAction,
  AssistantFollowUpContext,
  AssistantIntent,
  AssistantMessageMetadata,
  AssistantMode,
  AssistantPrivacyPreferences,
  AssistantProviderId,
  AssistantQueryPlan,
  AssistantResponseSection,
  AssistantResultType,
  AssistantSettings,
  AssistantSortOrder,
  AssistantSourceReference,
  AssistantSuggestedQuestion,
  AssistantWorkspaceData,
  Conversation,
  ConversationMessage,
};

export interface AssistantRetrievalStats {
  totalMatchingVisits: number;
  totalMatchingPages: number;
  uniqueDomainsCount: number;
  savedMatchCount: number;
  topTopics: Array<{ id: string; name: string; visits: number }>;
  topDomains: Array<{ domain: string; visits: number }>;
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    color: string;
    visits: number;
    percentage: number;
  }>;
  emergingTopics: Array<{ id: string; name: string; visits: number; trendPercent: number | null }>;
  decliningTopics: Array<{ id: string; name: string; visits: number; trendPercent: number | null }>;
  connectedPairs: Array<{ aName: string; bName: string; coOccurrences: number }>;
  rediscoveryCount: number;
  dateLabel: string;
}

export interface AssistantRetrievalResult {
  plan: AssistantQueryPlan;
  sources: AssistantSourceReference[];
  stats: AssistantRetrievalStats;
  hasAnyHistory: boolean;
  insufficientData: boolean;
  priorSourcesUsed: boolean;
}

export interface AssistantSourceRecordsSnapshot {
  visits: Visit[];
  pageTopics: PageTopicRecord[];
  topicsCatalog: Topic[];
  domainsCatalog: Domain[];
  categories: Category[];
  categoryOverrides: CategoryOverrideRecord[];
  topicOverrides: TopicOverrideRecord[];
  savedMemories: SavedMemory[];
  memoryNotes: MemoryNote[];
  memoryTags: MemoryTag[];
  memoryTagRelations: MemoryTagRelation[];
  memoryCollections: MemoryCollection[];
  extensionSettings: ExtensionSettings;
  assistantSettings: AssistantSettings;
  nowMs?: number;
}
