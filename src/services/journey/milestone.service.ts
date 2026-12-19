import { toLocalDateKey } from '../../utils/url';
import type {
  ExplorationDay,
  JourneyMilestone,
  SavedMemory,
  Topic,
  Visit,
} from './journey.types';
import { filterEligibleJourneyVisits, parseLocalDateKey } from './streak.service';

export function buildJourneyMilestones(options: {
  visits: Visit[];
  savedMemories: SavedMemory[];
  explorationDays: ExplorationDay[];
  topicsCatalog: Topic[];
  categoryNames: Map<string, string>;
  excludedDomains: string[];
  includeImportedInJourney: boolean;
  importedCutoffTimestamp?: number;
  journeyResetAt?: number;
}): JourneyMilestone[] {
  const excludedSet = new Set(options.excludedDomains.map((d) => d.trim().toLowerCase()));
  const topicNameMap = new Map(options.topicsCatalog.map((t) => [t.id, t.name]));
  const topicCategoryMap = new Map(options.topicsCatalog.map((t) => [t.id, t.categoryId]));

  const { eligible } = filterEligibleJourneyVisits(options.visits, {
    excludedDomains: options.excludedDomains,
    includeImported: options.includeImportedInJourney,
    importedCutoffTimestamp: options.importedCutoffTimestamp,
    journeyResetAt: options.journeyResetAt,
  });

  const sortedVisits = [...eligible].sort((a, b) => a.visitTime - b.visitTime);
  const activeMemories = options.savedMemories
    .filter((m) => {
      if (m.deletedAt) return false;
      if (excludedSet.has(m.domain.toLowerCase())) return false;
      if (
        options.journeyResetAt &&
        options.journeyResetAt > 0 &&
        m.savedAt < options.journeyResetAt
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.savedAt - b.savedAt);

  const milestones: JourneyMilestone[] = [];
  const seenTopics = new Set<string>();
  let firstTopicAdded = false;
  let firstCategoryAdded = false;
  let topics10Added = false;
  let topics50Added = false;
  let crossCategoryAdded = false;

  // Interleave chronological visits and saved memories to identify exact milestone dates
  type TimelineItem =
    | { kind: 'visit'; time: number; visit: Visit }
    | { kind: 'memory'; time: number; memory: SavedMemory };

  const items: TimelineItem[] = [
    ...sortedVisits.map((visit) => ({ kind: 'visit' as const, time: visit.visitTime, visit })),
    ...activeMemories.map((memory) => ({ kind: 'memory' as const, time: memory.savedAt, memory })),
  ].sort((a, b) => a.time - b.time);

  const recordTopic = (tid: string, time: number, fallbackCatId: string) => {
    if (!seenTopics.has(tid)) {
      seenTopics.add(tid);
      const label = topicNameMap.get(tid) ?? tid;
      const dateKey = toLocalDateKey(time);

      if (!firstTopicAdded) {
        firstTopicAdded = true;
        milestones.push({
          id: 'milestone_first_topic',
          milestoneType: 'first_topic',
          title: 'First Topic Explored',
          description: `Explored your first recognized subject: ${label}.`,
          achievedAt: time,
          dateKey,
          relatedEntityId: tid,
          supportingMetrics: { Topic: label },
        });
      }

      if (!topics10Added && seenTopics.size >= 10) {
        topics10Added = true;
        milestones.push({
          id: 'milestone_topics_10',
          milestoneType: 'topics_10',
          title: '10 Topics Discovered',
          description: 'Discovered ten distinct subjects across your browsing exploration.',
          achievedAt: time,
          dateKey,
          relatedEntityId: tid,
          supportingMetrics: { Topics: 10, Latest: label },
        });
      }

      if (!topics50Added && seenTopics.size >= 50) {
        topics50Added = true;
        milestones.push({
          id: 'milestone_topics_50',
          milestoneType: 'topics_50',
          title: '50 Topics Discovered',
          description: 'Built an expansive personal map spanning fifty distinct topics.',
          achievedAt: time,
          dateKey,
          relatedEntityId: tid,
          supportingMetrics: { Topics: 50, Latest: label },
        });
      }

      if (!firstCategoryAdded && fallbackCatId && fallbackCatId !== 'other') {
        firstCategoryAdded = true;
        const catName = options.categoryNames.get(fallbackCatId) ?? fallbackCatId;
        milestones.push({
          id: 'milestone_first_category',
          milestoneType: 'first_category',
          title: 'First Knowledge Category',
          description: `Entered your first knowledge domain in ${catName}.`,
          achievedAt: time,
          dateKey,
          relatedEntityId: fallbackCatId,
          supportingMetrics: { Category: catName },
        });
      }
    }
  };

  for (const item of items) {
    const tids = item.kind === 'visit' ? item.visit.topicIds ?? [] : item.memory.topicIds ?? [];
    const catId = item.kind === 'visit' ? item.visit.categoryId : item.memory.categoryId;

    if (!firstCategoryAdded && catId && catId !== 'other') {
      firstCategoryAdded = true;
      const catName = options.categoryNames.get(catId) ?? catId;
      milestones.push({
        id: 'milestone_first_category',
        milestoneType: 'first_category',
        title: 'First Knowledge Category',
        description: `Entered your first knowledge domain in ${catName}.`,
        achievedAt: item.time,
        dateKey: toLocalDateKey(item.time),
        relatedEntityId: catId,
        supportingMetrics: { Category: catName },
      });
    }

    for (const tid of tids) {
      recordTopic(tid, item.time, catId);
    }

    if (!crossCategoryAdded && tids.length >= 2) {
      const catSet = new Set<string>();
      if (catId && catId !== 'other') catSet.add(catId);
      for (const tid of tids) {
        const tc = topicCategoryMap.get(tid);
        if (tc && tc !== 'other') catSet.add(tc);
      }
      if (catSet.size >= 2) {
        crossCategoryAdded = true;
        const labels = Array.from(catSet)
          .slice(0, 2)
          .map((cid) => options.categoryNames.get(cid) ?? cid);
        milestones.push({
          id: 'milestone_first_cross_category',
          milestoneType: 'first_cross_category',
          title: 'First Cross-Category Connection',
          description: `Bridged ${labels.join(' and ')} within a single reading discovery.`,
          achievedAt: item.time,
          dateKey: toLocalDateKey(item.time),
          supportingMetrics: { Categories: labels.join(' × ') },
        });
      }
    }
  }

  // Fallback cross-category milestone when a single exploration day spans 2+ categories
  if (!crossCategoryAdded) {
    const crossDay = options.explorationDays.find(
      (d) => d.qualifyingActivity && d.categoryIds.length >= 2
    );
    if (crossDay) {
      const labels = crossDay.categoryIds
        .slice(0, 2)
        .map((cid) => options.categoryNames.get(cid) ?? cid);
      milestones.push({
        id: 'milestone_first_cross_category',
        milestoneType: 'first_cross_category',
        title: 'First Cross-Category Connection',
        description: `Connected ${labels.join(' and ')} on the same exploration day.`,
        achievedAt: parseLocalDateKey(crossDay.dateKey).getTime(),
        dateKey: crossDay.dateKey,
        supportingMetrics: { Categories: labels.join(' × ') },
      });
    }
  }

  if (activeMemories.length >= 1) {
    const firstMem = activeMemories[0];
    milestones.push({
      id: 'milestone_first_memory',
      milestoneType: 'first_memory',
      title: 'First Saved Memory',
      description: `Preserved "${firstMem.titleSnapshot}" in your personal library.`,
      achievedAt: firstMem.savedAt,
      dateKey: toLocalDateKey(firstMem.savedAt),
      relatedEntityId: firstMem.id,
      supportingMetrics: { Domain: firstMem.domain },
    });
  }

  if (activeMemories.length >= 100) {
    const mem100 = activeMemories[99];
    milestones.push({
      id: 'milestone_memories_100',
      milestoneType: 'memories_100',
      title: '100 Saved Memories',
      description: 'Built a permanent personal knowledge vault of 100 saved references.',
      achievedAt: mem100.savedAt,
      dateKey: toLocalDateKey(mem100.savedAt),
      relatedEntityId: mem100.id,
      supportingMetrics: { 'Saved Memories': 100 },
    });
  }

  const qualifyingDays = options.explorationDays
    .filter((d) => d.qualifyingActivity)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  if (qualifyingDays.length >= 30) {
    const day30 = qualifyingDays[29];
    milestones.push({
      id: 'milestone_month_consistent',
      milestoneType: 'month_consistent',
      title: 'First Month of Consistent Exploration',
      description: 'Completed 30 qualifying days of curious, balanced exploration.',
      achievedAt: parseLocalDateKey(day30.dateKey).getTime(),
      dateKey: day30.dateKey,
      supportingMetrics: { 'Qualifying Days': 30 },
    });
  }

  return milestones.sort((a, b) => b.achievedAt - a.achievedAt);
}
