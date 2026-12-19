import Dexie, { type EntityTable } from 'dexie';
import type {
  Achievement,
  AchievementDefinition,
  AssistantSettings,
  BrowsingSession,
  Category,
  CategoryOverrideRecord,
  Conversation,
  ConversationMessage,
  DailyStats,
  Discovery,
  DiscoveryFeedback,
  DiscoveryPreferences,
  DiscoveryRunMetadata,
  DiscoveryType,
  Domain,
  ExplorationDay,
  ExtensionSettings,
  IntelligenceMetadataRecord,
  JourneyEvent,
  JourneyMetadataRecord,
  JourneyMilestone,
  Memory,
  MemoryCollection,
  MemoryNote,
  MemoryTag,
  MemoryTagRelation,
  PageTopicRecord,
  SavedMemory,
  SyncState,
  Topic,
  TopicOverrideRecord,
  UserAchievement,
  Visit,
} from '../types/lifetabs';

export interface SettingRecord {
  key: string;
  value: string | number | boolean | string[];
  updatedAt: number;
}

export class LifeTabsDatabase extends Dexie {
  visits!: EntityTable<Visit, 'id'>;
  domains!: EntityTable<Domain, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  topics!: EntityTable<Topic, 'id'>;
  sessions!: EntityTable<BrowsingSession, 'id'>;
  dailyStats!: EntityTable<DailyStats, 'date'>;
  memories!: EntityTable<Memory, 'id'>;
  achievements!: EntityTable<Achievement, 'id'>;
  syncState!: EntityTable<SyncState, 'id'>;
  settings!: EntityTable<SettingRecord, 'key'>;
  categoryOverrides!: EntityTable<CategoryOverrideRecord, 'domain'>;
  topicOverrides!: EntityTable<TopicOverrideRecord, 'key'>;
  pageTopics!: EntityTable<PageTopicRecord, 'id'>;
  intelligenceMetadata!: EntityTable<IntelligenceMetadataRecord, 'id'>;
  savedMemories!: EntityTable<SavedMemory, 'id'>;
  memoryNotes!: EntityTable<MemoryNote, 'id'>;
  memoryTags!: EntityTable<MemoryTag, 'id'>;
  memoryTagRelations!: EntityTable<MemoryTagRelation, 'id'>;
  memoryCollections!: EntityTable<MemoryCollection, 'id'>;
  achievementDefinitions!: EntityTable<AchievementDefinition, 'id'>;
  userAchievements!: EntityTable<UserAchievement, 'id'>;
  journeyEvents!: EntityTable<JourneyEvent, 'id'>;
  explorationDays!: EntityTable<ExplorationDay, 'dateKey'>;
  journeyMilestones!: EntityTable<JourneyMilestone, 'id'>;
  journeyMetadata!: EntityTable<JourneyMetadataRecord, 'id'>;
  discoveries!: EntityTable<Discovery, 'id'>;
  discoveryFeedback!: EntityTable<DiscoveryFeedback, 'id'>;
  discoveryPreferences!: EntityTable<DiscoveryPreferences, 'id'>;
  discoveryRunMetadata!: EntityTable<DiscoveryRunMetadata, 'id'>;
  conversations!: EntityTable<Conversation, 'id'>;
  conversationMessages!: EntityTable<ConversationMessage, 'id'>;
  assistantSettings!: EntityTable<AssistantSettings, 'id'>;

