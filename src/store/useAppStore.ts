import { create } from 'zustand';
import { DEFAULT_SETTINGS } from '../db/schema';
import { getBrowserDataProvider } from '../services/browser';
import type {
  BackupImportMode,
  BackupImportResult,
  BackupValidationResult,
} from '../services/browser/BrowserDataProvider';
import type {
  ActiveTabContext,
  ActivityPageResult,
  AssistantSettings,
  AssistantWorkspaceData,
  CollectionStatus,
  DashboardRoute,
  DashboardSnapshot,
  DateFilterState,
  DiscoverDashboardData,
  DiscoveryFeedbackType,
  DiscoveryPreferences,
  DomainDetailData,
  DomainSortKey,
  ExtensionSettings,
  ImportProgress,
  JourneyDashboardData,
  JourneyProgressPeriod,
  MemoryCollection,
  MemoryDetailData,
  MemoryRediscoveryReport,
  MemorySearchQuery,
  MemorySearchResult,
  MemoryTagWithCount,
  PreviewSurface,
  RuntimeMode,
  SaveMemoryInput,
  UniverseGraphData,
  UniverseGraphFilter,
  UniverseNodeDetail,
  UniverseViewMode,
} from '../types/lifetabs';
import { DEFAULT_UNIVERSE_FILTER } from '../services/universe/universe-filter.service';

const ACTIVITY_PAGE_SIZE = 20;
const MEMORY_PAGE_SIZE = 24;

const DEFAULT_MEMORY_QUERY: MemorySearchQuery = {
  search: '',
  quickFilter: 'all',
  categoryId: 'all',
  topicId: 'all',
  domain: 'all',
  tagId: 'all',
  collectionId: 'all',
  dateRange: { preset: 'all' },
  sortBy: 'relevance',
};

const EMPTY_MEMORY_RESULT: MemorySearchResult = {
  items: [],
  totalMatching: 0,
  hasMore: false,
  totalSavedCount: 0,
  totalPinnedCount: 0,
  totalHistoryPagesCount: 0,
};

interface AppState {
  mode: RuntimeMode;
  environmentLabel: string;
  activeRoute: DashboardRoute;
  previewSurface: PreviewSurface;
  dateFilter: DateFilterState;
  searchQuery: string;
  selectedCategoryId: string | null;
  selectedDomainFilter: string | null;
  selectedTopicId: string | null;
  domainSortBy: DomainSortKey;
  selectedDomainDetail: DomainDetailData | null;
  loadingDomainDetail: boolean;
  activityPage: ActivityPageResult;
  activityOffset: number;
  loadingActivity: boolean;
  snapshot: DashboardSnapshot | null;
  settings: ExtensionSettings;
  collectionStatus: CollectionStatus;
  hasHistoryPermission: boolean;
  activeTab: ActiveTabContext | null;
  loading: boolean;
  syncing: boolean;
  importProgress: ImportProgress | null;
  importAbortController: AbortController | null;
  statusNotice: string | null;
  error: string | null;

  // Phase 5: My Memory & Personal Knowledge Base
  memoryQuery: MemorySearchQuery;
  memoryResult: MemorySearchResult;
  memoryOffset: number;
  loadingMemories: boolean;
  selectedMemoryDetail: MemoryDetailData | null;
  loadingMemoryDetail: boolean;
  memoryRediscovery: MemoryRediscoveryReport | null;
  memoryTags: MemoryTagWithCount[];
  memoryCollections: MemoryCollection[];

  // Phase 6: My Universe Knowledge Graph
  universeFilter: UniverseGraphFilter;
  universeGraph: UniverseGraphData | null;
  loadingUniverse: boolean;
  selectedUniverseNodeId: string | null;
  selectedUniverseNodeDetail: UniverseNodeDetail | null;
  loadingUniverseDetail: boolean;
  hoveredUniverseNodeId: string | null;
  universeFocusNodeId: string | null;
  universeViewMode: UniverseViewMode;

  // Phase 7: My Journey — Gamification & Digital Growth
  journeyPeriod: JourneyProgressPeriod;
  journeyData: JourneyDashboardData | null;
  loadingJourney: boolean;
  selectedJourneyDayKey: string | null;

  // Phase 8: Discover — Personalized Discoveries & Weekly Intelligence
  discoverData: DiscoverDashboardData | null;
  loadingDiscover: boolean;
  selectedDiscoverWeekKey: string | null;
  selectedDiscoverMonthKey: string | null;

  // Phase 9 & 11: LifeTabs AI — Personal Browsing Assistant
  assistantWorkspace: AssistantWorkspaceData | null;
  loadingAssistant: boolean;
  askingAssistant: boolean;
  streamingAssistantText: string;
  streamingAssistantLabel: string | null;
  assistantAbortController: AbortController | null;
  assistantError: string | null;

  setRoute: (route: DashboardRoute) => void;
  setPreviewSurface: (surface: PreviewSurface) => void;
  setDateFilter: (filter: DateFilterState) => Promise<void>;
  setSearchQuery: (query: string) => void;
  setSelectedCategoryId: (categoryId: string | null) => Promise<void>;
  setSelectedDomainFilter: (domain: string | null) => Promise<void>;
  setSelectedTopicId: (topicId: string | null) => Promise<void>;
  setDomainSortBy: (sortBy: DomainSortKey) => void;
  openDomainDetail: (domain: string) => Promise<void>;
  closeDomainDetail: () => void;
  updateDomainCategory: (domain: string, categoryId: string) => Promise<void>;
  resetDomainOverride: (domain: string) => Promise<void>;
  setDomainIntelligenceExcluded: (domain: string, excluded: boolean) => Promise<void>;
  addCustomTopicForDomain: (domain: string, topicName: string, categoryId?: string) => Promise<void>;
  removeTopicForDomain: (domain: string, topicId: string) => Promise<void>;
  renameTopic: (domain: string, oldTopicId: string, newTopicName: string) => Promise<void>;
  toggleTopicImportant: (topicId: string, important: boolean) => Promise<void>;
  reprocessIntelligence: () => Promise<void>;
  loadActivityPage: (reset?: boolean) => Promise<void>;

