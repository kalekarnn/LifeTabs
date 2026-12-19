import { z } from 'zod';

export type RuntimeMode = 'extension' | 'preview';

export type DashboardRoute =
  | 'today'
  | 'universe'
  | 'memory'
  | 'journey'
  | 'discover'
  | 'assistant'
  | 'settings';

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | '90d'
  | 'all'
  | 'custom';

export interface DateFilterState {
  preset: DateRangePreset;
  customStart?: string; // Local YYYY-MM-DD
  customEnd?: string; // Local YYYY-MM-DD
}

export type PreviewSurface = 'dashboard' | 'popup' | 'newtab' | 'options';

export type CollectionStatus =
  | 'active'
  | 'paused'
  | 'disabled'
  | 'permission_required'
  | 'importing'
  | 'error';

export type SyncStatus = 'idle' | 'running' | 'completed' | 'cancelled' | 'error';

export type DomainSortKey = 'most_visited' | 'recently_visited' | 'newly_discovered';

export type ClassificationMethod =
  | 'manual_override'
  | 'confirmed_history'
  | 'domain_and_title'
  | 'domain_rule'
  | 'title_keyword'
  | 'fallback';

export interface ClassificationResult {
  categoryId: string;
  secondaryCategoryId?: string;
  confidence: number; // Calibrated 0..1
  method: ClassificationMethod;
  matchedSignals: string[];
  reason: string;
  classifiedAt: number;
  isManualOverride: boolean;
  excludedFromIntelligence?: boolean;
}

export interface ExtractedTopic {
  id: string;
  name: string;
  categoryId: string;
  parentTopicId?: string;
  role: 'primary' | 'secondary';
  matchedTerms: string[];
  confidence: number;
}

export interface Visit {
  id?: number;
  visitKey: string;
  chromeVisitId?: string;
  url: string;
  normalizedUrl: string;
  domain: string;
  title: string;
  visitTime: number;
  transitionType: string;
  categoryId: string;
  topicIds: string[];
  sessionId?: string;
  isExcluded: boolean;
  classificationConfidence?: number;
  classificationMethod?: ClassificationMethod;
  classificationReason?: string;
  secondaryCategoryId?: string;
  isManualCategory?: boolean;
  isImported?: boolean;
}

export interface Domain {
  id: string;
  domain: string;
  displayName: string;
  faviconUrl?: string;
  categoryId: string;
  firstVisitedAt: number;
  lastVisitedAt: number;
  visitCount: number;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
}

export interface Topic {
  id: string;
  slug?: string;
  name: string;
  categoryId: string;
  parentTopicId?: string;
  keywords: string[];
  visitCount: number;
  important?: boolean;
  isCustom?: boolean;
  firstSeenAt?: number;
  lastSeenAt?: number;
}

export interface CategoryOverrideRecord {
  domain: string;
  categoryId: string;
  excludedFromIntelligence: boolean;
  isConfirmed: boolean;
  updatedAt: number;
}

export interface TopicOverrideRecord {
  key: string; // e.g., `${domain}::${action}::${topicId}`
  domain: string; // '*' for global rename/importance, or specific domain
  topicId: string;
  topicName?: string;
  categoryId?: string;
  action: 'add' | 'remove' | 'rename' | 'important';
  updatedAt: number;
}

export interface PageTopicRecord {
  id?: number;
  visitKey: string;
  domain: string;
  title: string;
  visitTime: number;
  primaryCategoryId: string;
  secondaryCategoryId?: string;
  confidence: number;
  method: ClassificationMethod;
  reason: string;
  matchedSignals: string[];
  isManualOverride: boolean;
  topicIds: string[];
  topicNames: string[];
  primaryTopicId?: string;
  processedAt: number;
}

export interface IntelligenceMetadataRecord {
  id: string; // 'primary'
  lastProcessedVisitTime: number;
  processedCount: number;
  status: 'idle' | 'running' | 'completed' | 'error';
  updatedAt: number;
  lastError?: string | null;
}

export interface BrowsingSession {
  id: string;
  startTime: number;
  endTime: number;
  visitCount: number;
  domains: string[];
  primaryCategory: string;
}

export interface DailyStats {
  date: string; // Local YYYY-MM-DD
  totalVisits: number;
  uniqueDomains: number;
  categoryDistribution: Record<string, number>;
  topDomains: Array<{ domain: string; visits: number }>;
  hourlyDistribution: number[]; // 24 slots
}

export interface Memory {
  id: string;
  title: string;
  domain: string;
  description: string;
  createdAt: number;
  tags: string[];
  sourceVisitIds: number[];
  isPinned: boolean;
}

export interface SavedMemory {
  id: string;
  visitKey?: string;
  titleSnapshot: string;
  normalizedUrl: string;
  url: string;
  domain: string;
  faviconUrl?: string;
  categoryId: string;
  topicIds: string[];
  collectionIds: string[];
  firstVisitedAt: number;
  lastVisitedAt: number;
  visitCount: number;
  savedAt: number;
  updatedAt: number;
  isPinned: boolean;
  deletedAt?: number | null;
}