  constructor() {
    super('LifeTabsDB');

    this.version(1).stores({
      visits: '++id, url, normalizedUrl, domain, visitTime, categoryId, *topicIds, sessionId',
      domains: 'id, domain, categoryId, firstVisitedAt, lastVisitedAt, visitCount',
      categories: 'id, name',
      topics: 'id, name, categoryId, visitCount',
      sessions: 'id, startTime, endTime, primaryCategory',
      dailyStats: 'date, totalVisits, uniqueDomains',
      memories: 'id, domain, createdAt, isPinned, *tags',
      achievements: 'id, unlockedAt, progress, target',
      syncState: 'id, lastSyncTimestamp, initialImportComplete',
      settings: 'key, updatedAt',
    });

    this.version(2).stores({
      visits:
        '++id, url, normalizedUrl, domain, visitTime, categoryId, *topicIds, sessionId, [domain+visitTime]',
      domains: 'id, domain, categoryId, firstVisitedAt, lastVisitedAt, visitCount',
      categories: 'id, name',
      topics: 'id, name, categoryId, visitCount',
      sessions: 'id, startTime, endTime, primaryCategory',
      dailyStats: 'date, totalVisits, uniqueDomains',
      memories: 'id, domain, createdAt, isPinned, *tags',
      achievements: 'id, unlockedAt, progress, target',
      syncState: 'id, lastSyncTimestamp, initialImportComplete',
      settings: 'key, updatedAt',
    });

    this.version(3)
      .stores({
        visits:
          '++id, &visitKey, url, normalizedUrl, domain, visitTime, categoryId, *topicIds, sessionId, isExcluded, [domain+visitTime]',
        domains: 'id, &domain, categoryId, firstVisitedAt, lastVisitedAt, visitCount',
        categories: 'id, name',
        topics: 'id, name, categoryId, visitCount',
        sessions: 'id, startTime, endTime, primaryCategory',
        dailyStats: 'date, totalVisits, uniqueDomains',
        memories: 'id, domain, createdAt, isPinned, *tags',
        achievements: 'id, unlockedAt, progress, target',
        syncState: 'id, lastSuccessfulSyncTimestamp, syncStatus, initialImportComplete',
        settings: 'key, updatedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('visits')
          .toCollection()
          .modify((visit: Partial<Visit>) => {
            if (!visit.visitKey) {
              visit.visitKey = `${visit.normalizedUrl ?? visit.url ?? 'unknown'}::${
                visit.visitTime ?? Date.now()
              }`;
            }
            if (typeof visit.isExcluded !== 'boolean') {
              visit.isExcluded = false;
            }
          });
      });

    // Version 4: Add [categoryId+visitTime] compound index for fast Phase 3 category+date analytics
    this.version(4).stores({
      visits:
        '++id, &visitKey, url, normalizedUrl, domain, visitTime, categoryId, *topicIds, sessionId, isExcluded, [domain+visitTime], [categoryId+visitTime]',
      domains: 'id, &domain, categoryId, firstVisitedAt, lastVisitedAt, visitCount',
      categories: 'id, name',
      topics: 'id, name, categoryId, visitCount',
      sessions: 'id, startTime, endTime, primaryCategory',
      dailyStats: 'date, totalVisits, uniqueDomains',
      memories: 'id, domain, createdAt, isPinned, *tags',
      achievements: 'id, unlockedAt, progress, target',
      syncState: 'id, lastSuccessfulSyncTimestamp, syncStatus, initialImportComplete',
      settings: 'key, updatedAt',
    });

    // Version 5 (Phase 4): Local Intelligence, topic extraction, overrides, and processing checkpoints
    this.version(5)
      .stores({
        visits:
          '++id, &visitKey, url, normalizedUrl, domain, visitTime, categoryId, *topicIds, sessionId, isExcluded, [domain+visitTime], [categoryId+visitTime]',
        domains: 'id, &domain, categoryId, firstVisitedAt, lastVisitedAt, visitCount',
        categories: 'id, name',
        topics:
          'id, &slug, name, categoryId, parentTopicId, visitCount, important, isCustom, firstSeenAt, lastSeenAt',
        sessions: 'id, startTime, endTime, primaryCategory',
        dailyStats: 'date, totalVisits, uniqueDomains',
        memories: 'id, domain, createdAt, isPinned, *tags',
        achievements: 'id, unlockedAt, progress, target',
        syncState: 'id, lastSuccessfulSyncTimestamp, syncStatus, initialImportComplete',
        settings: 'key, updatedAt',
        categoryOverrides: 'domain, categoryId, excludedFromIntelligence, updatedAt',
        topicOverrides: 'key, domain, topicId, action, updatedAt',
        pageTopics:
          '++id, &visitKey, domain, visitTime, primaryCategoryId, processedAt, *topicIds',
        intelligenceMetadata: 'id, lastProcessedVisitTime, status, updatedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('topics')
          .toCollection()
          .modify((topic: Partial<Topic>) => {
            if (!topic.slug && topic.id) {
              topic.slug = topic.id;
            }
            if (typeof topic.important !== 'boolean') {
              topic.important = false;
            }
            if (typeof topic.isCustom !== 'boolean') {
              topic.isCustom = false;
            }
          });
      });

    // Version 6 (Phase 5): My Memory personal knowledge base (SavedMemories, Notes, Tags, Collections)
    this.version(6)
      .stores({
        visits:
          '++id, &visitKey, url, normalizedUrl, domain, visitTime, categoryId, *topicIds, sessionId, isExcluded, [domain+visitTime], [categoryId+visitTime]',
        domains: 'id, &domain, categoryId, firstVisitedAt, lastVisitedAt, visitCount',
        categories: 'id, name',
        topics:
          'id, &slug, name, categoryId, parentTopicId, visitCount, important, isCustom, firstSeenAt, lastSeenAt',
        sessions: 'id, startTime, endTime, primaryCategory',
        dailyStats: 'date, totalVisits, uniqueDomains',
        memories: 'id, domain, createdAt, isPinned, *tags',
        achievements: 'id, unlockedAt, progress, target',
        syncState: 'id, lastSuccessfulSyncTimestamp, syncStatus, initialImportComplete',
        settings: 'key, updatedAt',
        categoryOverrides: 'domain, categoryId, excludedFromIntelligence, updatedAt',
        topicOverrides: 'key, domain, topicId, action, updatedAt',
        pageTopics:
          '++id, &visitKey, domain, visitTime, primaryCategoryId, processedAt, *topicIds',
        intelligenceMetadata: 'id, lastProcessedVisitTime, status, updatedAt',
        savedMemories:
          'id, &normalizedUrl, domain, categoryId, savedAt, updatedAt, lastVisitedAt, *topicIds, *collectionIds',
        memoryNotes: 'id, &memoryId, updatedAt',
        memoryTags: 'id, &normalizedName, name, createdAt',
        memoryTagRelations: 'id, memoryId, tagId, [memoryId+tagId], createdAt',
        memoryCollections: 'id, &name, createdAt',
      })
      .upgrade(async (tx) => {
        const now = Date.now();
        const collectionsTable = tx.table('memoryCollections');
        const existingDefault = await collectionsTable.get('default');
        if (!existingDefault) {
          await collectionsTable.put({
            id: 'default',
            name: 'Personal Library',
            description: 'Default collection for saved pages, notes, and research references.',
            createdAt: now,
            updatedAt: now,
          });
        }

        // Migrate any legacy Phase 1/2 db.memories records into savedMemories
        const legacyMemories = (await tx.table('memories').toArray()) as Memory[];
        if (legacyMemories.length === 0) return;

        const savedTable = tx.table('savedMemories');
        const notesTable = tx.table('memoryNotes');
        const tagsTable = tx.table('memoryTags');
        const relTable = tx.table('memoryTagRelations');

        for (const leg of legacyMemories) {
          const fallbackUrl = `https://${leg.domain}/#memory-${encodeURIComponent(leg.id)}`;
          const existing = await savedTable.where('normalizedUrl').equals(fallbackUrl).first();
          if (existing) continue;

          await savedTable.put({
            id: leg.id,
            titleSnapshot: leg.title,
            normalizedUrl: fallbackUrl,
            url: fallbackUrl,
            domain: leg.domain,
            categoryId: 'other',
            topicIds: [],
            collectionIds: ['default'],
            firstVisitedAt: leg.createdAt,
            lastVisitedAt: leg.createdAt,
            visitCount: Math.max(1, leg.sourceVisitIds?.length ?? 1),
            savedAt: leg.createdAt,
            updatedAt: leg.createdAt,
            isPinned: Boolean(leg.isPinned),
            deletedAt: null,
          });

          if (leg.description?.trim()) {
            await notesTable.put({
              id: `note_${leg.id}`,
              memoryId: leg.id,
              content: leg.description.trim(),
              createdAt: leg.createdAt,
              updatedAt: leg.createdAt,
            });
          }

          for (const rawTag of leg.tags ?? []) {
            const normName = rawTag.trim().toLowerCase();
            if (!normName) continue;
            let tag = await tagsTable.where('normalizedName').equals(normName).first();
            if (!tag) {
              tag = {
                id: `tag_${normName.replace(/[^a-z0-9-]+/g, '-')}`,
                name: rawTag.trim(),
                normalizedName: normName,
                createdAt: leg.createdAt,
              };
              await tagsTable.put(tag);
            }
            await relTable.put({
              id: `${leg.id}::${tag.id}`,
              memoryId: leg.id,
              tagId: tag.id,
              createdAt: leg.createdAt,
            });
          }
        }
      });

    // Version 7 (Phase 7): My Journey — Achievements, Exploration Calendar, Milestones & Timeline Events
    this.version(7).stores({
      visits:
        '++id, &visitKey, url, normalizedUrl, domain, visitTime, categoryId, *topicIds, sessionId, isExcluded, [domain+visitTime], [categoryId+visitTime]',
      domains: 'id, &domain, categoryId, firstVisitedAt, lastVisitedAt, visitCount',
      categories: 'id, name',
      topics:
        'id, &slug, name, categoryId, parentTopicId, visitCount, important, isCustom, firstSeenAt, lastSeenAt',
      sessions: 'id, startTime, endTime, primaryCategory',
      dailyStats: 'date, totalVisits, uniqueDomains',
      memories: 'id, domain, createdAt, isPinned, *tags',
      achievements: 'id, unlockedAt, progress, target',
      syncState: 'id, lastSuccessfulSyncTimestamp, syncStatus, initialImportComplete',
      settings: 'key, updatedAt',
      categoryOverrides: 'domain, categoryId, excludedFromIntelligence, updatedAt',
      topicOverrides: 'key, domain, topicId, action, updatedAt',
      pageTopics:
        '++id, &visitKey, domain, visitTime, primaryCategoryId, processedAt, *topicIds',
      intelligenceMetadata: 'id, lastProcessedVisitTime, status, updatedAt',
      savedMemories:
        'id, &normalizedUrl, domain, categoryId, savedAt, updatedAt, lastVisitedAt, *topicIds, *collectionIds',
      memoryNotes: 'id, &memoryId, updatedAt',
      memoryTags: 'id, &normalizedName, name, createdAt',
      memoryTagRelations: 'id, memoryId, tagId, [memoryId+tagId], createdAt',
      memoryCollections: 'id, &name, createdAt',
      achievementDefinitions: '&id, category, ruleType, tier, createdAt',
      userAchievements: '&id, &achievementId, status, unlockedAt, updatedAt',
      journeyEvents: '&id, eventType, eventDate, relatedEntityId, createdAt',
      explorationDays: '&dateKey, qualifyingActivity, importedOnly, calculatedAt',
      journeyMilestones: '&id, milestoneType, achievedAt',
      journeyMetadata: '&id, lastProcessedVisitTime, updatedAt',
    });

    // Version 8 (Phase 8): Discover — Personalized Discoveries, Feedback, Preferences & Run Metadata
    this.version(8).stores({
      visits:
        '++id, &visitKey, url, normalizedUrl, domain, visitTime, categoryId, *topicIds, sessionId, isExcluded, [domain+visitTime], [categoryId+visitTime]',
      domains: 'id, &domain, categoryId, firstVisitedAt, lastVisitedAt, visitCount',
      categories: 'id, name',
      topics:
        'id, &slug, name, categoryId, parentTopicId, visitCount, important, isCustom, firstSeenAt, lastSeenAt',
      sessions: 'id, startTime, endTime, primaryCategory',
      dailyStats: 'date, totalVisits, uniqueDomains',
      memories: 'id, domain, createdAt, isPinned, *tags',
      achievements: 'id, unlockedAt, progress, target',
      syncState: 'id, lastSuccessfulSyncTimestamp, syncStatus, initialImportComplete',
      settings: 'key, updatedAt',
      categoryOverrides: 'domain, categoryId, excludedFromIntelligence, updatedAt',
      topicOverrides: 'key, domain, topicId, action, updatedAt',
      pageTopics:
        '++id, &visitKey, domain, visitTime, primaryCategoryId, processedAt, *topicIds',
      intelligenceMetadata: 'id, lastProcessedVisitTime, status, updatedAt',
      savedMemories:
        'id, &normalizedUrl, domain, categoryId, savedAt, updatedAt, lastVisitedAt, *topicIds, *collectionIds',
      memoryNotes: 'id, &memoryId, updatedAt',
      memoryTags: 'id, &normalizedName, name, createdAt',
      memoryTagRelations: 'id, memoryId, tagId, [memoryId+tagId], createdAt',
      memoryCollections: 'id, &name, createdAt',
      achievementDefinitions: '&id, category, ruleType, tier, createdAt',
      userAchievements: '&id, &achievementId, status, unlockedAt, updatedAt',
      journeyEvents: '&id, eventType, eventDate, relatedEntityId, createdAt',
      explorationDays: '&dateKey, qualifyingActivity, importedOnly, calculatedAt',
      journeyMilestones: '&id, milestoneType, achievedAt',
      journeyMetadata: '&id, lastProcessedVisitTime, updatedAt',
      discoveries:
        '&id, type, status, confidence, relevanceScore, generatedAt, periodStart, periodEnd, *relatedTopicIds, *relatedCategoryIds',
      discoveryFeedback: '&id, discoveryId, feedbackType, createdAt',
      discoveryPreferences: '&id, enabled, frequency, updatedAt',
      discoveryRunMetadata: '&id, lastRunAt, status',
    });

    // Version 9 (Phase 9): LifeTabs AI — Personal Browsing Assistant Conversations & Settings
    this.version(9).stores({
      visits:
        '++id, &visitKey, url, normalizedUrl, domain, visitTime, categoryId, *topicIds, sessionId, isExcluded, [domain+visitTime], [categoryId+visitTime]',
      domains: 'id, &domain, categoryId, firstVisitedAt, lastVisitedAt, visitCount',
      categories: 'id, name',
      topics:
        'id, &slug, name, categoryId, parentTopicId, visitCount, important, isCustom, firstSeenAt, lastSeenAt',
      sessions: 'id, startTime, endTime, primaryCategory',
      dailyStats: 'date, totalVisits, uniqueDomains',
      memories: 'id, domain, createdAt, isPinned, *tags',
      achievements: 'id, unlockedAt, progress, target',
      syncState: 'id, lastSuccessfulSyncTimestamp, syncStatus, initialImportComplete',
      settings: 'key, updatedAt',
      categoryOverrides: 'domain, categoryId, excludedFromIntelligence, updatedAt',
      topicOverrides: 'key, domain, topicId, action, updatedAt',
      pageTopics:
        '++id, &visitKey, domain, visitTime, primaryCategoryId, processedAt, *topicIds',
      intelligenceMetadata: 'id, lastProcessedVisitTime, status, updatedAt',
      savedMemories:
        'id, &normalizedUrl, domain, categoryId, savedAt, updatedAt, lastVisitedAt, *topicIds, *collectionIds',
      memoryNotes: 'id, &memoryId, updatedAt',
      memoryTags: 'id, &normalizedName, name, createdAt',
      memoryTagRelations: 'id, memoryId, tagId, [memoryId+tagId], createdAt',
      memoryCollections: 'id, &name, createdAt',
      achievementDefinitions: '&id, category, ruleType, tier, createdAt',
      userAchievements: '&id, &achievementId, status, unlockedAt, updatedAt',
      journeyEvents: '&id, eventType, eventDate, relatedEntityId, createdAt',
      explorationDays: '&dateKey, qualifyingActivity, importedOnly, calculatedAt',
      journeyMilestones: '&id, milestoneType, achievedAt',
      journeyMetadata: '&id, lastProcessedVisitTime, updatedAt',
      discoveries:
        '&id, type, status, confidence, relevanceScore, generatedAt, periodStart, periodEnd, *relatedTopicIds, *relatedCategoryIds',
      discoveryFeedback: '&id, discoveryId, feedbackType, createdAt',
      discoveryPreferences: '&id, enabled, frequency, updatedAt',
      discoveryRunMetadata: '&id, lastRunAt, status',
      conversations: '&id, lastMessageAt, updatedAt, createdAt',
      conversationMessages: '&id, conversationId, [conversationId+createdAt], createdAt',
      assistantSettings: '&id, updatedAt',
    });
  }
}

