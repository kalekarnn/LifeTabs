import { describe, expect, it } from 'vitest';
import { extractTopicsFromVisit } from './topic-extraction.service';
import { normalizeTopicTerm, toTopicSlug } from './topic-normalization.service';

describe('Phase 4 topic extraction & normalization', () => {
  it('extracts normalized canonical topics and hierarchies from realistic browsing titles', () => {
    const langchain = extractTopicsFromVisit({
      domain: 'python.langchain.com',
      title: 'Building AI agents with LangChain',
    });
    expect(langchain.map((t) => t.name)).toContain('LangChain');
    expect(langchain.map((t) => t.name)).toContain('AI Agents');
    expect(langchain.find((t) => t.id === 'langchain')?.parentTopicId).toBe('ai-agents');
    expect(langchain[0].role).toBe('primary');

    const spring = extractTopicsFromVisit({
      domain: 'spring.io',
      title: 'Java Spring Boot Microservices',
    });
    expect(spring.map((t) => t.name)).toEqual(
      expect.arrayContaining(['Spring Boot', 'Microservices', 'Java'])
    );
    expect(spring.find((t) => t.id === 'spring-boot')?.parentTopicId).toBe('java');

    const finance = extractTopicsFromVisit({
      domain: 'moneycontrol.com',
      title: 'Understanding mutual funds',
    });
    expect(finance.map((t) => t.name)).toEqual(
      expect.arrayContaining(['Mutual Funds', 'Investing'])
    );

    const travel = extractTopicsFromVisit({
      domain: 'myswitzerland.com',
      title: 'Switzerland travel itinerary',
    });
    expect(travel.map((t) => t.name)).toEqual(
      expect.arrayContaining(['Travel Planning', 'Switzerland'])
    );

    const reactPerf = extractTopicsFromVisit({
      domain: 'react.dev',
      title: 'React performance optimization',
    });
    expect(reactPerf.map((t) => t.name)).toEqual(
      expect.arrayContaining(['Frontend Development', 'React'])
    );
  });

  it('deduplicates aliases/synonyms and rejects generic stopwords', () => {
    expect(normalizeTopicTerm('reactjs')?.id).toBe('react');
    expect(normalizeTopicTerm('React.js')?.name).toBe('React');
    expect(normalizeTopicTerm('TS')?.id).toBe('typescript');
    expect(normalizeTopicTerm('k8s')?.id).toBe('cloud-architecture');
    expect(toTopicSlug('AI Agents & MCP')).toBe('ai-agents-mcp');

    for (const noise of ['Home', 'Login', 'Dashboard', 'Search', 'Welcome', '404', 'Settings']) {
      expect(normalizeTopicTerm(noise)).toBeNull();
    }

    const noNoise = extractTopicsFromVisit({
      domain: 'example.com',
      title: 'Home | Login Dashboard Search',
    });
    expect(noNoise).toEqual([]);

    const deduped = extractTopicsFromVisit({
      domain: 'react.dev',
      title: 'React ReactJS and TypeScript TS Guide',
    });
    const ids = deduped.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(['react', 'typescript']));
  });

  it('applies user topic overrides (add, remove, rename)', () => {
    const withOverrides = extractTopicsFromVisit({
      domain: 'github.com',
      title: 'Building AI agents with LangChain',
      categoryId: 'programming',
      overrides: [
        {
          key: 'github.com::remove::ai-agents',
          domain: 'github.com',
          topicId: 'ai-agents',
          action: 'remove',
          updatedAt: Date.now(),
        },
        {
          key: 'github.com::rename::langchain',
          domain: 'github.com',
          topicId: 'langchain',
          topicName: 'Agent Orchestration',
          categoryId: 'ai-ml',
          action: 'rename',
          updatedAt: Date.now(),
        },
        {
          key: 'github.com::add::local-first-sync',
          domain: 'github.com',
          topicId: 'local-first-sync',
          topicName: 'Local-First Sync',
          categoryId: 'programming',
          action: 'add',
          updatedAt: Date.now(),
        },
      ],
    });

    const ids = withOverrides.map((t) => t.id);
    expect(ids).not.toContain('ai-agents');
    expect(ids).toContain('agent-orchestration');
    expect(ids).toContain('local-first-sync');
  });
});