export interface MemoryNote {
  id: string;
  memoryId: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface MemoryTag {
  id: string;
  name: string;
  normalizedName: string;
  color?: string;
  createdAt: number;
}

export interface MemoryTagRelation {
  id: string; // `${memoryId}::${tagId}`
  memoryId: string;
  tagId: string;
  createdAt: number;
}

export interface MemoryCollection {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface MemoryTagWithCount extends MemoryTag {
  usageCount: number;
}

export type MemoryQuickFilter =
  | 'all'
  | 'pinned'
  | 'saved'
  | 'recently_visited'
  | 'frequently_revisited'
  | 'recently_discovered';

export type MemorySortKey = 'relevance' | 'newest' | 'oldest' | 'frequency';

export type MemoryMatchField =
  | 'title'
  | 'domain'
  | 'url'
  | 'topic'
  | 'category'
  | 'tag'
  | 'note';

export interface MemoryItem {
  id: string; // savedMemory.id if saved, otherwise `page::${normalizedUrl}`
  memoryId?: string;
  normalizedUrl: string;
  url: string;
  title: string;
  domain: string;
  faviconUrl?: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  topicIds: string[];
  topicNames: string[];
  firstVisitedAt: number;
  lastVisitedAt: number;
  visitCount: number;
  isSaved: boolean;
  isPinned: boolean;
  savedAt?: number;
  updatedAt?: number;
  note?: MemoryNote | null;
  tags: MemoryTag[];
  collectionIds: string[];
  relevanceScore?: number;
  matchedFields?: MemoryMatchField[];
}

export interface MemorySearchQuery {
  search?: string;
  quickFilter?: MemoryQuickFilter;
  categoryId?: string | null;
  topicId?: string | null;
  domain?: string | null;
  tagId?: string | null;
  collectionId?: string | null;
  dateRange?: DateFilterState;
  sortBy?: MemorySortKey;
  offset?: number;
  limit?: number;
}

export interface MemorySearchResult {
  items: MemoryItem[];
  totalMatching: number;
  hasMore: boolean;
  totalSavedCount: number;
  totalPinnedCount: number;
  totalHistoryPagesCount: number;
}

export interface SaveMemoryInput {
  normalizedUrl: string;
  url?: string;
  title: string;
  domain: string;
  faviconUrl?: string;
  categoryId?: string;
  topicIds?: string[];
  firstVisitedAt?: number;
  lastVisitedAt?: number;
  visitCount?: number;
  visitKey?: string;
  isPinned?: boolean;
  collectionIds?: string[];
  noteContent?: string;
  tags?: string[];
}

export interface RelatedMemoryItem {
  item: MemoryItem;
  similarityScore: number;
  reasons: string[];
}

export interface MemoryDetailData {
  item: MemoryItem;
  relatedMemories: RelatedMemoryItem[];
  collections: MemoryCollection[];
}

export interface RediscoveryItem {
  item: MemoryItem;
  reason: string;
  metricLabel: string;
}

export interface MemoryRediscoveryReport {
  frequentlyRevisited: RediscoveryItem[];
  recentlyRevisited: RediscoveryItem[];
  forgottenGems: RediscoveryItem[];
  continueExploring: RediscoveryItem[];
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  unlockedAt: number | null;
  progress: number;
  target: number;
}

export const ExtensionSettingsSchema = z.object({
  collectionEnabled: z.boolean(),
  trackingPaused: z.boolean(),
  consentGranted: z.boolean(),
  newTabEnabled: z.boolean(),
  excludedDomains: z.array(z.string()),
  retentionDays: z.number().int().min(7).max(730),
  dailyAggregateRetentionDays: z.number().int().min(30).max(1825),
  importRangeDays: z.number().int().min(7).max(365),
  sessionGapMinutes: z.number().int().min(5).max(180),
  idleThresholdSeconds: z.number().int().min(15).max(600),
  aiEnabled: z.boolean(),
  theme: z.enum(['dark', 'system']),
  reducedMotion: z.boolean(),
  journeyPaused: z.boolean().default(false),
  journeyNotificationsEnabled: z.boolean().default(true),
  includeImportedHistoryInJourney: z.boolean().default(false),
  includeImportedHistoryInStreaks: z.boolean().default(false),
});

export type ExtensionSettings = z.infer<typeof ExtensionSettingsSchema>;

export interface SyncState {
  id: string;
  lastSuccessfulSyncTimestamp: number;
  lastImportedDate: number;
  importRangeDays: number;
  syncStatus: SyncStatus;
  checkpointTimestamp: number;
  totalProcessed: number;
  totalImported: number;
  initialImportComplete: boolean;
  lastError: string | null;
}

export interface ImportProgress {
  processed: number;
  imported: number;
  percent: number;
  statusText: string;
  syncStatus: SyncStatus;
}

export interface ActiveTabContext {
  title: string;
  url: string;
  domain: string;
}

export interface PeriodComparison {
  current: number;
  previous: number;
  delta: number;
  percentChange: number | null;
  displayLabel: string;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  color: string;
  visits: number;
  percentage: number;
  previousVisits: number;
  trendPercent: number | null;
  trendLabel: string;
}

export interface TopWebsiteItem {
  domain: string;
  displayName: string;
  faviconUrl?: string;
  categoryId: string;
  visitCount: number;
  percentage: number;
  firstVisitedAt: number;
  lastVisitedAt: number;
  isNewInPeriod: boolean;
}

export interface TimelinePoint {
  key: string;
  label: string;
  visits: number;
}

export type InsightType =
  | 'discovery'
  | 'revisit'
  | 'category_trend'
  | 'exploration'
  | 'weekly_pattern'
  | 'emerging_interest'
  | 'consistency'
  | 'topic_combination';

export interface StructuredInsight {
  id: string;
  type: InsightType;
  title: string;
  description: string;
  supportingMetrics: Record<string, string | number>;
  timePeriod: string;
  generatedAt: number;
  priority: number;
  confidence?: 'high' | 'medium' | 'low';
  evidenceScore?: number;
}

export type TopicStatus = 'recurring' | 'emerging' | 'declining' | 'new' | 'steady';

export interface TopicSummaryItem {
  id: string;
  name: string;
  categoryId: string;
  parentTopicId?: string;
  parentTopicName?: string;
  visitCount: number;
  previousVisitCount: number;
  uniqueDomains: number;
  activeDays: number;
  trendPercent: number | null;
  trendLabel: string;
  status: TopicStatus;
  important: boolean;
  isCustom: boolean;
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface TopicPairRelationship {
  sourceId: string;
  sourceName: string;
  targetId: string;
  targetName: string;
  coOccurrenceCount: number;
  strength: number; // 0..1
}

export interface TopicTimelinePoint {
  key: string;
  label: string;
  topicVisits: number;
  uniqueTopics: number;
}

export interface ExplorationBreadthSummary {
  label: 'Focused' | 'Balanced' | 'Broad';
  entropyScore: number; // 0..100
  activeTopicsCount: number;
  topTopicConcentrationPct: number;
  explanation: string;
}

export interface RevisitPatternItem {
  kind: 'domain' | 'topic' | 'page';
  label: string;
  subtitle: string;
  count: number;
}

export interface DomainFeedbackItem {
  domain: string;
  displayName: string;
  categoryId: string;
  classificationConfidence: number;
  classificationMethod: ClassificationMethod;
  classificationReason: string;
  isManualOverride: boolean;
  excludedFromIntelligence: boolean;
  topics: Array<{ id: string; name: string; important: boolean; isCustom: boolean }>;
  visitCount: number;
}

export interface InterestAnalysisReport {
  topTopics: TopicSummaryItem[];
  recurringInterests: TopicSummaryItem[];
  emergingInterests: TopicSummaryItem[];
  decliningInterests: TopicSummaryItem[];
  discoveredTopics: TopicSummaryItem[];
  topicTimeline: TopicTimelinePoint[];
  relatedTopicPairs: TopicPairRelationship[];
  explorationBreadth: ExplorationBreadthSummary;
  revisitPatterns: RevisitPatternItem[];
  excludedDomains: string[];
  domainFeedbackItems: DomainFeedbackItem[];
  processedVisitsCount: number;
  totalTopicsCount: number;
  insufficientData: boolean;
}

export interface DomainDetailData {
  domain: Domain;
  periodVisits: number;
  totalStoredVisits: number;
  percentageOfPeriod: number;
  dailyTrend: Array<{ date: string; label: string; visits: number }>;
  recentPages: Visit[];
  relatedSessions: BrowsingSession[];
  categoryName: string;
  categoryColor: string;
  classification?: ClassificationResult;
  topics?: Array<{ id: string; name: string; important: boolean; isCustom: boolean; count: number }>;
}

export interface ActivityPageQuery {
  range: DateFilterState;
  search?: string;
  categoryId?: string;
  domain?: string;
  topicId?: string;
  offset: number;
  limit: number;
}

export interface ActivityPageResult {
  items: Visit[];
  totalMatching: number;
  hasMore: boolean;
}

export interface DashboardSnapshot {
  mode: RuntimeMode;
  dateFilter: DateFilterState;
  periodLabel: string;
  timelineGranularity: 'hourly' | 'daily';
  collectionStatus: CollectionStatus;
  hasHistoryPermission: boolean;
  totalStoredVisitsCount: number;
  totalVisits: number;
  visitsComparison: PeriodComparison;
  uniqueDomains: number;
  domainsComparison: PeriodComparison;
  newDomainsCount: number;
  newDomainsComparison: PeriodComparison;
  mostVisitedDomain: TopWebsiteItem | null;
  topCategory: CategoryBreakdownItem | null;
  sessionsCount: number;
  sessions: BrowsingSession[];
  topDomains: TopWebsiteItem[];
  categoryBreakdown: CategoryBreakdownItem[];
  timelineSeries: TimelinePoint[];
  dailyTrend: DailyStats[];
  recentVisits: Visit[];
  insights: StructuredInsight[];
  intelligence: InterestAnalysisReport;
  syncState: SyncState;
}

// ============================================================
// Phase 6: My Universe — Interactive Visual Knowledge Graph
// ============================================================

export type UniverseNodeType =
  | 'category'
  | 'topic'
  | 'subtopic'
  | 'domain'
  | 'page'
  | 'memory';

export type UniverseEdgeType =
  | 'category_contains_topic'
  | 'topic_relates_to_topic'
  | 'topic_belongs_to_page'
  | 'page_belongs_to_domain'
  | 'page_saved_as_memory'
  | 'domain_belongs_to_category';

export type UniverseActivityFilter =
  | 'all'
  | 'most_visited'
  | 'recently_visited'
  | 'frequently_revisited'
  | 'saved_and_pinned';

export type UniverseViewMode = 'graph' | 'list';

export interface UniverseNode {
  id: string;
  entityId: string;
  type: UniverseNodeType;
  label: string;
  subtitle?: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  parentTopicId?: string;
  domain?: string;
  url?: string;
  normalizedUrl?: string;
  visitCount: number;
  revisitCount: number;
  pageCount: number;
  topicCount: number;
  relevanceScore: number; // 0..100
  radius: number;
  degree: number;
  weightedDegree: number;
  clusterId: string;
  clusterLabel: string;
  firstSeenAt: number;
  lastSeenAt: number;
  isSaved: boolean;
  isPinned: boolean;
  isImportant?: boolean;
  isCustom?: boolean;
  memoryId?: string;
  tags?: string[];
  hasNote?: boolean;
}

export interface UniverseEdge {
  id: string;
  source: string;
  target: string;
  type: UniverseEdgeType;
  weight: number; // 0..1
  rawCount: number;
  evidence: string;
}

export interface UniverseClusterSummary {
  id: string;
  label: string;
  categoryId: string;
  color: string;
  nodeCount: number;
  totalVisits: number;
  topNodeIds: string[];
}

export interface UniverseGraphMetrics {
  totalNodes: number;
  totalEdges: number;
  totalTopics: number;
  totalSubtopics: number;
  connectedDomains: number;
  representedPages: number;
  savedMemoriesCount: number;
  mostConnectedTopic: { id: string; label: string; degree: number } | null;
  largestCluster: { id: string; label: string; nodeCount: number } | null;
  mostActiveCategory: { id: string; label: string; visits: number; color: string } | null;
  newlyDiscoveredConnections: number;
}

export interface UniverseThresholdConfig {
  minVisits: number;
  minTopicFrequency: number;
  minRelationshipStrength: number; // 0..1
  minRelevance: number; // 0..100
  maxNodes: number;
}

export interface UniverseGraphFilter {
  dateRange: DateFilterState;
  includedNodeTypes: UniverseNodeType[];
  categoryIds: string[]; // empty means all categories
  activityFilter: UniverseActivityFilter;
  thresholds: UniverseThresholdConfig;
}

export interface UniverseGraphData {
  nodes: UniverseNode[];
  edges: UniverseEdge[];
  clusters: UniverseClusterSummary[];
  metrics: UniverseGraphMetrics;
  truncated: boolean;
  totalCandidateNodes: number;
  generatedAt: number;
}

export interface UniverseTimelinePoint {
  date: string;
  label: string;
  visits: number;
}

export interface UniverseConnectedSummary {
  node: UniverseNode;
  edgeType: UniverseEdgeType;
  weight: number;
  evidence: string;
}

export interface UniverseNodeDetail {
  node: UniverseNode;
  connections: UniverseConnectedSummary[];
  activityTrend: UniverseTimelinePoint[];
  topTopics: Array<{ id: string; label: string; count: number; nodeId?: string }>;
  topDomains: Array<{ domain: string; visits: number; nodeId?: string }>;
  topPages: Array<{
    title: string;
    normalizedUrl: string;
    domain: string;
    visits: number;
    isSaved: boolean;
    nodeId?: string;
  }>;
  savedMemories: Array<{
    memoryId: string;
    title: string;
    normalizedUrl: string;
    domain: string;
    isPinned: boolean;
    noteSnippet?: string;
    tags: string[];
  }>;
  noteContent?: string;
  tags?: string[];
}

// ============================================================
// Phase 7: My Journey — Gamification & Digital Growth
// ============================================================

export type ExplorationIntensity = 0 | 1 | 2 | 3 | 4;

export interface ExplorationDay {
  dateKey: string; // Local YYYY-MM-DD
  qualifyingActivity: boolean;
  explorationScore: ExplorationIntensity; // 0..4 balanced exploration intensity
  uniqueTopicsCount: number;
  newTopicsCount: number;
  categoriesExploredCount: number;
  savedMemoriesCount: number;
  meaningfulPagesCount: number;
  importedOnly: boolean;
  topicIds: string[];
  categoryIds: string[];
  calculatedAt: number;
}

export interface StreakSummary {
  currentStreak: number;
  longestStreak: number;
  lastQualifyingDate: string | null;
  todayQualified: boolean;
  activeDaysLast7: number;
  totalQualifyingDays: number;
  isPaused: boolean;
  statusMessage: string;
}

export type AchievementCategory =
  | 'discovery'
  | 'learning'
  | 'diversity'
  | 'memory'
  | 'consistency';

export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'platinum';

export type AchievementStatus = 'locked' | 'in_progress' | 'unlocked';

export type AchievementRuleType =
  | 'topics_explored'
  | 'category_diversity'
  | 'saved_memories'
  | 'pinned_memories'
  | 'longest_streak'
  | 'current_streak'
  | 'deep_topic_visits'
  | 'focus_days'
  | 'cross_topic_links'
  | 'multi_domain_topics';

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  category: AchievementCategory;
  tier: AchievementTier;
  ruleType: AchievementRuleType;
  threshold: number;
  conditionText: string;
  icon: string;
  createdAt: number;
}

export interface UserAchievement {
  id: string; // matches achievementId
  achievementId: string;
  progress: number;
  target: number;
  status: AchievementStatus;
  unlockedAt: number | null;
  notificationSeen: boolean;
  updatedAt: number;
}

export interface AchievementViewItem {
  definition: AchievementDefinition;
  progress: number;
  target: number;
  percent: number;
  status: AchievementStatus;
  unlockedAt: number | null;
  notificationSeen: boolean;
}

export type JourneyEventType =
  | 'first_topic'
  | 'new_category'
  | 'first_memory'
  | 'achievement_unlocked'
  | 'milestone_reached'
  | 'topic_return';

export interface JourneyEvent {
  id: string;
  eventType: JourneyEventType;
  title: string;
  description: string;
  eventDate: string; // Local YYYY-MM-DD
  eventTimestamp: number;
  relatedEntityId?: string;
  relatedEntityLabel?: string;
  supportingEvidence?: string;
  createdAt: number;
}

export type JourneyMilestoneType =
  | 'first_topic'
  | 'first_category'
  | 'first_memory'
  | 'topics_10'
  | 'topics_50'
  | 'memories_100'
  | 'first_cross_category'
  | 'month_consistent';

export interface JourneyMilestone {
  id: string;
  milestoneType: JourneyMilestoneType;
  title: string;
  description: string;
  achievedAt: number;
  dateKey: string;
  relatedEntityId?: string;
  supportingMetrics: Record<string, string | number>;
}

export interface JourneyMetadataRecord {
  id: string; // 'primary'
  lastProcessedVisitTime: number;
  lastProcessedMemoryAt: number;
  processedVisitCount: number;
  journeyResetAt: number;
  includeImportedInJourney: boolean;
  includeImportedInStreaks: boolean;
  updatedAt: number;
}

export type JourneyProgressPeriod = '7d' | '30d' | '90d' | 'all';

export interface JourneyOverviewStats {
  currentStreak: number;
  longestStreak: number;
  topicsExploredCount: number;
  newTopicsDiscoveredCount: number;
  categoriesExploredCount: number;
  savedMemoriesCount: number;
  achievementsUnlockedCount: number;
  achievementsTotalCount: number;
  milestonesCount: number;
}

export interface JourneyTrendPoint {
  dateKey: string;
  label: string;
  newTopics: number;
  uniqueTopics: number;
  categoriesExplored: number;
  savedMemories: number;
}

export interface JourneySummaryPeriod {
  kind: 'week' | 'month';
  periodKey: string;
  label: string;
  startDateKey: string;
  endDateKey: string;
  qualifyingDays: number;
  newTopicsDiscovered: number;
  topicsExplored: number;
  categoriesExplored: number;
  savedMemories: number;
  topCategories: Array<{ categoryId: string; name: string; color: string; count: number }>;
  topTopics: Array<{ id: string; name: string; count: number }>;
  topicsComparison: PeriodComparison;
  qualifyingDaysComparison: PeriodComparison;
  insufficientData: boolean;
}

export interface JourneyInsight {
  id: string;
  title: string;
  description: string;
  category: 'streak' | 'diversity' | 'discovery' | 'memory' | 'continuity';
  supportingMetrics: Record<string, string | number>;
  insufficientData?: boolean;
}

export interface JourneyDashboardData {
  overview: JourneyOverviewStats;
  streak: StreakSummary;
  calendarDays: ExplorationDay[];
  earliestCapturedDateKey: string | null;
  progressPeriod: JourneyProgressPeriod;
  progressTrend: JourneyTrendPoint[];
  weeklySummaries: JourneySummaryPeriod[];
  monthlySummaries: JourneySummaryPeriod[];
  achievements: AchievementViewItem[];
  newlyUnlockedAchievements: AchievementViewItem[];
  milestones: JourneyMilestone[];
  timelineEvents: JourneyEvent[];
  insights: JourneyInsight[];
  hasAnyHistory: boolean;
  hasImportedOnlyExcluded: boolean;
  importedVisitsExcludedCount: number;
  isPaused: boolean;
  notificationsEnabled: boolean;
  includeImportedInJourney: boolean;
  includeImportedInStreaks: boolean;
  lastResetAt: number;
  calculatedAt: number;
}

// ============================================================
// Phase 8: Discover — Personalized Discoveries & Weekly Intelligence
// ============================================================

export type DiscoveryType =
  | 'TRENDING_TOPIC'
  | 'NEW_TOPIC'
  | 'RECURRING_INTEREST'
  | 'INTEREST_SHIFT'
  | 'CONNECTED_INTERESTS'
  | 'REDISCOVER_PAGE'
  | 'REDISCOVER_MEMORY'
  | 'CATEGORY_EXPLORATION'
  | 'TOPIC_DIVERSITY'
  | 'WEEKLY_HIGHLIGHT'
  | 'MONTHLY_HIGHLIGHT';

export type DiscoveryFeedSection =
  | 'today'
  | 'trending'
  | 'new'
  | 'rediscover'
  | 'connected'
  | 'weekly_highlights';

export type DiscoveryStatus = 'unread' | 'read' | 'dismissed';

export type DiscoveryConfidence = 'high' | 'medium' | 'low';

export type DiscoveryFeedbackType =
  | 'useful'
  | 'not_relevant'
  | 'dismiss'
  | 'restore'
  | 'save_memory';

export type DiscoveryFrequency = 'daily' | 'weekly' | 'manual';

export interface DiscoveryEvidenceMetric {
  label: string;
  value: string | number;
}

export interface DiscoveryEvidencePage {
  title: string;
  domain: string;
  normalizedUrl: string;
  visitCount: number;
  lastVisitedAt: number;
}

export interface DiscoveryEvidence {
  metrics: DiscoveryEvidenceMetric[];
  samplePages: DiscoveryEvidencePage[];
  timeframeLabel: string;
  comparisonText?: string;
  ruleSummary: string;
}

export interface DiscoveryActionTarget {
  kind: 'topic' | 'page' | 'memory' | 'category';
  label: string;
  topicId?: string;
  categoryId?: string;
  domain?: string;
  normalizedUrl?: string;
  url?: string;
  title?: string;
  memoryId?: string;
}

export interface Discovery {
  id: string;
  type: DiscoveryType;
  section: DiscoveryFeedSection;
  title: string;
  subtitle: string;
  explanation: string;
  whyShown: string;
  confidence: DiscoveryConfidence;
  confidenceScore: number; // 0..100
  relevanceScore: number; // 0..100
  status: DiscoveryStatus;
  userFeedback?: 'useful' | 'not_relevant' | null;
  generatedAt: number;
  updatedAt: number;
  expiresAt: number;
  periodStart: number;
  periodEnd: number;
  periodKey: string;
  relatedTopicIds: string[];
  relatedTopicNames: string[];
  relatedCategoryIds: string[];
  relatedCategoryNames: string[];
  relatedDomains: string[];
  relatedMemoryIds: string[];
  evidence: DiscoveryEvidence;
  actionTarget: DiscoveryActionTarget;
  secondaryActionTarget?: DiscoveryActionTarget;
}

export interface DiscoveryFeedback {
  id: string;
  discoveryId: string;
  discoveryType: DiscoveryType;
  feedbackType: DiscoveryFeedbackType;
  topicIds: string[];
  categoryIds: string[];
  createdAt: number;
}

export interface DiscoveryPreferences {
  id: string; // 'primary'
  enabled: boolean;
  weeklySummariesEnabled: boolean;
  monthlySummariesEnabled: boolean;
  notificationsEnabled: boolean;
  frequency: DiscoveryFrequency;
  enabledTypes: DiscoveryType[];
  hiddenCategories: string[];
  excludedDomains: string[];
  updatedAt: number;
}

export interface DiscoveryRunMetadata {
  id: string; // 'primary'
  lastRunAt: number;
  lastProcessedVisitTime: number;
  lastProcessedMemoryAt: number;
  processedVisitCount: number;
  preferencesHash: string;
  processingVersion: number;
  status: 'idle' | 'running' | 'completed' | 'error';
  lastError?: string | null;
}

export interface ReportCategoryShare {
  categoryId: string;
  name: string;
  color: string;
  visits: number;
  percentage: number;
  previousVisits: number;
  deltaPercent: number | null;
}

export interface ReportTopicItem {
  id: string;
  name: string;
  categoryId: string;
  visits: number;
  previousVisits: number;
  trendPercent: number | null;
  uniqueDomains: number;
}

export interface WeeklyIntelligenceReport {
  periodKey: string; // Start YYYY-MM-DD of week
  label: string;
  startDateKey: string;
  endDateKey: string;
  activeDaysCount: number;
  topicsExploredCount: number;
  newTopicsCount: number;
  categoriesExploredCount: number;
  savedMemoriesCount: number;
  topicsComparison: PeriodComparison;
  newTopicsComparison: PeriodComparison;
  categoriesComparison: PeriodComparison;
  memoriesComparison: PeriodComparison;
  topTopics: ReportTopicItem[];
  emergingTopics: ReportTopicItem[];
  newTopicNames: string[];
  categoryMix: ReportCategoryShare[];
  connectedTopicPairs: TopicPairRelationship[];
  rediscoveryHighlights: Array<{
    title: string;
    domain: string;
    normalizedUrl: string;
    reason: string;
    isSaved: boolean;
  }>;
  highlights: string[];
  milestonesUnlocked: string[];
  insufficientData: boolean;
}

export interface MonthlyIntelligenceReport {
  periodKey: string; // YYYY-MM
  label: string;
  startDateKey: string;
  endDateKey: string;
  activeDaysCount: number;
  topicsExploredCount: number;
  newTopicsCount: number;
  categoriesExploredCount: number;
  savedMemoriesCount: number;
  topicsComparison: PeriodComparison;
  newTopicsComparison: PeriodComparison;
  categoriesComparison: PeriodComparison;
  memoriesComparison: PeriodComparison;
  topTopics: ReportTopicItem[];
  emergingTopics: ReportTopicItem[];
  decliningTopics: ReportTopicItem[];
  categoryMix: ReportCategoryShare[];
  connectedTopicPairs: TopicPairRelationship[];
  highlights: string[];
  milestonesUnlocked: string[];
  insufficientData: boolean;
}

export interface DiscoverFeedSections {
  today: Discovery[];
  trending: Discovery[];
  newDiscoveries: Discovery[];
  rediscover: Discovery[];
  connected: Discovery[];
  weeklyHighlights: Discovery[];
}

export interface DiscoverDashboardData {
  preferences: DiscoveryPreferences;
  discoveries: Discovery[];
  dismissedDiscoveries: Discovery[];
  sections: DiscoverFeedSections;
  weeklyReports: WeeklyIntelligenceReport[];
  monthlyReports: MonthlyIntelligenceReport[];
  unreadCount: number;
  totalGeneratedCount: number;
  hasAnyHistory: boolean;
  insufficientData: boolean;
  lastGeneratedAt: number;
  isCooldownSkipped: boolean;
}

// ============================================================
// Phase 9: LifeTabs AI — Personal Browsing Assistant
// ============================================================

export type AssistantMode = 'local' | 'optional_ai';

export type AssistantProviderId = 'local' | 'gemini' | 'local_llm';

export const ASSISTANT_INTENTS = [
  'HISTORY_SEARCH',
  'TOPIC_SEARCH',
  'DOMAIN_SEARCH',
  'MEMORY_SEARCH',
  'CATEGORY_ANALYSIS',
  'INTEREST_ANALYSIS',
  'TIME_RANGE_SUMMARY',
  'PAGE_REDISCOVERY',
  'RELATED_CONTENT',
  'TREND_ANALYSIS',
  'GENERAL_BROWSING_QUESTION',
] as const;

export type AssistantIntent = (typeof ASSISTANT_INTENTS)[number];

export type AssistantResultType =
  | 'pages'
  | 'topics'
  | 'domains'
  | 'memories'
  | 'categories'
  | 'summary'
  | 'mixed';

export type AssistantSortOrder = 'relevance' | 'recency' | 'frequency' | 'oldest';

export type AssistantFollowUpAction =
  | 'revisit_sort'
  | 'filter_topic'
  | 'filter_category'
  | 'filter_domain'
  | 'filter_saved'
  | 'summarize'
  | 'refine';

export const AssistantDateRangeSchema = z.object({
  start: z.number().finite(),
  end: z.number().finite(),
  label: z.string().min(1).max(80),
  presetHint: z.enum(['today', 'yesterday', '7d', '30d', '90d', 'all', 'custom']).optional(),
  isExplicit: z.boolean(),
});

export type AssistantDateRange = z.infer<typeof AssistantDateRangeSchema>;

export const AssistantQueryPlanSchema = z.object({
  intent: z.enum(ASSISTANT_INTENTS),
  rawQuery: z.string().min(1).max(600),
  normalizedQuery: z.string().max(600),
  searchTerms: z.array(z.string().min(1).max(64)).max(16),
  topicIds: z.array(z.string().min(1).max(80)).max(12),
  topicNames: z.array(z.string().min(1).max(80)).max(12),
  categoryIds: z.array(z.string().min(1).max(64)).max(10),
  domains: z.array(z.string().min(1).max(120)).max(10),
  dateRange: AssistantDateRangeSchema.nullable(),
  resultType: z.enum(['pages', 'topics', 'domains', 'memories', 'categories', 'summary', 'mixed']),
  filters: z.object({
    savedOnly: z.boolean(),
    pinnedOnly: z.boolean(),
    revisitMinCount: z.number().int().min(1).max(100).optional(),
    rediscoverMinAgeDays: z.number().int().min(1).max(365).optional(),
  }),
  sortBy: z.enum(['relevance', 'recency', 'frequency', 'oldest']),
  limit: z.number().int().min(1).max(25),
  isFollowUp: z.boolean(),
  followUpAction: z
    .enum([
      'revisit_sort',
      'filter_topic',
      'filter_category',
      'filter_domain',
      'filter_saved',
      'summarize',
      'refine',
    ])
    .optional(),
});

export type AssistantQueryPlan = z.infer<typeof AssistantQueryPlanSchema>;

export interface AssistantSourceReference {
  id: string; // Deterministic source reference ID verified against retrieved records
  kind: 'page' | 'memory';
  title: string;
  domain: string;
  url: string;
  normalizedUrl: string;
  faviconUrl?: string;
  lastVisitedAt: number;
  firstVisitedAt?: number;
  visitCount: number;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  topicIds: string[];
  topicNames: string[];
  isSaved: boolean;
  isPinned: boolean;
  memoryId?: string;
  relevanceScore: number;
  matchedFields?: MemoryMatchField[];
  noteSnippet?: string;
}

export interface AssistantResponseSection {
  id: string;
  title: string;
  kind: 'stats' | 'topics' | 'domains' | 'categories' | 'trends' | 'notes';
  items: Array<{
    label: string;
    value: string | number;
    detail?: string;
    color?: string;
  }>;
}

export interface AssistantFollowUpContext {
  lastIntent: AssistantIntent;
  lastDateRange: AssistantDateRange | null;
  topicIds: string[];
  categoryIds: string[];
  domains: string[];
  referencedUrls: string[];
  savedOnly: boolean;
  summaryText: string;
}

export const SUPPORTED_GEMINI_MODELS = [
  {
    id: 'gemini-helium',
    label: 'Gemini Flash (Default)',
    description: 'Fast, balanced model for browsing synthesis and structured answers.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini Flash Lite',
    description: 'Ultra-low latency lightweight model for concise summaries.',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Higher-capacity model for multi-topic analysis and reasoning.',
  },
] as const;

export type GeminiModelId = (typeof SUPPORTED_GEMINI_MODELS)[number]['id'];

export const DEFAULT_GEMINI_MODEL_ID: GeminiModelId = 'gemini-helium';

export interface AITokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface AssistantMessageMetadata {
  intent?: AssistantIntent;
  providerUsed?: AssistantProviderId;
  modeUsed?: AssistantMode;
  modelUsed?: string;
  streamingUsed?: boolean;
  validationRetries?: number;
  tokenUsage?: AITokenUsage;
  structuredHighlights?: string[];
  followUpSuggestions?: string[];
  confidence?: 'high' | 'medium' | 'low';
  fallbackUsed?: boolean;
  fallbackReason?: string;
  sections?: AssistantResponseSection[];
  followUpContext?: AssistantFollowUpContext;
  querySummary?: string;
  insufficientData?: boolean;
  noResults?: boolean;
  error?: string;
  latencyMs?: number;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  lastMessageAt: number;
  messageCount: number;
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  referencedEntityIds: string[];
  sources?: AssistantSourceReference[];
  metadata?: AssistantMessageMetadata;
}

export interface AssistantPrivacyPreferences {
  includeNotes: boolean;
  includeUrls: boolean;
  includePinnedMemories?: boolean;
  excludeSensitiveAndExcludedDomains: boolean;
  maxContextRecords: number;
  consentAcknowledgedAt: number | null;
}

export interface AssistantSettings {
  id: string; // 'primary'
  mode: AssistantMode;
  provider: AssistantProviderId;
  cloudAiEnabled: boolean;
  modelId?: GeminiModelId;
  streamingEnabled?: boolean;
  privacyPreferences: AssistantPrivacyPreferences;
  dismissedSuggestionIds: string[];
  updatedAt: number;
}

export interface AssistantSuggestedQuestion {
  id: string;
  question: string;
  rationale: string;
  intent: AssistantIntent;
  categoryLabel?: string;
}

export interface AssistantWorkspaceData {
  conversations: Conversation[];
  activeConversationId: string | null;
  messages: ConversationMessage[];
  suggestions: AssistantSuggestedQuestion[];
  settings: AssistantSettings;
  hasAnyHistory: boolean;
}




