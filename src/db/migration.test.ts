import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  db,
  ensureSeededAssistantSettings,
  ensureSeededCategories,
  ensureSeededCollections,
  ensureSeededDiscoveryPreferences,
  INITIAL_CATEGORIES,
} from './schema';

describe('LifeTabsDatabase schema and seeding integrity', () => {
  beforeEach(async () => {
    await db.open();
    await db.categories.clear();
    await db.memoryCollections.clear();
    await db.discoveryPreferences.clear();
    await db.assistantSettings.clear();
  });

  it('opens schema version 9 with all required Phase 1-9 tables', () => {
    const tableNames = db.tables.map((t) => t.name);
    expect(db.verno).toBe(9);
    expect(tableNames).toEqual(
      expect.arrayContaining([
        'visits',
        'domains',
        'categories',
        'topics',
        'sessions',
        'dailyStats',
        'syncState',
        'categoryOverrides',
        'topicOverrides',
        'pageTopics',
        'intelligenceMetadata',
        'savedMemories',
        'memoryNotes',
        'memoryTags',
        'memoryTagRelations',
        'memoryCollections',
        'userAchievements',
        'journeyEvents',
        'explorationDays',
        'journeyMilestones',
        'discoveries',
        'discoveryFeedback',
        'discoveryPreferences',
        'conversations',
        'conversationMessages',
        'assistantSettings',
      ])
    );
  });

  it('idempotently seeds categories, default collection, discovery prefs, and privacy-first assistant settings', async () => {
    await ensureSeededCategories();
    await ensureSeededCategories();
    expect(await db.categories.count()).toBe(INITIAL_CATEGORIES.length);

    await ensureSeededCollections();
    const defaultCol = await db.memoryCollections.get('default');
    expect(defaultCol?.name).toBe('Personal Library');

    const discPrefs = await ensureSeededDiscoveryPreferences();
    expect(discPrefs.enabled).toBe(true);
    expect(discPrefs.frequency).toBe('daily');

    const assistantPrefs = await ensureSeededAssistantSettings();
    expect(assistantPrefs.mode).toBe('local');
    expect(assistantPrefs.cloudAiEnabled).toBe(false);
    expect(assistantPrefs.privacyPreferences.includeUrls).toBe(false);
    expect(assistantPrefs.privacyPreferences.excludeSensitiveAndExcludedDomains).toBe(true);
  });
});