export const db = new LifeTabsDatabase();

export const INITIAL_CATEGORIES: Category[] = [
  {
    id: 'programming',
    name: 'Programming',
    description: 'Code repositories, developer documentation, package registries, and debugging.',
    color: '#6366F1',
    icon: 'Code2',
  },
  {
    id: 'ai-ml',
    name: 'Artificial Intelligence',
    description: 'Model research, AI engineering tools, papers, agents, and prompt architecture.',
    color: '#38BDF8',
    icon: 'Sparkles',
  },
  {
    id: 'technology',
    name: 'Technology',
    description: 'Hardware, cloud infrastructure, developer platforms, and tech ecosystems.',
    color: '#818CF8',
    icon: 'Cpu',
  },
  {
    id: 'education',
    name: 'Education',
    description: 'Courses, encyclopedias, tutorials, and academic publications.',
    color: '#34D399',
    icon: 'GraduationCap',
  },
  {
    id: 'business',
    name: 'Business',
    description: 'Product strategy, team workspaces, operations, and SaaS platforms.',
    color: '#A78BFA',
    icon: 'Briefcase',
  },
  {
    id: 'finance',
    name: 'Finance',
    description: 'Markets, personal banking, mutual funds, accounting, and investment research.',
    color: '#10B981',
    icon: 'Landmark',
  },
  {
    id: 'news',
    name: 'News',
    description: 'Current events, industry newsletters, and editorial journalism.',
    color: '#F59E0B',
    icon: 'Newspaper',
  },
  {
    id: 'entertainment',
    name: 'Entertainment',
    description: 'Video platforms, music, podcasts, and interactive media.',
    color: '#F472B6',
    icon: 'PlayCircle',
  },
  {
    id: 'shopping',
    name: 'Shopping',
    description: 'Retail storefronts, product comparisons, and digital marketplaces.',
    color: '#FB923C',
    icon: 'ShoppingBag',
  },
  {
    id: 'travel',
    name: 'Travel',
    description: 'Flights, maps, itineraries, accommodations, and destination planning.',
    color: '#2DD4BF',
    icon: 'Compass',
  },
  {
    id: 'health-fitness',
    name: 'Health & Fitness',
    description: 'Nutrition, training logs, sleep research, and medical references.',
    color: '#4ADE80',
    icon: 'HeartPulse',
  },
  {
    id: 'social-media',
    name: 'Social Media',
    description: 'Community feeds, discussions, and public social networks.',
    color: '#60A5FA',
    icon: 'MessageSquare',
  },
  {
    id: 'lifestyle',
    name: 'Lifestyle',
    description: 'Home design, cooking, hobbies, reading lists, and everyday culture.',
    color: '#F97316',
    icon: 'Coffee',
  },
  {
    id: 'productivity',
    name: 'Productivity',
    description: 'Task managers, calendars, note-taking systems, and personal workflows.',
    color: '#22D3EE',
    icon: 'CheckSquare',
  },
  {
    id: 'other',
    name: 'Other',
    description: 'General web utilities and uncategorized destinations.',
    color: '#94A3B8',
    icon: 'Globe',
  },
];

