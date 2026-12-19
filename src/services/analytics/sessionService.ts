import type { BrowsingSession, Visit } from '../../types/lifetabs';

export interface SessionGroupingResult {
  sessions: BrowsingSession[];
  visits: Visit[];
}

function dominantCategory(categoryCounts: Map<string, number>): string {
  let bestId = 'other';
  let bestCount = -1;
  for (const [catId, count] of categoryCounts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      bestId = catId;
    }
  }
  return bestId;
}

/**
 * Deterministically groups visits into browsing sessions using a configurable inactivity gap.
 * Note: Session spans reflect timestamps between first and last navigation, not active reading time.
 */
export function groupVisitsIntoSessions(
  rawVisits: Visit[],
  inactivityGapMinutes = 30
): SessionGroupingResult {
  if (rawVisits.length === 0) {
    return { sessions: [], visits: [] };
  }

  const gapMs = Math.max(1, inactivityGapMinutes) * 60 * 1000;
  const sorted = [...rawVisits].sort((a, b) => a.visitTime - b.visitTime);

  const sessions: BrowsingSession[] = [];
  const annotatedVisits: Visit[] = [];

  let currentGroup: Visit[] = [];

  const flushGroup = () => {
    if (currentGroup.length === 0) return;
    const startTime = currentGroup[0].visitTime;
    const endTime = currentGroup[currentGroup.length - 1].visitTime;
    const domainsSet = new Set<string>();
    const catCounts = new Map<string, number>();

    for (const v of currentGroup) {
      domainsSet.add(v.domain);
      catCounts.set(v.categoryId, (catCounts.get(v.categoryId) ?? 0) + 1);
    }

    const sessionId = `sess_${startTime}_${currentGroup.length}`;
    sessions.push({
      id: sessionId,
      startTime,
      endTime,
      visitCount: currentGroup.length,
      domains: Array.from(domainsSet),
      primaryCategory: dominantCategory(catCounts),
    });

    for (const v of currentGroup) {
      annotatedVisits.push({
        ...v,
        sessionId,
      });
    }
    currentGroup = [];
  };

  for (const visit of sorted) {
    if (currentGroup.length === 0) {
      currentGroup.push(visit);
      continue;
    }
    const prev = currentGroup[currentGroup.length - 1];
    if (visit.visitTime - prev.visitTime <= gapMs) {
      currentGroup.push(visit);
    } else {
      flushGroup();
      currentGroup.push(visit);
    }
  }
  flushGroup();

  return { sessions, visits: annotatedVisits };
}