  // Phase 5: Memory Actions
  setMemoryQuery: (partial: Partial<MemorySearchQuery>, reload?: boolean) => Promise<void>;
  resetMemoryFilters: () => Promise<void>;
  loadMemoriesPage: (reset?: boolean) => Promise<void>;
  loadMemorySupportData: () => Promise<void>;
  openMemoryDetail: (normalizedUrl: string) => Promise<void>;
  closeMemoryDetail: () => void;
  saveMemory: (input: SaveMemoryInput) => Promise<void>;
  togglePinMemory: (memoryId: string, isPinned: boolean) => Promise<void>;
  unsaveMemory: (memoryId: string) => Promise<void>;
  deleteMemoryPermanently: (memoryId: string) => Promise<void>;
  saveMemoryNote: (memoryId: string, content: string) => Promise<void>;
  deleteMemoryNote: (memoryId: string) => Promise<void>;
  addTagToMemory: (memoryId: string, tagName: string) => Promise<void>;
  removeTagFromMemory: (memoryId: string, tagId: string) => Promise<void>;
  renameMemoryTag: (tagId: string, newName: string) => Promise<void>;
  deleteUnusedMemoryTag: (tagId: string) => Promise<boolean>;
  createMemoryCollection: (name: string, description?: string) => Promise<void>;
  toggleMemoryCollection: (memoryId: string, collectionId: string, assigned: boolean) => Promise<void>;
  exportMemoriesJson: () => Promise<string>;
  importMemoriesJson: (json: string) => Promise<{ importedMemories: number; importedTags: number }>;

  // Phase 6: My Universe Actions
  loadUniverseGraph: () => Promise<void>;
  setUniverseFilter: (partial: Partial<UniverseGraphFilter>, reload?: boolean) => Promise<void>;
  resetUniverseFilters: () => Promise<void>;
  selectUniverseNode: (nodeId: string | null) => Promise<void>;
  setUniverseFocusNode: (nodeId: string | null) => void;
  setHoveredUniverseNode: (nodeId: string | null) => void;
  setUniverseViewMode: (mode: UniverseViewMode) => void;

  // Phase 7: My Journey Actions
  loadJourneyDashboard: (period?: JourneyProgressPeriod) => Promise<void>;
  setJourneyPeriod: (period: JourneyProgressPeriod) => Promise<void>;
  setSelectedJourneyDayKey: (dateKey: string | null) => void;
  acknowledgeJourneyNotifications: (achievementIds: string[]) => Promise<void>;
  resetJourneyStats: () => Promise<void>;

  // Phase 8: Discover Actions
  loadDiscoverDashboard: (forceRefresh?: boolean) => Promise<void>;
  submitDiscoveryFeedback: (
    discoveryId: string,
    feedbackType: DiscoveryFeedbackType
  ) => Promise<void>;
  markDiscoveriesRead: (discoveryIds: string[]) => Promise<void>;
  updateDiscoveryPreferences: (partial: Partial<DiscoveryPreferences>) => Promise<void>;
  clearDiscoveryHistory: () => Promise<void>;
  setSelectedDiscoverWeekKey: (periodKey: string | null) => void;
  setSelectedDiscoverMonthKey: (periodKey: string | null) => void;

  // Phase 9: LifeTabs AI Actions
  loadAssistantWorkspace: (conversationId?: string | null) => Promise<void>;
  selectAssistantConversation: (conversationId: string) => Promise<void>;
  createAssistantConversation: (title?: string) => Promise<void>;
  renameAssistantConversation: (conversationId: string, title: string) => Promise<void>;
  deleteAssistantConversation: (conversationId: string) => Promise<void>;
  clearAssistantConversations: () => Promise<void>;
  askAssistant: (question: string) => Promise<void>;
  cancelAssistantRequest: () => void;
  regenerateAssistantAnswer: () => Promise<void>;
  updateAssistantSettings: (partial: Partial<AssistantSettings>) => Promise<void>;
  dismissAssistantSuggestion: (suggestionId: string) => Promise<void>;

  clearStatusNotice: () => void;
  hydrate: () => Promise<void>;
  subscribeUpdates: () => () => void;
  requestHistoryPermission: () => Promise<boolean>;
  startInitialImport: (importRangeDays: number) => Promise<boolean>;
  cancelImport: () => void;
  syncHistory: () => Promise<void>;
  updateSettings: (partial: Partial<ExtensionSettings>) => Promise<void>;
  toggleTrackingPause: () => Promise<void>;
  clearData: () => Promise<void>;
  exportData: () => Promise<string>;
  validateBackupImport: (json: string) => Promise<BackupValidationResult>;
  importData: (json: string, mode: BackupImportMode) => Promise<BackupImportResult>;
}

const provider = getBrowserDataProvider();