export const DEFAULT_SETTINGS: ExtensionSettings = {
  collectionEnabled: true,
  trackingPaused: false,
  consentGranted: false,
  newTabEnabled: true,
  excludedDomains: ['accounts.google.com', '1password.com', 'bitwarden.com'],
  retentionDays: 90,
  dailyAggregateRetentionDays: 365,
  importRangeDays: 90,
  sessionGapMinutes: 30,
  idleThresholdSeconds: 60,
  aiEnabled: false,
  theme: 'dark',
  reducedMotion: false,
  journeyPaused: false,
  journeyNotificationsEnabled: true,
  includeImportedHistoryInJourney: false,
  includeImportedHistoryInStreaks: false,
};

export async function ensureSeededCategories(): Promise<void> {
  const existing = await db.categories.toArray();
  const existingMap = new Map(existing.map((c) => [c.id, c]));
  const missingOrUpdated = INITIAL_CATEGORIES.filter((cat) => {
    const cur = existingMap.get(cat.id);
    return !cur || cur.name !== cat.name;
  });
  if (missingOrUpdated.length > 0) {
    await db.categories.bulkPut(missingOrUpdated);
  }
}

export const DEFAULT_COLLECTION: MemoryCollection = {
  id: 'default',
  name: 'Personal Library',
  description: 'Default collection for saved pages, notes, and research references.',
  createdAt: 0,
  updatedAt: 0,
};

