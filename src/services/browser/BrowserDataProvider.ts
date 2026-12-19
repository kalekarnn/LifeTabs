import type {
  ActiveTabContext,
  ActivityPageQuery,
  ActivityPageResult,
  AssistantSettings,
  AssistantWorkspaceData,
  CollectionStatus,
  Conversation,
  ConversationMessage,
  DashboardSnapshot,
  DateFilterState,
  DiscoverDashboardData,
  DiscoveryFeedbackType,
  DiscoveryPreferences,
  DomainDetailData,
  ExtensionSettings,
  ImportProgress,
  JourneyDashboardData,
  JourneyProgressPeriod,
  MemoryCollection,
  MemoryDetailData,
  MemoryItem,
  MemoryRediscoveryReport,
  MemorySearchQuery,
  MemorySearchResult,
  MemoryTagWithCount,
  RuntimeMode,
  SaveMemoryInput,
  UniverseGraphData,
  UniverseGraphFilter,
  UniverseNodeDetail,
} from '../../types/lifetabs';

import type {
  BackupImportMode,
  BackupImportResult,
  BackupValidationResult,
} from '../backup/backup.service';

export interface SyncStatusResponse {
  importedCount: number;
  processedCount: number;
  syncedAt: number;
  cancelled?: boolean;
  message: string;
}

export type { BackupImportMode, BackupImportResult, BackupValidationResult };

export interface BrowserDataProvider {
  readonly mode: RuntimeMode;
  getEnvironmentLabel(): string;
  getHistoryPermissionStatus(): Promise<boolean>;
  requestHistoryPermission(): Promise<boolean>;
  getCollectionStatus(): Promise<CollectionStatus>;
  getDashboardSnapshot(filter: DateFilterState): Promise<DashboardSnapshot>;
  queryRecentActivity(query: ActivityPageQuery): Promise<ActivityPageResult>;
  getDomainDetail(domain: string, filter: DateFilterState): Promise<DomainDetailData | null>;
  updateDomainCategory(domain: string, categoryId: string): Promise<void>;
  resetDomainOverride(domain: string): Promise<void>;
  setDomainIntelligenceExcluded(domain: string, excluded: boolean): Promise<void>;
  addCustomTopicForDomain(domain: string, topicName: string, categoryId?: string): Promise<void>;
  removeTopicForDomain(domain: string, topicId: string): Promise<void>;
  renameTopic(domain: string, oldTopicId: string, newTopicName: string): Promise<void>;
  toggleTopicImportant(topicId: string, important: boolean): Promise<void>;
  reprocessIntelligence(): Promise<void>;

  // Phase 5: My Memory & Personal Knowledge Base
  queryMemories(query: MemorySearchQuery): Promise<MemorySearchResult>;
  getMemoryDetail(normalizedUrl: string): Promise<MemoryDetailData | null>;
  getMemoryRediscovery(): Promise<MemoryRediscoveryReport>;
  listMemoryTags(): Promise<MemoryTagWithCount[]>;
  listMemoryCollections(): Promise<MemoryCollection[]>;
  saveMemory(input: SaveMemoryInput): Promise<MemoryItem>;
  togglePinMemory(memoryId: string, isPinned: boolean): Promise<void>;
  unsaveMemory(memoryId: string): Promise<void>;
  deleteMemoryPermanently(memoryId: string): Promise<void>;
  saveMemoryNote(memoryId: string, content: string): Promise<void>;
  deleteMemoryNote(memoryId: string): Promise<void>;
  addTagToMemory(memoryId: string, tagName: string): Promise<void>;
  removeTagFromMemory(memoryId: string, tagId: string): Promise<void>;
  renameMemoryTag(tagId: string, newName: string): Promise<void>;
  deleteUnusedMemoryTag(tagId: string): Promise<boolean>;
  createMemoryCollection(name: string, description?: string): Promise<MemoryCollection>;
  toggleMemoryCollection(memoryId: string, collectionId: string, assigned: boolean): Promise<void>;
  exportMemoriesJson(): Promise<string>;
  importMemoriesJson(json: string): Promise<{ importedMemories: number; importedTags: number }>;

  // Phase 6: My Universe — Visual Knowledge Graph
  getUniverseGraph(filter: UniverseGraphFilter): Promise<UniverseGraphData>;
  getUniverseNodeDetail(
    nodeId: string,
    filter: UniverseGraphFilter
  ): Promise<UniverseNodeDetail | null>;

  // Phase 7: My Journey — Gamification & Digital Growth
  getJourneyDashboard(period: JourneyProgressPeriod): Promise<JourneyDashboardData>;
  acknowledgeJourneyNotifications(achievementIds: string[]): Promise<void>;
  resetJourneyStats(): Promise<void>;

  // Phase 8: Discover — Personalized Discoveries & Weekly Intelligence
  getDiscoverDashboard(forceRefresh?: boolean): Promise<DiscoverDashboardData>;
  submitDiscoveryFeedback(
    discoveryId: string,
    feedbackType: DiscoveryFeedbackType
  ): Promise<DiscoverDashboardData>;
  markDiscoveriesRead(discoveryIds: string[]): Promise<void>;
  getDiscoveryPreferences(): Promise<DiscoveryPreferences>;
  updateDiscoveryPreferences(
    partial: Partial<DiscoveryPreferences>
  ): Promise<DiscoveryPreferences>;
  clearDiscoveryHistory(): Promise<DiscoverDashboardData>;

  // Phase 9: LifeTabs AI — Personal Browsing Assistant
  getAssistantWorkspace(conversationId?: string | null): Promise<AssistantWorkspaceData>;
  createAssistantConversation(title?: string): Promise<Conversation>;
  renameAssistantConversation(conversationId: string, title: string): Promise<Conversation | null>;
  deleteAssistantConversation(conversationId: string): Promise<void>;
  clearAssistantConversations(): Promise<void>;
  askAssistant(
    question: string,
    conversationId?: string | null
  ): Promise<{
    conversationId: string;
    userMessage: ConversationMessage;
    assistantMessage: ConversationMessage;
  }>;
  askAssistantStream(
    question: string,
    conversationId?: string | null,
    options?: {
      signal?: AbortSignal;
      onEvent?: (update: import('../assistant/assistant.service').AssistantStreamUpdate) => void;
    }
  ): Promise<{
    conversationId: string;
    userMessage: ConversationMessage;
    assistantMessage: ConversationMessage;
  } | null>;
  regenerateAssistantAnswer(conversationId: string): Promise<ConversationMessage | null>;
  getAssistantSettings(): Promise<AssistantSettings>;
  updateAssistantSettings(partial: Partial<AssistantSettings>): Promise<AssistantSettings>;
  dismissAssistantSuggestion(suggestionId: string): Promise<AssistantSettings>;

  getSettings(): Promise<ExtensionSettings>;
  updateSettings(partial: Partial<ExtensionSettings>): Promise<ExtensionSettings>;
  startInitialImport(
    importRangeDays: number,
    onProgress?: (progress: ImportProgress) => void,
    signal?: AbortSignal
  ): Promise<SyncStatusResponse>;
  syncHistory(): Promise<SyncStatusResponse>;
  getActiveTabContext(): Promise<ActiveTabContext | null>;
  openExtensionPage(page: 'dashboard' | 'options' | 'newtab'): Promise<void>;
  subscribeToUpdates(onUpdate: () => void): () => void;
  exportLocalData(): Promise<string>;
  validateBackupImport(json: string): Promise<BackupValidationResult>;
  importLocalData(json: string, mode: BackupImportMode): Promise<BackupImportResult>;
  clearLocalData(): Promise<void>;
}