export const useAppStore = create<AppState>((set, get) => ({
  mode: provider.mode,
  environmentLabel: provider.getEnvironmentLabel(),
  activeRoute: 'today',
  previewSurface: 'dashboard',
  dateFilter: { preset: 'today' },
  searchQuery: '',
  selectedCategoryId: null,
  selectedDomainFilter: null,
  selectedTopicId: null,
  domainSortBy: 'most_visited',
  selectedDomainDetail: null,
  loadingDomainDetail: false,
  activityPage: { items: [], totalMatching: 0, hasMore: false },
  activityOffset: 0,
  loadingActivity: false,
  snapshot: null,
  settings: DEFAULT_SETTINGS,
  collectionStatus: 'permission_required',
  hasHistoryPermission: false,
  activeTab: null,
  loading: true,
  syncing: false,
  importProgress: null,
  importAbortController: null,
  statusNotice: null,
  error: null,

  memoryQuery: { ...DEFAULT_MEMORY_QUERY },
  memoryResult: { ...EMPTY_MEMORY_RESULT },
  memoryOffset: 0,
  loadingMemories: false,
  selectedMemoryDetail: null,
  loadingMemoryDetail: false,
  memoryRediscovery: null,
  memoryTags: [],
  memoryCollections: [],

  universeFilter: {
    ...DEFAULT_UNIVERSE_FILTER,
    thresholds: { ...DEFAULT_UNIVERSE_FILTER.thresholds },
  },
  universeGraph: null,
  loadingUniverse: false,
  selectedUniverseNodeId: null,
  selectedUniverseNodeDetail: null,
  loadingUniverseDetail: false,
  hoveredUniverseNodeId: null,
  universeFocusNodeId: null,
  universeViewMode: 'graph',

  journeyPeriod: '30d',
  journeyData: null,
  loadingJourney: false,
  selectedJourneyDayKey: null,

  discoverData: null,
  loadingDiscover: false,
  selectedDiscoverWeekKey: null,
  selectedDiscoverMonthKey: null,

  assistantWorkspace: null,
  loadingAssistant: false,
  askingAssistant: false,
  streamingAssistantText: '',
  streamingAssistantLabel: null,
  assistantAbortController: null,
  assistantError: null,

  setRoute: (activeRoute) => set({ activeRoute }),

  setPreviewSurface: (previewSurface) => set({ previewSurface }),

  setDateFilter: async (dateFilter) => {
    set({ dateFilter, loading: true, error: null });
    try {
      const snapshot = await provider.getDashboardSnapshot(dateFilter);
      set({
        snapshot,
        collectionStatus: snapshot.collectionStatus,
        hasHistoryPermission: snapshot.hasHistoryPermission,
        loading: false,
      });
      await get().loadActivityPage(true);
      const openDom = get().selectedDomainDetail?.domain.domain;
      if (openDom) {
        await get().openDomainDetail(openDom);
      }
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to update date filter.',
      });
    }
  },

  setSearchQuery: (searchQuery) => {
    set({ searchQuery });
  },

  setSelectedCategoryId: async (selectedCategoryId) => {
    set({ selectedCategoryId });
    await get().loadActivityPage(true);
  },

  setSelectedDomainFilter: async (selectedDomainFilter) => {
    set({ selectedDomainFilter });
    await get().loadActivityPage(true);
  },

  setSelectedTopicId: async (selectedTopicId) => {
    set({ selectedTopicId });
    await get().loadActivityPage(true);
  },

  setDomainSortBy: (domainSortBy) => set({ domainSortBy }),

  openDomainDetail: async (domain) => {
    set({ loadingDomainDetail: true });
    try {
      const detail = await provider.getDomainDetail(domain, get().dateFilter);
      set({ selectedDomainDetail: detail, loadingDomainDetail: false });
    } catch (err) {
      set({
        loadingDomainDetail: false,
        error: err instanceof Error ? err.message : 'Failed to load website details.',
      });
    }
  },

  closeDomainDetail: () => set({ selectedDomainDetail: null }),

  updateDomainCategory: async (domain, categoryId) => {
    try {
      await provider.updateDomainCategory(domain, categoryId);
      await get().hydrate();
      if (get().selectedDomainDetail?.domain.domain === domain) {
        await get().openDomainDetail(domain);
      }
      if (get().activeRoute === 'universe') void get().loadUniverseGraph();
      set({ statusNotice: `Updated ${domain} category override.` });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to update domain category.',
      });
    }
  },

  resetDomainOverride: async (domain) => {
    try {
      await provider.resetDomainOverride(domain);
      await get().hydrate();
      if (get().selectedDomainDetail?.domain.domain === domain) {
        await get().openDomainDetail(domain);
      }
      set({ statusNotice: `Reset manual override for ${domain} to automatic rules.` });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to reset domain override.',
      });
    }
  },

  setDomainIntelligenceExcluded: async (domain, excluded) => {
    try {
      await provider.setDomainIntelligenceExcluded(domain, excluded);
      await get().hydrate();
      if (get().selectedDomainDetail?.domain.domain === domain) {
        await get().openDomainDetail(domain);
      }
      set({
        statusNotice: excluded
          ? `Excluded ${domain} from local intelligence.`
          : `Restored ${domain} to local intelligence.`,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to update domain intelligence exclusion.',
      });
    }
  },

  addCustomTopicForDomain: async (domain, topicName, categoryId) => {
    try {
      await provider.addCustomTopicForDomain(domain, topicName, categoryId);
      await get().hydrate();
      if (get().selectedDomainDetail?.domain.domain === domain) {
        await get().openDomainDetail(domain);
      }
      set({ statusNotice: `Added topic "${topicName}" to ${domain}.` });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to add custom topic.',
      });
    }
  },

  removeTopicForDomain: async (domain, topicId) => {
    try {
      await provider.removeTopicForDomain(domain, topicId);
      await get().hydrate();
      if (get().selectedDomainDetail?.domain.domain === domain) {
        await get().openDomainDetail(domain);
      }
      set({ statusNotice: `Removed topic from ${domain}.` });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to remove topic.',
      });
    }
  },

  renameTopic: async (domain, oldTopicId, newTopicName) => {
    try {
      await provider.renameTopic(domain, oldTopicId, newTopicName);
      await get().hydrate();
      if (domain && get().selectedDomainDetail?.domain.domain === domain) {
        await get().openDomainDetail(domain);
      }
      set({ statusNotice: `Updated topic label to "${newTopicName}".` });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to rename topic.',
      });
    }
  },

  toggleTopicImportant: async (topicId, important) => {
    try {
      await provider.toggleTopicImportant(topicId, important);
      await get().hydrate();
      const openDom = get().selectedDomainDetail?.domain.domain;
      if (openDom) {
        await get().openDomainDetail(openDom);
      }
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to update topic importance.',
      });
    }
  },

  reprocessIntelligence: async () => {
    try {
      await provider.reprocessIntelligence();
      await get().hydrate();
      set({ statusNotice: 'Re-ran local classification and topic extraction.' });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to reprocess intelligence.',
      });
    }
  },

  loadActivityPage: async (reset = false) => {
    const nextOffset = reset ? 0 : get().activityOffset + ACTIVITY_PAGE_SIZE;
    set({ loadingActivity: true });
    try {
      const res = await provider.queryRecentActivity({
        range: get().dateFilter,
        search: get().searchQuery,
        categoryId: get().selectedCategoryId ?? undefined,
        domain: get().selectedDomainFilter ?? undefined,
        topicId: get().selectedTopicId ?? undefined,
        offset: nextOffset,
        limit: ACTIVITY_PAGE_SIZE,
      });

      set((state) => ({
        activityOffset: nextOffset,
        activityPage: reset
          ? res
          : {
              items: [...state.activityPage.items, ...res.items],
              totalMatching: res.totalMatching,
              hasMore: res.hasMore,
            },
        loadingActivity: false,
      }));
    } catch {
      set({ loadingActivity: false });
    }
  },

  setMemoryQuery: async (partial, reload = true) => {
    const next = { ...get().memoryQuery, ...partial };
    set({ memoryQuery: next });
    if (reload) {
      await get().loadMemoriesPage(true);
    }
  },

  resetMemoryFilters: async () => {
    set({ memoryQuery: { ...DEFAULT_MEMORY_QUERY } });
    await get().loadMemoriesPage(true);
  },

  loadMemoriesPage: async (reset = false) => {
    const nextOffset = reset ? 0 : get().memoryOffset + MEMORY_PAGE_SIZE;
    set({ loadingMemories: true });
    try {
      const res = await provider.queryMemories({
        ...get().memoryQuery,
        offset: nextOffset,
        limit: MEMORY_PAGE_SIZE,
      });
      set((state) => ({
        memoryOffset: nextOffset,
        memoryResult: reset
          ? res
          : {
              ...res,
              items: [...state.memoryResult.items, ...res.items],
            },
        loadingMemories: false,
      }));
    } catch (err) {
      set({
        loadingMemories: false,
        error: err instanceof Error ? err.message : 'Failed to query personal memory.',
      });
    }
  },

  loadMemorySupportData: async () => {
    try {
      const [memoryRediscovery, memoryTags, memoryCollections] = await Promise.all([
        provider.getMemoryRediscovery(),
        provider.listMemoryTags(),
        provider.listMemoryCollections(),
      ]);
      set({ memoryRediscovery, memoryTags, memoryCollections });
    } catch {
      // Support widgets degrade gracefully
    }
  },

  openMemoryDetail: async (normalizedUrl) => {
    set({ loadingMemoryDetail: true });
    try {
      const detail = await provider.getMemoryDetail(normalizedUrl);
      set({ selectedMemoryDetail: detail, loadingMemoryDetail: false });
    } catch (err) {
      set({
        loadingMemoryDetail: false,
        error: err instanceof Error ? err.message : 'Failed to load memory details.',
      });
    }
  },

  closeMemoryDetail: () => set({ selectedMemoryDetail: null }),

  saveMemory: async (input) => {
    try {
      const saved = await provider.saveMemory(input);
      await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
      if (get().selectedMemoryDetail?.item.normalizedUrl === saved.normalizedUrl) {
        await get().openMemoryDetail(saved.normalizedUrl);
      }
      if (get().activeRoute === 'universe') void get().loadUniverseGraph();
      if (get().activeRoute === 'journey') void get().loadJourneyDashboard();
      set({ statusNotice: `Saved "${saved.title}" to My Memory.` });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to save memory.' });
    }
  },

  togglePinMemory: async (memoryId, isPinned) => {
    try {
      await provider.togglePinMemory(memoryId, isPinned);
      await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
      const openUrl = get().selectedMemoryDetail?.item.normalizedUrl;
      if (openUrl && get().selectedMemoryDetail?.item.memoryId === memoryId) {
        await get().openMemoryDetail(openUrl);
      }
      set({ statusNotice: isPinned ? 'Memory pinned.' : 'Memory unpinned.' });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to update pin status.' });
    }
  },

  unsaveMemory: async (memoryId) => {
    try {
      const openUrl = get().selectedMemoryDetail?.item.normalizedUrl;
      const openMemId = get().selectedMemoryDetail?.item.memoryId;
      await provider.unsaveMemory(memoryId);
      await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
      if (openUrl && openMemId === memoryId) {
        await get().openMemoryDetail(openUrl);
      }
      set({ statusNotice: 'Removed from saved memories (browsing history preserved).' });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to unsave memory.' });
    }
  },

  deleteMemoryPermanently: async (memoryId) => {
    try {
      const openMemId = get().selectedMemoryDetail?.item.memoryId;
      await provider.deleteMemoryPermanently(memoryId);
      if (openMemId === memoryId) {
        set({ selectedMemoryDetail: null });
      }
      await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
      if (get().activeRoute === 'universe') void get().loadUniverseGraph();
      set({ statusNotice: 'Saved memory deleted permanently (browsing history retained).' });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to delete memory.' });
    }
  },

  saveMemoryNote: async (memoryId, content) => {
    try {
      await provider.saveMemoryNote(memoryId, content);
      await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
      const openUrl = get().selectedMemoryDetail?.item.normalizedUrl;
      if (openUrl && get().selectedMemoryDetail?.item.memoryId === memoryId) {
        await get().openMemoryDetail(openUrl);
      }
      set({ statusNotice: content.trim() ? 'Personal note saved.' : 'Personal note removed.' });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to save note.' });
    }
  },

  deleteMemoryNote: async (memoryId) => {
    try {
      await provider.deleteMemoryNote(memoryId);
      await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
      const openUrl = get().selectedMemoryDetail?.item.normalizedUrl;
      if (openUrl && get().selectedMemoryDetail?.item.memoryId === memoryId) {
        await get().openMemoryDetail(openUrl);
      }
      set({ statusNotice: 'Personal note deleted.' });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to delete note.' });
    }
  },

  addTagToMemory: async (memoryId, tagName) => {
    try {
      await provider.addTagToMemory(memoryId, tagName);
      await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
      const openUrl = get().selectedMemoryDetail?.item.normalizedUrl;
      if (openUrl && get().selectedMemoryDetail?.item.memoryId === memoryId) {
        await get().openMemoryDetail(openUrl);
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to add tag.' });
    }
  },

  removeTagFromMemory: async (memoryId, tagId) => {
    try {
      await provider.removeTagFromMemory(memoryId, tagId);
      await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
      const openUrl = get().selectedMemoryDetail?.item.normalizedUrl;
      if (openUrl && get().selectedMemoryDetail?.item.memoryId === memoryId) {
        await get().openMemoryDetail(openUrl);
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to remove tag.' });
    }
  },

  renameMemoryTag: async (tagId, newName) => {
    try {
      await provider.renameMemoryTag(tagId, newName);
      await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
      const openUrl = get().selectedMemoryDetail?.item.normalizedUrl;
      if (openUrl) {
        await get().openMemoryDetail(openUrl);
      }
      set({ statusNotice: `Renamed tag to "${newName}".` });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to rename tag.' });
    }
  },

  deleteUnusedMemoryTag: async (tagId) => {
    try {
      const deleted = await provider.deleteUnusedMemoryTag(tagId);
      if (deleted) {
        await get().loadMemorySupportData();
        set({ statusNotice: 'Deleted unused tag.' });
      }
      return deleted;
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to delete tag.' });
      return false;
    }
  },

  createMemoryCollection: async (name, description) => {
    try {
      await provider.createMemoryCollection(name, description);
      await get().loadMemorySupportData();
      const openUrl = get().selectedMemoryDetail?.item.normalizedUrl;
      if (openUrl) {
        await get().openMemoryDetail(openUrl);
      }
      set({ statusNotice: `Created collection "${name.trim()}".` });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to create collection.' });
    }
  },

  toggleMemoryCollection: async (memoryId, collectionId, assigned) => {
    try {
      await provider.toggleMemoryCollection(memoryId, collectionId, assigned);
      await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
      const openUrl = get().selectedMemoryDetail?.item.normalizedUrl;
      if (openUrl && get().selectedMemoryDetail?.item.memoryId === memoryId) {
        await get().openMemoryDetail(openUrl);
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to update collection.' });
    }
  },

  exportMemoriesJson: async () => {
    return provider.exportMemoriesJson();
  },

  importMemoriesJson: async (json) => {
    const res = await provider.importMemoriesJson(json);
    await Promise.all([get().loadMemoriesPage(true), get().loadMemorySupportData()]);
    set({
      statusNotice: `Imported ${res.importedMemories} saved memories and ${res.importedTags} tags.`,
    });
    return res;
  },

  loadUniverseGraph: async () => {
    set({ loadingUniverse: true });
    try {
      const filter = get().universeFilter;
      const universeGraph = await provider.getUniverseGraph(filter);
      const currentSelectedId = get().selectedUniverseNodeId;
      const stillPresent = currentSelectedId
        ? universeGraph.nodes.some((n) => n.id === currentSelectedId)
        : false;
      const currentFocusId = get().universeFocusNodeId;
      const focusStillPresent = currentFocusId
        ? universeGraph.nodes.some((n) => n.id === currentFocusId)
        : false;

      set({
        universeGraph,
        loadingUniverse: false,
        selectedUniverseNodeId: stillPresent ? currentSelectedId : null,
        selectedUniverseNodeDetail: stillPresent ? get().selectedUniverseNodeDetail : null,
        universeFocusNodeId: focusStillPresent ? currentFocusId : null,
      });

      if (stillPresent && currentSelectedId) {
        const detail = await provider.getUniverseNodeDetail(currentSelectedId, filter);
        set({ selectedUniverseNodeDetail: detail });
      }
    } catch (err) {
      set({
        loadingUniverse: false,
        error: err instanceof Error ? err.message : 'Failed to build My Universe graph.',
      });
    }
  },

  setUniverseFilter: async (partial, reload = true) => {
    const current = get().universeFilter;
    const next: UniverseGraphFilter = {
      ...current,
      ...partial,
      thresholds: partial.thresholds
        ? { ...current.thresholds, ...partial.thresholds }
        : current.thresholds,
    };
    set({ universeFilter: next });
    if (reload) {
      await get().loadUniverseGraph();
    }
  },

  resetUniverseFilters: async () => {
    set({
      universeFilter: {
        ...DEFAULT_UNIVERSE_FILTER,
        includedNodeTypes: [...DEFAULT_UNIVERSE_FILTER.includedNodeTypes],
        thresholds: { ...DEFAULT_UNIVERSE_FILTER.thresholds },
      },
      universeFocusNodeId: null,
    });
    await get().loadUniverseGraph();
  },

  selectUniverseNode: async (nodeId) => {
    if (!nodeId) {
      set({
        selectedUniverseNodeId: null,
        selectedUniverseNodeDetail: null,
        loadingUniverseDetail: false,
      });
      return;
    }
    set({ selectedUniverseNodeId: nodeId, loadingUniverseDetail: true });
    try {
      const detail = await provider.getUniverseNodeDetail(nodeId, get().universeFilter);
      if (get().selectedUniverseNodeId === nodeId) {
        set({ selectedUniverseNodeDetail: detail, loadingUniverseDetail: false });
      }
    } catch (err) {
      set({
        loadingUniverseDetail: false,
        error: err instanceof Error ? err.message : 'Failed to load node details.',
      });
    }
  },

  setUniverseFocusNode: (universeFocusNodeId) => set({ universeFocusNodeId }),

  setHoveredUniverseNode: (hoveredUniverseNodeId) => set({ hoveredUniverseNodeId }),

  setUniverseViewMode: (universeViewMode) => set({ universeViewMode }),

  loadJourneyDashboard: async (periodOverride) => {
    const period = periodOverride ?? get().journeyPeriod;
    set({ loadingJourney: true });
    try {
      const journeyData = await provider.getJourneyDashboard(period);
      set({
        journeyPeriod: period,
        journeyData,
        loadingJourney: false,
      });
    } catch (err) {
      set({
        loadingJourney: false,
        error: err instanceof Error ? err.message : 'Failed to load My Journey dashboard.',
      });
    }
  },

  setJourneyPeriod: async (period) => {
    set({ journeyPeriod: period });
    await get().loadJourneyDashboard(period);
  },

  setSelectedJourneyDayKey: (selectedJourneyDayKey) => set({ selectedJourneyDayKey }),

  acknowledgeJourneyNotifications: async (achievementIds) => {
    if (achievementIds.length === 0) return;
    try {
      await provider.acknowledgeJourneyNotifications(achievementIds);
      const current = get().journeyData;
      if (current) {
        const ackSet = new Set(achievementIds);
        set({
          journeyData: {
            ...current,
            newlyUnlockedAchievements: current.newlyUnlockedAchievements.filter(
              (a) => !ackSet.has(a.definition.id)
            ),
            achievements: current.achievements.map((a) =>
              ackSet.has(a.definition.id) ? { ...a, notificationSeen: true } : a
            ),
          },
        });
      }
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to update notification state.',
      });
    }
  },

  resetJourneyStats: async () => {
    set({ loadingJourney: true });
    try {
      await provider.resetJourneyStats();
      await get().loadJourneyDashboard();
      set({
        selectedJourneyDayKey: null,
        statusNotice:
          'Journey statistics, streaks, and achievements reset. Your browsing history and saved memories remain intact.',
      });
    } catch (err) {
      set({
        loadingJourney: false,
        error: err instanceof Error ? err.message : 'Failed to reset journey statistics.',
      });
    }
  },

  loadDiscoverDashboard: async (forceRefresh = false) => {
    set({ loadingDiscover: true });
    try {
      const discoverData = await provider.getDiscoverDashboard(forceRefresh);
      set((state) => ({
        discoverData,
        loadingDiscover: false,
        selectedDiscoverWeekKey:
          state.selectedDiscoverWeekKey &&
          discoverData.weeklyReports.some((r) => r.periodKey === state.selectedDiscoverWeekKey)
            ? state.selectedDiscoverWeekKey
            : discoverData.weeklyReports[0]?.periodKey ?? null,
        selectedDiscoverMonthKey:
          state.selectedDiscoverMonthKey &&
          discoverData.monthlyReports.some((r) => r.periodKey === state.selectedDiscoverMonthKey)
            ? state.selectedDiscoverMonthKey
            : discoverData.monthlyReports[0]?.periodKey ?? null,
      }));
    } catch (err) {
      set({
        loadingDiscover: false,
        error: err instanceof Error ? err.message : 'Failed to load Discover feed.',
      });
    }
  },

  submitDiscoveryFeedback: async (discoveryId, feedbackType) => {
    try {
      const discoverData = await provider.submitDiscoveryFeedback(discoveryId, feedbackType);
      const notice =
        feedbackType === 'dismiss'
          ? 'Discovery dismissed. You can restore it anytime from the Dismissed archive.'
          : feedbackType === 'restore'
          ? 'Discovery restored to your feed.'
          : feedbackType === 'useful'
          ? 'Marked as useful — Discover will prioritize similar signals.'
          : feedbackType === 'not_relevant'
          ? 'Marked not relevant — future Discover ranking adjusted.'
          : null;
      set({
        discoverData,
        ...(notice ? { statusNotice: notice } : {}),
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to record discovery feedback.',
      });
    }
  },

  markDiscoveriesRead: async (discoveryIds) => {
    if (discoveryIds.length === 0) return;
    try {
      await provider.markDiscoveriesRead(discoveryIds);
      const current = get().discoverData;
      if (current) {
        const readSet = new Set(discoveryIds);
        const markList = (list: typeof current.discoveries) =>
          list.map((d) =>
            readSet.has(d.id) && d.status === 'unread' ? { ...d, status: 'read' as const } : d
          );
        const discoveries = markList(current.discoveries);
        set({
          discoverData: {
            ...current,
            discoveries,
            sections: {
              today: markList(current.sections.today),
              trending: markList(current.sections.trending),
              newDiscoveries: markList(current.sections.newDiscoveries),
              rediscover: markList(current.sections.rediscover),
              connected: markList(current.sections.connected),
              weeklyHighlights: markList(current.sections.weeklyHighlights),
            },
            unreadCount: discoveries.filter((d) => d.status === 'unread').length,
          },
        });
      }
    } catch {
      // Non-critical read-state sync error
    }
  },

  updateDiscoveryPreferences: async (partial) => {
    try {
      await provider.updateDiscoveryPreferences(partial);
      await get().loadDiscoverDashboard(true);
      set({ statusNotice: 'Updated Discover preferences.' });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to update Discover preferences.',
      });
    }
  },

  clearDiscoveryHistory: async () => {
    set({ loadingDiscover: true });
    try {
      const discoverData = await provider.clearDiscoveryHistory();
      set({
        discoverData,
        loadingDiscover: false,
        statusNotice: 'Cleared discovery history and feedback cache.',
      });
    } catch (err) {
      set({
        loadingDiscover: false,
        error: err instanceof Error ? err.message : 'Failed to clear discovery history.',
      });
    }
  },

  setSelectedDiscoverWeekKey: (selectedDiscoverWeekKey) => set({ selectedDiscoverWeekKey }),
  setSelectedDiscoverMonthKey: (selectedDiscoverMonthKey) => set({ selectedDiscoverMonthKey }),

  loadAssistantWorkspace: async (conversationId) => {
    set({ loadingAssistant: true, assistantError: null });
    try {
      const targetId =
        conversationId === undefined
          ? get().assistantWorkspace?.activeConversationId ?? null
          : conversationId;
      const assistantWorkspace = await provider.getAssistantWorkspace(targetId);
      set({ assistantWorkspace, loadingAssistant: false });
    } catch (err) {
      set({
        loadingAssistant: false,
        assistantError: err instanceof Error ? err.message : 'Failed to load LifeTabs AI.',
      });
    }
  },

  selectAssistantConversation: async (conversationId) => {
    await get().loadAssistantWorkspace(conversationId);
  },

  createAssistantConversation: async (title) => {
    set({ assistantError: null });
    try {
      const created = await provider.createAssistantConversation(title);
      await get().loadAssistantWorkspace(created.id);
    } catch (err) {
      set({
        assistantError:
          err instanceof Error ? err.message : 'Failed to start a new conversation.',
      });
    }
  },

  renameAssistantConversation: async (conversationId, title) => {
    try {
      await provider.renameAssistantConversation(conversationId, title);
      await get().loadAssistantWorkspace(get().assistantWorkspace?.activeConversationId ?? null);
    } catch (err) {
      set({
        assistantError: err instanceof Error ? err.message : 'Failed to rename conversation.',
      });
    }
  },

  deleteAssistantConversation: async (conversationId) => {
    try {
      const currentActive = get().assistantWorkspace?.activeConversationId ?? null;
      await provider.deleteAssistantConversation(conversationId);
      const nextActive = currentActive === conversationId ? null : currentActive;
      await get().loadAssistantWorkspace(nextActive);
      set({
        statusNotice:
          'Deleted conversation (browsing history and saved memories remain untouched).',
      });
    } catch (err) {
      set({
        assistantError: err instanceof Error ? err.message : 'Failed to delete conversation.',
      });
    }
  },

  clearAssistantConversations: async () => {
    try {
      await provider.clearAssistantConversations();
      await get().loadAssistantWorkspace(null);
      set({
        statusNotice:
          'Cleared all LifeTabs AI conversations (browsing history and saved memories preserved).',
      });
    } catch (err) {
      set({
        assistantError: err instanceof Error ? err.message : 'Failed to clear conversations.',
      });
    }
  },

  cancelAssistantRequest: () => {
    const controller = get().assistantAbortController;
    if (controller) {
      controller.abort();
    }
    set({
      askingAssistant: false,
      streamingAssistantText: '',
      streamingAssistantLabel: null,
      assistantAbortController: null,
    });
  },

  askAssistant: async (question) => {
    const trimmed = question.trim();
    if (!trimmed) return;
    get().assistantAbortController?.abort();
    const controller = new AbortController();
    set({
      askingAssistant: true,
      streamingAssistantText: '',
      streamingAssistantLabel: 'Searching local browsing memory…',
      assistantAbortController: controller,
      assistantError: null,
    });
    try {
      const activeId = get().assistantWorkspace?.activeConversationId ?? null;
      const result = await provider.askAssistantStream(trimmed, activeId, {
        signal: controller.signal,
        onEvent: (update) => {
          if (get().assistantAbortController !== controller) return;
          set({
            streamingAssistantText: update.text,
            streamingAssistantLabel: update.label,
          });
        },
      });
      if (get().assistantAbortController !== controller) return;
      if (!result) {
        set({
          askingAssistant: false,
          streamingAssistantText: '',
          streamingAssistantLabel: null,
          assistantAbortController: null,
        });
        return;
      }
      const updated = await provider.getAssistantWorkspace(result.conversationId);
      set({
        assistantWorkspace: updated,
        askingAssistant: false,
        streamingAssistantText: '',
        streamingAssistantLabel: null,
        assistantAbortController: null,
      });
    } catch (err) {
      if (get().assistantAbortController !== controller) return;
      set({
        askingAssistant: false,
        streamingAssistantText: '',
        streamingAssistantLabel: null,
        assistantAbortController: null,
        assistantError: err instanceof Error ? err.message : 'Unable to answer question.',
      });
    }
  },

  regenerateAssistantAnswer: async () => {
    const activeId = get().assistantWorkspace?.activeConversationId;
    if (!activeId) return;
    set({ askingAssistant: true, assistantError: null });
    try {
      await provider.regenerateAssistantAnswer(activeId);
      const updated = await provider.getAssistantWorkspace(activeId);
      set({ assistantWorkspace: updated, askingAssistant: false });
    } catch (err) {
      set({
        askingAssistant: false,
        assistantError: err instanceof Error ? err.message : 'Unable to regenerate response.',
      });
    }
  },

  updateAssistantSettings: async (partial) => {
    try {
      const settings = await provider.updateAssistantSettings(partial);
      if (typeof partial.cloudAiEnabled === 'boolean') {
        const nextExt = await provider.updateSettings({ aiEnabled: settings.cloudAiEnabled });
        set({ settings: nextExt });
      }
      const cur = get().assistantWorkspace;
      if (cur) {
        set({ assistantWorkspace: { ...cur, settings } });
      }
      set({
        statusNotice: settings.cloudAiEnabled
          ? 'Updated LifeTabs AI preferences (Optional AI Assistant opt-in enabled).'
          : 'LifeTabs AI set to Local Assistant (100% offline on-device mode).',
      });
    } catch (err) {
      set({
        assistantError:
          err instanceof Error ? err.message : 'Failed to update assistant settings.',
      });
    }
  },

  dismissAssistantSuggestion: async (suggestionId) => {
    try {
      const settings = await provider.dismissAssistantSuggestion(suggestionId);
      const cur = get().assistantWorkspace;
      if (cur) {
        set({
          assistantWorkspace: {
            ...cur,
            settings,
            suggestions: cur.suggestions.filter((s) => s.id !== suggestionId),
          },
        });
      }
    } catch {
      // Non-critical suggestion dismissal
    }
  },

  clearStatusNotice: () => set({ statusNotice: null }),

  hydrate: async () => {
    set({ loading: true, error: null });
    try {
      const dateFilter = get().dateFilter;
      const [snapshot, settings, activeTab] = await Promise.all([
        provider.getDashboardSnapshot(dateFilter),
        provider.getSettings(),
        provider.getActiveTabContext(),
      ]);
      set({
        snapshot,
        settings,
        collectionStatus: snapshot.collectionStatus,
        hasHistoryPermission: snapshot.hasHistoryPermission,
        activeTab,
        loading: false,
      });
      await get().loadActivityPage(true);
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to initialize LifeTabs analytics.',
      });
    }
  },

  subscribeUpdates: () => {
    return provider.subscribeToUpdates(() => {
      void get().hydrate();
    });
  },

  requestHistoryPermission: async () => {
    set({ error: null });
    try {
      const granted = await provider.requestHistoryPermission();
      const collectionStatus = await provider.getCollectionStatus();
      set({ hasHistoryPermission: granted, collectionStatus });
      if (!granted) {
        set({
          error:
            'History permission was not granted. LifeTabs needs browser history access to index visits locally.',
        });
      }
      return granted;
    } catch (err) {
      set({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to request browser history permission.',
      });
      return false;
    }
  },

  startInitialImport: async (importRangeDays: number) => {
    const controller = new AbortController();
    set({
      syncing: true,
      error: null,
      statusNotice: null,
      collectionStatus: 'importing',
      importAbortController: controller,
      importProgress: {
        processed: 0,
        imported: 0,
        percent: 2,
        statusText: 'Starting local history import...',
        syncStatus: 'running',
      },
    });

    try {
      const result = await provider.startInitialImport(
        importRangeDays,
        (progress) => set({ importProgress: progress }),
        controller.signal
      );

      await get().hydrate();
      set({
        syncing: false,
        importAbortController: null,
        statusNotice: result.message,
      });

      return !result.cancelled;
    } catch (err) {
      set({
        syncing: false,
        importAbortController: null,
        collectionStatus: 'error',
        error: err instanceof Error ? err.message : 'Initial history import failed.',
      });
      return false;
    }
  },

  cancelImport: () => {
    get().importAbortController?.abort();
  },

  syncHistory: async () => {
    set({ syncing: true, error: null, statusNotice: null });
    try {
      const result = await provider.syncHistory();
      await get().hydrate();
      set({
        syncing: false,
        statusNotice: result.message,
      });
    } catch (err) {
      set({
        syncing: false,
        error: err instanceof Error ? err.message : 'History synchronization failed.',
      });
    }
  },

  updateSettings: async (partial) => {
    set({ error: null });
    try {
      const next = await provider.updateSettings(partial);
      await get().hydrate();
      set({ settings: next });
      if (get().activeRoute === 'journey') {
        await get().loadJourneyDashboard();
      }
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to update settings.',
      });
    }
  },

  toggleTrackingPause: async () => {
    const current = get().settings.trackingPaused;
    await get().updateSettings({ trackingPaused: !current });
  },

  clearData: async () => {
    set({ loading: true, error: null });
    try {
      await provider.clearLocalData();
      await get().hydrate();
      set({
        selectedDomainDetail: null,
        selectedTopicId: null,
        selectedMemoryDetail: null,
        memoryResult: { ...EMPTY_MEMORY_RESULT },
        memoryRediscovery: null,
        memoryTags: [],
        memoryCollections: [],
        universeGraph: null,
        selectedUniverseNodeId: null,
        selectedUniverseNodeDetail: null,
        universeFocusNodeId: null,
        hoveredUniverseNodeId: null,
        journeyData: null,
        selectedJourneyDayKey: null,
        discoverData: null,
        selectedDiscoverWeekKey: null,
        selectedDiscoverMonthKey: null,
        assistantWorkspace: null,
        assistantError: null,
        loading: false,
        statusNotice: 'All local browsing visits, saved memories, topics, and aggregates cleared.',
      });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to clear local data.',
      });
    }
  },

  exportData: async () => {
    return provider.exportLocalData();
  },

  validateBackupImport: async (json) => {
    return provider.validateBackupImport(json);
  },

  importData: async (json, mode) => {
    set({ loading: true, error: null });
    try {
      const res = await provider.importLocalData(json, mode);
      await Promise.all([
        get().hydrate(),
        get().loadMemoriesPage(true),
        get().loadMemorySupportData(),
      ]);
      const route = get().activeRoute;
      if (route === 'universe') void get().loadUniverseGraph();
      if (route === 'journey') void get().loadJourneyDashboard();
      if (route === 'discover') void get().loadDiscoverDashboard(true);
      if (route === 'assistant' || route === 'settings') void get().loadAssistantWorkspace();

      set({
        loading: false,
        statusNotice: `Backup restored (${mode}): ${res.importedVisits} visits, ${res.importedMemories} memories, ${res.importedNotes} notes imported.`,
      });
      return res;
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to restore backup archive.',
      });
      throw err;
    }
  },
}));