export async function ensureSeededCollections(): Promise<void> {
  const existing = await db.memoryCollections.get('default');
  if (!existing) {
    const now = Date.now();
    await db.memoryCollections.put({
      ...DEFAULT_COLLECTION,
      createdAt: now,
      updatedAt: now,
    });
  }
}

export const EMPTY_SYNC_STATE: SyncState = {
  id: 'primary',
  lastSuccessfulSyncTimestamp: 0,
  lastImportedDate: 0,
  importRangeDays: 90,
  syncStatus: 'idle',
  checkpointTimestamp: 0,
  totalProcessed: 0,
  totalImported: 0,
  initialImportComplete: false,
  lastError: null,
};

export const ALL_DISCOVERY_TYPES: DiscoveryType[] = [
  'TRENDING_TOPIC',
  'NEW_TOPIC',
  'RECURRING_INTEREST',
  'INTEREST_SHIFT',
  'CONNECTED_INTERESTS',
  'REDISCOVER_PAGE',
  'REDISCOVER_MEMORY',
  'CATEGORY_EXPLORATION',
  'TOPIC_DIVERSITY',
  'WEEKLY_HIGHLIGHT',
  'MONTHLY_HIGHLIGHT',
];

export const DEFAULT_DISCOVERY_PREFERENCES: DiscoveryPreferences = {
  id: 'primary',
  enabled: true,
  weeklySummariesEnabled: true,
  monthlySummariesEnabled: true,
  notificationsEnabled: false,
  frequency: 'daily',
  enabledTypes: [...ALL_DISCOVERY_TYPES],
  hiddenCategories: [],
  excludedDomains: [],
  updatedAt: 0,
};

