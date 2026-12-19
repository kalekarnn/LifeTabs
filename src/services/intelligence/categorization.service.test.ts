import { describe, expect, it } from 'vitest';
import { classifyPage } from './categorization.service';

describe('Phase 4 categorization.service', () => {
  it('classifies strong domains across the expanded 15-category taxonomy', () => {
    expect(classifyPage({ domain: 'github.com', title: 'vite/vite' }).categoryId).toBe('programming');
    expect(classifyPage({ domain: 'openai.com', title: 'Platform Overview' }).categoryId).toBe('ai-ml');
    expect(classifyPage({ domain: 'moneycontrol.com', title: 'NIFTY 50 Snapshot' }).categoryId).toBe('finance');
    expect(classifyPage({ domain: 'booking.com', title: 'Zurich Hotels' }).categoryId).toBe('travel');
    expect(classifyPage({ domain: 'amazon.in', title: 'Mechanical Keyboard' }).categoryId).toBe('shopping');
    expect(classifyPage({ domain: 'strava.com', title: 'Morning 10K Run' }).categoryId).toBe('health-fitness');
    expect(classifyPage({ domain: 'notion.so', title: 'Q3 Roadmap Workspace' }).categoryId).toBe('productivity');
    expect(classifyPage({ domain: 'seriouseats.com', title: 'Sourdough Starter Guide' }).categoryId).toBe('lifestyle');
  });

  it('refines multi-purpose domains with strong title keywords and records secondary category + reason', () => {
    const aiPaper = classifyPage({
      domain: 'arxiv.org',
      title: 'Attention Is All You Need — Transformer Neural Networks',
    });
    expect(aiPaper.categoryId).toBe('ai-ml');
    expect(aiPaper.secondaryCategoryId).toBe('education');
    expect(aiPaper.method).toBe('domain_and_title');
    expect(aiPaper.confidence).toBeGreaterThan(0.8);
    expect(aiPaper.reason.toLowerCase()).toContain('arxiv.org');

    const financePaper = classifyPage({
      domain: 'arxiv.org',
      title: 'Stock Market Portfolio Allocation and ETF Equity Study',
    });
    expect(financePaper.categoryId).toBe('finance');
    expect(financePaper.secondaryCategoryId).toBe('ai-ml');

    const youtubeCode = classifyPage({
      domain: 'youtube.com',
      title: 'React and TypeScript Performance Optimization Deep Dive',
    });
    expect(youtubeCode.categoryId).toBe('programming');
    expect(youtubeCode.secondaryCategoryId).toBe('entertainment');

    const githubMcp = classifyPage({
      domain: 'github.com',
      title: 'Building an MCP Server using TypeScript and AI Agents',
    });
    expect(githubMcp.categoryId).toBe('programming');
    expect(githubMcp.secondaryCategoryId).toBe('ai-ml');
    expect(githubMcp.matchedSignals).toContain('github.com');
  });

  it('classifies unknown domains from title keywords and falls back conservatively on generic titles', () => {
    const springGuide = classifyPage({
      domain: 'engineering-notes.example',
      title: 'Java Spring Boot Microservices Guide',
    });
    expect(springGuide.categoryId).toBe('programming');
    expect(springGuide.method).toBe('title_keyword');

    const travelBlog = classifyPage({
      domain: 'nomad-diary.example',
      title: 'Switzerland Travel Itinerary by Rail Pass',
    });
    expect(travelBlog.categoryId).toBe('travel');

    const generic = classifyPage({
      domain: 'portal-unknown.example',
      title: 'Home — Welcome Dashboard',
    });
    expect(generic.categoryId).toBe('other');
    expect(generic.method).toBe('fallback');
    expect(generic.confidence).toBeLessThanOrEqual(0.35);
  });

  it('calibrates confidence monotonically and prioritizes manual overrides and exclusions', () => {
    const override = classifyPage({
      domain: 'youtube.com',
      title: 'Anything',
      manualOverride: { categoryId: 'education', excludedFromIntelligence: false, isConfirmed: false },
    });
    const confirmed = classifyPage({
      domain: 'custom-academy.example',
      title: 'Course Lecture',
      confirmedDomainCategoryId: 'education',
    });
    const domainAndTitle = classifyPage({
      domain: 'github.com',
      title: 'TypeScript React SDK',
    });
    const domainOnly = classifyPage({
      domain: 'github.com',
      title: 'Profile',
    });
    const titleOnly = classifyPage({
      domain: 'unknown.example',
      title: 'TypeScript',
    });
    const fallback = classifyPage({
      domain: 'unknown.example',
      title: 'Untitled',
    });

    expect(override.confidence).toBe(1.0);
    expect(override.isManualOverride).toBe(true);
    expect(confirmed.confidence).toBeGreaterThan(domainOnly.confidence);
    expect(domainAndTitle.confidence).toBeGreaterThan(domainOnly.confidence);
    expect(domainOnly.confidence).toBeGreaterThan(titleOnly.confidence);
    expect(titleOnly.confidence).toBeGreaterThan(fallback.confidence);

    const excluded = classifyPage({
      domain: 'banking-portal.example',
      title: 'Portfolio',
      manualOverride: { categoryId: 'finance', excludedFromIntelligence: true, isConfirmed: false },
    });
    expect(excluded.excludedFromIntelligence).toBe(true);
    expect(excluded.isManualOverride).toBe(true);
  });
});
