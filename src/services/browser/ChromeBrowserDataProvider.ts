import { db, DEFAULT_SETTINGS, ensureSeededCategories } from '../../db/schema';
import {
  ExtensionSettingsSchema,
  type ActiveTabContext,
  type ActivityPageQuery,
  type ActivityPageResult,
  type AssistantSettings,
  type AssistantWorkspaceData,
  type CollectionStatus,
  type Conversation,
  type ConversationMessage,
  type DashboardSnapshot,
  type DateFilterState,
  type DiscoverDashboardData,
  type DiscoveryFeedbackType,
  type DiscoveryPreferences,
  type DomainDetailData,
  type ExtensionSettings,
  type ImportProgress,
  type JourneyDashboardData,
  type JourneyProgressPeriod,
  type MemoryCollection,
  type MemoryDetailData,
  type MemoryItem,
  type MemoryRediscoveryReport,
  type MemorySearchQuery,
  type MemorySearchResult,
  type MemoryTagWithCount,
  type SaveMemoryInput,
  type UniverseGraphData,
  type UniverseGraphFilter,
  type UniverseNodeDetail,
} from '../../types/lifetabs';
import {
  buildDashboardSnapshotFromDB,
  queryRecentActivityFromDB,
} from '../analytics/analytics.service';
import { resolveDateBounds } from '../analytics/comparison.service';
import {
  getDomainDetailFromDB,
  updateDomainCategoryInDB,
} from '../analytics/domain-analytics.service';
import {
  createChromeHistoryAdapter,
  runPaginatedHistoryImport,
} from '../history/historySyncService';
import {
  addCustomTopicForDomainInDB,
  removeTopicForDomainInDB,
  renameTopicInDB,
  resetDomainOverrideInDB,
  runIncrementalIntelligenceProcessing,
  setDomainIntelligenceExcludedInDB,
  toggleTopicImportantInDB,
} from '../intelligence/intelligence-orchestrator.service';
import {
  deleteMemoryNoteInDB,
  upsertMemoryNoteInDB,
} from '../memory/memory-notes.service';
import { getMemoryRediscoveryFromDB } from '../memory/memory-rediscovery.service';
import {
  getMemoryDetailFromDB,
  invalidateMemorySearchCache,
  queryMemoriesFromDB,
} from '../memory/memory-search.service';
import {
  addTagToMemoryInDB,
  deleteUnusedTagInDB,
  listAllTagsFromDB,
  removeTagFromMemoryInDB,
  renameTagInDB,
} from '../memory/memory-tags.service';
import {
  assignMemoryCollectionInDB,
  createCollectionInDB,
  deleteMemoryPermanentlyInDB,
  exportMemoriesJsonFromDB,
  importMemoriesJsonToDB,
  listCollectionsFromDB,
  saveMemoryInDB,
  togglePinMemoryInDB,
  unsaveMemoryInDB,
} from '../memory/memory.service';
import { processAndFilterUrl, sanitizeTitle } from '../privacy/urlProcessor';
import {
  acknowledgeAchievementNotificationsInDB,
  getJourneyDashboardFromDB,
  resetJourneyStatsInDB,
} from '../journey/journey.service';
import {
  clearDiscoverHistoryFromDB,
  getDiscoverDashboardFromDB,
  getDiscoveryPreferencesFromDB,
  markDiscoveriesReadAndSyncInDB,
  submitDiscoveryFeedbackAndReRankInDB,
  updateDiscoveryPreferencesInDB,
} from '../discover/discover.service';
import {
  getUniverseGraphFromDB,
  getUniverseNodeDetailFromDB,
} from '../universe/universe-graph.service';
import {
  askAssistantInDB,
  getAssistantWorkspaceFromDB,
  regenerateAssistantResponseInDB,
  streamAssistantInDB,
  type AssistantStreamUpdate,
} from '../assistant/assistant.service';
import {
  clearAllConversationsInDB,
  createConversationInDB,
  deleteConversationInDB,
  dismissAssistantSuggestionInDB,
  getAssistantSettingsFromDB,
  renameConversationInDB,
  updateAssistantSettingsInDB,
} from '../assistant/conversation.service';
import type {
  BackupImportMode,
  BackupImportResult,
  BackupValidationResult,
  BrowserDataProvider,
  SyncStatusResponse,
} from './BrowserDataProvider';
import {
  importLifeTabsBackupToDB,
  validateLifeTabsBackup,
} from '../backup/backup.service';