export async function ensureSeededDiscoveryPreferences(): Promise<DiscoveryPreferences> {
  const existing = await db.discoveryPreferences.get('primary');
  if (existing) {
    return {
      ...DEFAULT_DISCOVERY_PREFERENCES,
      ...existing,
      enabledTypes:
        existing.enabledTypes?.length > 0 ? existing.enabledTypes : [...ALL_DISCOVERY_TYPES],
      hiddenCategories: existing.hiddenCategories ?? [],
      excludedDomains: existing.excludedDomains ?? [],
    };
  }
  const seeded: DiscoveryPreferences = {
    ...DEFAULT_DISCOVERY_PREFERENCES,
    updatedAt: Date.now(),
  };
  await db.discoveryPreferences.put(seeded);
  return seeded;
}

export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettings = {
  id: 'primary',
  mode: 'local',
  provider: 'local',
  cloudAiEnabled: false,
  modelId: 'gemini-helium',
  streamingEnabled: true,
  privacyPreferences: {
    includeNotes: false,
    includeUrls: false,
    includePinnedMemories: false,
    excludeSensitiveAndExcludedDomains: true,
    maxContextRecords: 8,
    consentAcknowledgedAt: null,
  },
  dismissedSuggestionIds: [],
  updatedAt: 0,
};

export async function ensureSeededAssistantSettings(): Promise<AssistantSettings> {
  const existing = await db.assistantSettings.get('primary');
  if (existing) {
    return {
      ...DEFAULT_ASSISTANT_SETTINGS,
      ...existing,
      privacyPreferences: {
        ...DEFAULT_ASSISTANT_SETTINGS.privacyPreferences,
        ...(existing.privacyPreferences ?? {}),
        excludeSensitiveAndExcludedDomains: true,
      },
      dismissedSuggestionIds: existing.dismissedSuggestionIds ?? [],
    };
  }
  const seeded: AssistantSettings = {
    ...DEFAULT_ASSISTANT_SETTINGS,
    privacyPreferences: { ...DEFAULT_ASSISTANT_SETTINGS.privacyPreferences },
    updatedAt: Date.now(),
  };
  await db.assistantSettings.put(seeded);
  return seeded;
}

