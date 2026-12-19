import { describe, expect, it } from 'vitest';
import type { Visit } from '../../types/lifetabs';
import { groupVisitsIntoSessions } from './sessionService';

function makeVisit(offsetMinutes: number, domain: string, categoryId: string): Visit {
  const visitTime = 1700000000000 + offsetMinutes * 60_000;
  return {
    visitKey: `https://${domain}::${visitTime}`,
    url: `https://${domain}`,
    normalizedUrl: `https://${domain}`,
    domain,
    title: domain,
    visitTime,
    transitionType: 'link',
    categoryId,
    topicIds: [],
    isExcluded: false,
  };
}

describe('Browsing Session Grouping Service', () => {
  it('groups visits separated by <= 30 minutes and splits across larger gaps', () => {
    const visits = [
      makeVisit(0, 'github.com', 'programming'),
      makeVisit(12, 'react.dev', 'programming'),
      makeVisit(25, 'arxiv.org', 'ai-ml'),
      // 45 minute gap -> new session
      makeVisit(70, 'nytimes.com', 'news'),
      makeVisit(80, 'reuters.com', 'news'),
    ];

    const { sessions, visits: annotated } = groupVisitsIntoSessions(visits, 30);
    expect(sessions.length).toBe(2);
    expect(sessions[0]?.visitCount).toBe(3);
    expect(sessions[0]?.primaryCategory).toBe('programming');
    expect(sessions[0]?.domains).toEqual(['github.com', 'react.dev', 'arxiv.org']);
    expect(sessions[1]?.visitCount).toBe(2);
    expect(sessions[1]?.primaryCategory).toBe('news');
    expect(annotated.every((v) => Boolean(v.sessionId))).toBe(true);
  });
});
