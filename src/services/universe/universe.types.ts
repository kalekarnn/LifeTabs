export type {
  Category,
  CategoryOverrideRecord,
  DateFilterState,
  DateRangePreset,
  Domain,
  MemoryCollection,
  MemoryItem,
  MemoryNote,
  MemoryTag,
  MemoryTagRelation,
  PageTopicRecord,
  SavedMemory,
  Topic,
  TopicOverrideRecord,
  UniverseActivityFilter,
  UniverseClusterSummary,
  UniverseConnectedSummary,
  UniverseEdge,
  UniverseEdgeType,
  UniverseGraphData,
  UniverseGraphFilter,
  UniverseGraphMetrics,
  UniverseNode,
  UniverseNodeDetail,
  UniverseNodeType,
  UniverseThresholdConfig,
  UniverseTimelinePoint,
  UniverseViewMode,
  Visit,
} from '../../types/lifetabs';

export interface UniverseBuildSourceRecords {
  visits: import('../../types/lifetabs').Visit[];
  domains: import('../../types/lifetabs').Domain[];
  categories: import('../../types/lifetabs').Category[];
  topics: import('../../types/lifetabs').Topic[];
  categoryOverrides: import('../../types/lifetabs').CategoryOverrideRecord[];
  topicOverrides: import('../../types/lifetabs').TopicOverrideRecord[];
  savedMemories: import('../../types/lifetabs').SavedMemory[];
  memoryNotes: import('../../types/lifetabs').MemoryNote[];
  memoryTags: import('../../types/lifetabs').MemoryTag[];
  memoryTagRelations: import('../../types/lifetabs').MemoryTagRelation[];
  excludedDomains: string[];
  earliestVisitTime?: number;
}