const SETTINGS_STORAGE_KEY = 'lifetabs_settings';

export class ChromeBrowserDataProvider implements BrowserDataProvider {
  readonly mode = 'extension' as const;

  getEnvironmentLabel(): string {
    return 'Chrome Extension (Local IndexedDB)';
  }

  async getHistoryPermissionStatus(): Promise<boolean> {
    if (typeof chrome === 'undefined' || !chrome.permissions?.contains) {
      return false;
    }
    try {
      return await chrome.permissions.contains({ permissions: ['history'] });
    } catch {
      return false;
    }
  }

  async requestHistoryPermission(): Promise<boolean> {
    if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
      throw new Error('Chrome permissions API is unavailable in this context.');
    }
    return await chrome.permissions.request({ permissions: ['history'] });
  }

  async getSettings(): Promise<ExtensionSettings> {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) {
      throw new Error('Browser local storage is unavailable.');
    }
    const result = await chrome.storage.local.get(SETTINGS_STORAGE_KEY);
    const parsed = ExtensionSettingsSchema.partial().safeParse(result[SETTINGS_STORAGE_KEY]);
    return {
      ...DEFAULT_SETTINGS,
      ...(parsed.success ? parsed.data : {}),
    };
  }

  async updateSettings(partial: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) {
      throw new Error('Browser local storage is unavailable.');
    }
    const current = await this.getSettings();
    const validated = ExtensionSettingsSchema.parse({ ...current, ...partial });
    await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: validated });
    return validated;
  }

  async getCollectionStatus(): Promise<CollectionStatus> {
    const [hasPerm, settings, syncState] = await Promise.all([
      this.getHistoryPermissionStatus(),
      this.getSettings(),
      db.syncState.get('primary'),
    ]);

    if (syncState?.syncStatus === 'running') return 'importing';
    if (syncState?.syncStatus === 'error') return 'error';
    if (!hasPerm || !settings.consentGranted) return 'permission_required';
    if (!settings.collectionEnabled) return 'disabled';
    if (settings.trackingPaused) return 'paused';
    return 'active';
  }

  async startInitialImport(
    importRangeDays: number,
    onProgress?: (progress: ImportProgress) => void,
    signal?: AbortSignal
  ): Promise<SyncStatusResponse> {
    const hasPermission = await this.getHistoryPermissionStatus();
    if (!hasPermission) {
      throw new Error(
        'Chrome history permission is required before LifeTabs can import your browsing history.'
      );
    }

    const updatedSettings = await this.updateSettings({
      consentGranted: true,
      collectionEnabled: true,
      importRangeDays,
    });

    const adapter = createChromeHistoryAdapter();
    const syncState = await runPaginatedHistoryImport({
      adapter,
      settings: updatedSettings,
      importRangeDays,
      resumeFromCheckpoint: true,
      onProgress,
      signal,
    });

    if (syncState.syncStatus === 'completed') {
      await runIncrementalIntelligenceProcessing({ signal });
    }

    const cancelled = syncState.syncStatus === 'cancelled';
    return {
      importedCount: syncState.totalImported,
      processedCount: syncState.totalProcessed,
      syncedAt: syncState.lastSuccessfulSyncTimestamp || Date.now(),
      cancelled,
      message: cancelled
        ? `Import paused after indexing ${syncState.totalImported} visits. You can resume anytime.`
        : `Imported ${syncState.totalImported} unique visits from the last ${importRangeDays} days.`,
    };
  }

  async syncHistory(): Promise<SyncStatusResponse> {
    const [hasPermission, settings] = await Promise.all([
      this.getHistoryPermissionStatus(),
      this.getSettings(),
    ]);

    if (!hasPermission) {
      throw new Error(
        'History permission is currently disabled. Grant access in onboarding or Settings to sync.'
      );
    }
    if (!settings.consentGranted) {
      throw new Error('Complete onboarding consent before syncing browser history.');
    }
    if (!settings.collectionEnabled || settings.trackingPaused) {
      throw new Error('Collection is paused or disabled. Resume collection to sync new visits.');
    }

    const syncState = await db.syncState.get('primary');
    const daysSinceLast =
      syncState?.lastSuccessfulSyncTimestamp && syncState.initialImportComplete
        ? Math.max(
            1,
            Math.ceil(
              (Date.now() - syncState.lastSuccessfulSyncTimestamp) / (24 * 60 * 60 * 1000)
            ) + 1
          )
        : settings.importRangeDays;

    const adapter = createChromeHistoryAdapter();
    const updated = await runPaginatedHistoryImport({
      adapter,
      settings,
      importRangeDays: Math.min(settings.importRangeDays, daysSinceLast),
      resumeFromCheckpoint: syncState?.syncStatus === 'running',
    });

    await runIncrementalIntelligenceProcessing();

    return {
      importedCount: updated.totalImported,
      processedCount: updated.totalProcessed,
      syncedAt: updated.lastSuccessfulSyncTimestamp || Date.now(),
      message: `Synchronized local vault (${updated.totalImported} total visits indexed).`,
    };
  }

  async getDashboardSnapshot(dateFilter: DateFilterState): Promise<DashboardSnapshot> {
    await ensureSeededCategories();
    const [settings, hasHistoryPermission, collectionStatus, syncRecord] = await Promise.all([
      this.getSettings(),
      this.getHistoryPermissionStatus(),
      this.getCollectionStatus(),
      db.syncState.get('primary'),
    ]);

    return buildDashboardSnapshotFromDB({
      dateFilter,
      settings,
      collectionStatus,
      hasHistoryPermission,
      syncState: syncRecord,
    });
  }

  async queryRecentActivity(query: ActivityPageQuery): Promise<ActivityPageResult> {
    return queryRecentActivityFromDB(query);
  }

  async getDomainDetail(
    domain: string,
    dateFilter: DateFilterState
  ): Promise<DomainDetailData | null> {
    const [settings, earliest] = await Promise.all([
      this.getSettings(),
      dateFilter.preset === 'all' ? db.visits.orderBy('visitTime').first() : Promise.resolve(undefined),
    ]);
    const bounds = resolveDateBounds(dateFilter, Date.now(), earliest?.visitTime);
    const periodTotal = await db.visits
      .where('visitTime')
      .between(bounds.start, bounds.end, true, true)
      .count();

    return getDomainDetailFromDB(domain, bounds, periodTotal, settings.sessionGapMinutes);
  }

  async updateDomainCategory(domain: string, categoryId: string): Promise<void> {
    await updateDomainCategoryInDB(domain, categoryId);
  }

  async resetDomainOverride(domain: string): Promise<void> {
    await resetDomainOverrideInDB(domain);
  }

  async setDomainIntelligenceExcluded(domain: string, excluded: boolean): Promise<void> {
    await setDomainIntelligenceExcludedInDB(domain, excluded);
  }

  async addCustomTopicForDomain(
    domain: string,
    topicName: string,
    categoryId?: string
  ): Promise<void> {
    await addCustomTopicForDomainInDB(domain, topicName, categoryId);
  }

  async removeTopicForDomain(domain: string, topicId: string): Promise<void> {
    await removeTopicForDomainInDB(domain, topicId);
  }

  async renameTopic(domain: string, oldTopicId: string, newTopicName: string): Promise<void> {
    await renameTopicInDB(domain, oldTopicId, newTopicName);
  }

  async toggleTopicImportant(topicId: string, important: boolean): Promise<void> {
    await toggleTopicImportantInDB(topicId, important);
  }

  async reprocessIntelligence(): Promise<void> {
    await runIncrementalIntelligenceProcessing({ forceReprocessAll: true });
    invalidateMemorySearchCache();
  }

  async queryMemories(query: MemorySearchQuery): Promise<MemorySearchResult> {
    return queryMemoriesFromDB(query);
  }

  async getMemoryDetail(normalizedUrl: string): Promise<MemoryDetailData | null> {
    return getMemoryDetailFromDB(normalizedUrl);
  }

  async getMemoryRediscovery(): Promise<MemoryRediscoveryReport> {
    return getMemoryRediscoveryFromDB();
  }

  async listMemoryTags(): Promise<MemoryTagWithCount[]> {
    return listAllTagsFromDB();
  }

  async listMemoryCollections(): Promise<MemoryCollection[]> {
    return listCollectionsFromDB();
  }

  async saveMemory(input: SaveMemoryInput): Promise<MemoryItem> {
    return saveMemoryInDB(input);
  }

  async togglePinMemory(memoryId: string, isPinned: boolean): Promise<void> {
    await togglePinMemoryInDB(memoryId, isPinned);
  }

  async unsaveMemory(memoryId: string): Promise<void> {
    await unsaveMemoryInDB(memoryId);
  }

  async deleteMemoryPermanently(memoryId: string): Promise<void> {
    await deleteMemoryPermanentlyInDB(memoryId);
  }

  async saveMemoryNote(memoryId: string, content: string): Promise<void> {
    await upsertMemoryNoteInDB(memoryId, content);
  }

  async deleteMemoryNote(memoryId: string): Promise<void> {
    await deleteMemoryNoteInDB(memoryId);
  }

  async addTagToMemory(memoryId: string, tagName: string): Promise<void> {
    await addTagToMemoryInDB(memoryId, tagName);
  }

  async removeTagFromMemory(memoryId: string, tagId: string): Promise<void> {
    await removeTagFromMemoryInDB(memoryId, tagId);
  }

  async renameMemoryTag(tagId: string, newName: string): Promise<void> {
    await renameTagInDB(tagId, newName);
  }

  async deleteUnusedMemoryTag(tagId: string): Promise<boolean> {
    return deleteUnusedTagInDB(tagId);
  }

  async createMemoryCollection(name: string, description?: string): Promise<MemoryCollection> {
    return createCollectionInDB(name, description);
  }

  async toggleMemoryCollection(
    memoryId: string,
    collectionId: string,
    assigned: boolean
  ): Promise<void> {
    await assignMemoryCollectionInDB(memoryId, collectionId, assigned);
  }

  async exportMemoriesJson(): Promise<string> {
    return exportMemoriesJsonFromDB();
  }

  async importMemoriesJson(
    json: string
  ): Promise<{ importedMemories: number; importedTags: number }> {
    return importMemoriesJsonToDB(json);
  }

  async getUniverseGraph(filter: UniverseGraphFilter): Promise<UniverseGraphData> {
    const settings = await this.getSettings();
    return getUniverseGraphFromDB(filter, settings.excludedDomains);
  }

  async getUniverseNodeDetail(
    nodeId: string,
    filter: UniverseGraphFilter
  ): Promise<UniverseNodeDetail | null> {
    const settings = await this.getSettings();
    return getUniverseNodeDetailFromDB(nodeId, filter, settings.excludedDomains);
  }

  async getJourneyDashboard(period: JourneyProgressPeriod): Promise<JourneyDashboardData> {
    const settings = await this.getSettings();
    return getJourneyDashboardFromDB({ settings, progressPeriod: period });
  }

  async acknowledgeJourneyNotifications(achievementIds: string[]): Promise<void> {
    await acknowledgeAchievementNotificationsInDB(achievementIds);
  }

  async resetJourneyStats(): Promise<void> {
    const settings = await this.getSettings();
    await resetJourneyStatsInDB(settings);
  }

  async getDiscoverDashboard(forceRefresh = false): Promise<DiscoverDashboardData> {
    const settings = await this.getSettings();
    return getDiscoverDashboardFromDB({ settings, forceRefresh });
  }

  async submitDiscoveryFeedback(
    discoveryId: string,
    feedbackType: DiscoveryFeedbackType
  ): Promise<DiscoverDashboardData> {
    const settings = await this.getSettings();
    return submitDiscoveryFeedbackAndReRankInDB({
      discoveryId,
      feedbackType,
      settings,
    });
  }

  async markDiscoveriesRead(discoveryIds: string[]): Promise<void> {
    await markDiscoveriesReadAndSyncInDB(discoveryIds);
  }

  async getDiscoveryPreferences(): Promise<DiscoveryPreferences> {
    return getDiscoveryPreferencesFromDB();
  }

  async updateDiscoveryPreferences(
    partial: Partial<DiscoveryPreferences>
  ): Promise<DiscoveryPreferences> {
    return updateDiscoveryPreferencesInDB(partial);
  }

  async clearDiscoveryHistory(): Promise<DiscoverDashboardData> {
    const settings = await this.getSettings();
    return clearDiscoverHistoryFromDB(settings);
  }

  async getAssistantWorkspace(conversationId?: string | null): Promise<AssistantWorkspaceData> {
    const settings = await this.getSettings();
    return getAssistantWorkspaceFromDB({
      activeConversationId: conversationId,
      settings,
    });
  }

  async createAssistantConversation(title?: string): Promise<Conversation> {
    return createConversationInDB(title);
  }

  async renameAssistantConversation(
    conversationId: string,
    title: string
  ): Promise<Conversation | null> {
    return renameConversationInDB(conversationId, title);
  }

  async deleteAssistantConversation(conversationId: string): Promise<void> {
    await deleteConversationInDB(conversationId);
  }

  async clearAssistantConversations(): Promise<void> {
    await clearAllConversationsInDB();
  }

  async askAssistant(
    question: string,
    conversationId?: string | null
  ): Promise<{
    conversationId: string;
    userMessage: ConversationMessage;
    assistantMessage: ConversationMessage;
  }> {
    const settings = await this.getSettings();
    return askAssistantInDB({
      question,
      conversationId,
      extensionSettings: settings,
    });
  }

  async askAssistantStream(
    question: string,
    conversationId?: string | null,
    options?: {
      signal?: AbortSignal;
      onEvent?: (update: AssistantStreamUpdate) => void;
    }
  ): Promise<{
    conversationId: string;
    userMessage: ConversationMessage;
    assistantMessage: ConversationMessage;
  } | null> {
    const settings = await this.getSettings();
    return streamAssistantInDB({
      question,
      conversationId,
      extensionSettings: settings,
      signal: options?.signal,
      onEvent: options?.onEvent,
    });
  }

  async regenerateAssistantAnswer(conversationId: string): Promise<ConversationMessage | null> {
    const settings = await this.getSettings();
    return regenerateAssistantResponseInDB({
      conversationId,
      extensionSettings: settings,
    });
  }

  async getAssistantSettings(): Promise<AssistantSettings> {
    return getAssistantSettingsFromDB();
  }

  async updateAssistantSettings(partial: Partial<AssistantSettings>): Promise<AssistantSettings> {
    return updateAssistantSettingsInDB(partial);
  }

  async dismissAssistantSuggestion(suggestionId: string): Promise<AssistantSettings> {
    return dismissAssistantSuggestionInDB(suggestionId);
  }

  async getActiveTabContext(): Promise<ActiveTabContext | null> {
    if (typeof chrome === 'undefined' || !chrome.tabs?.query) {
      return null;
    }
    try {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (!tab?.url || tab.incognito) {
        return null;
      }
      const processed = processAndFilterUrl(tab.url, []);
      if (!processed.accepted) {
        return null;
      }
      return {
        title: sanitizeTitle(tab.title, processed.domain),
        url: processed.normalizedUrl,
        domain: processed.domain,
      };
    } catch {
      return null;
    }
  }

  async openExtensionPage(page: 'dashboard' | 'options' | 'newtab'): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.getURL) {
      throw new Error('Extension runtime API is unavailable.');
    }
    if (page === 'options' && chrome.runtime.openOptionsPage) {
      await chrome.runtime.openOptionsPage();
      return;
    }
    const targetUrl = chrome.runtime.getURL(`${page}.html`);
    await chrome.tabs.create({ url: targetUrl });
  }

  subscribeToUpdates(onUpdate: () => void): () => void {
    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) {
      return () => {};
    }
    const listener = (message: { type?: string }) => {
      if (message?.type === 'LIFETABS_DATA_UPDATED') {
        onUpdate();
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => {
      chrome.runtime.onMessage.removeListener(listener);
    };
  }

  async exportLocalData(): Promise<string> {
    const [
      visits,
      domains,
      sessions,
      categories,
      topics,
      categoryOverrides,
      topicOverrides,
      memories,
      savedMemories,
      memoryNotes,
      memoryTags,
      memoryTagRelations,
      memoryCollections,
      userAchievements,
      journeyMilestones,
      journeyEvents,
      explorationDays,
      discoveries,
      discoveryFeedback,
      discoveryPreferences,
      conversations,
      conversationMessages,
      assistantSettings,
      settings,
    ] = await Promise.all([
      db.visits.toArray(),
      db.domains.toArray(),
      db.sessions.toArray(),
      db.categories.toArray(),
      db.topics.toArray(),
      db.categoryOverrides.toArray(),
      db.topicOverrides.toArray(),
      db.memories.toArray(),
      db.savedMemories.toArray(),
      db.memoryNotes.toArray(),
      db.memoryTags.toArray(),
      db.memoryTagRelations.toArray(),
      db.memoryCollections.toArray(),
      db.userAchievements.toArray(),
      db.journeyMilestones.toArray(),
      db.journeyEvents.toArray(),
      db.explorationDays.toArray(),
      db.discoveries.toArray(),
      db.discoveryFeedback.toArray(),
      db.discoveryPreferences.toArray(),
      db.conversations.toArray(),
      db.conversationMessages.toArray(),
      db.assistantSettings.toArray(),
      this.getSettings(),
    ]);
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        version: '1.0.0',
        settings,
        categories,
        topics,
        categoryOverrides,
        topicOverrides,
        domains,
        sessions,
        visits,
        memories,
        savedMemories,
        memoryNotes,
        memoryTags,
        memoryTagRelations,
        memoryCollections,
        userAchievements,
        journeyMilestones,
        journeyEvents,
        explorationDays,
        discoveries,
        discoveryFeedback,
        discoveryPreferences,
        conversations,
        conversationMessages,
        assistantSettings,
      },
      null,
      2
    );
  }

  async validateBackupImport(json: string): Promise<BackupValidationResult> {
    return validateLifeTabsBackup(json);
  }

  async importLocalData(json: string, mode: BackupImportMode): Promise<BackupImportResult> {
    const { result, settings: importedSettings } = await importLifeTabsBackupToDB(json, mode);
    if (importedSettings) {
      if (mode === 'replace') {
        await this.updateSettings({ ...importedSettings, consentGranted: true });
      } else {
        const current = await this.getSettings();
        await this.updateSettings({
          excludedDomains: Array.from(
            new Set([...current.excludedDomains, ...importedSettings.excludedDomains])
          ),
        });
      }
    }
    return result;
  }

  async clearLocalData(): Promise<void> {
    await db.transaction(
      'rw',
      [
        db.visits,
        db.domains,
        db.sessions,
        db.dailyStats,
        db.memories,
        db.syncState,
        db.pageTopics,
        db.topics,
        db.categoryOverrides,
        db.topicOverrides,
        db.intelligenceMetadata,
        db.savedMemories,
        db.memoryNotes,
        db.memoryTags,
        db.memoryTagRelations,
        db.memoryCollections,
        db.userAchievements,
        db.journeyEvents,
        db.explorationDays,
        db.journeyMilestones,
        db.journeyMetadata,
        db.discoveries,
        db.discoveryFeedback,
        db.discoveryPreferences,
        db.discoveryRunMetadata,
        db.conversations,
        db.conversationMessages,
        db.assistantSettings,
      ],
      async () => {
        await db.visits.clear();
        await db.domains.clear();
        await db.sessions.clear();
        await db.dailyStats.clear();
        await db.memories.clear();
        await db.syncState.clear();
        await db.pageTopics.clear();
        await db.topics.clear();
        await db.categoryOverrides.clear();
        await db.topicOverrides.clear();
        await db.intelligenceMetadata.clear();
        await db.savedMemories.clear();
        await db.memoryNotes.clear();
        await db.memoryTags.clear();
        await db.memoryTagRelations.clear();
        await db.memoryCollections.clear();
        await db.userAchievements.clear();
        await db.journeyEvents.clear();
        await db.explorationDays.clear();
        await db.journeyMilestones.clear();
        await db.journeyMetadata.clear();
        await db.discoveries.clear();
        await db.discoveryFeedback.clear();
        await db.discoveryPreferences.clear();
        await db.discoveryRunMetadata.clear();
        await db.conversations.clear();
        await db.conversationMessages.clear();
        await db.assistantSettings.clear();
      }
    );
    invalidateMemorySearchCache();
  }
}
