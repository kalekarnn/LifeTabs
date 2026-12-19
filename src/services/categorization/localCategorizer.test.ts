import { describe, expect, it } from 'vitest';
import { classifyVisit } from './localCategorizer';

describe('Local Rule Categorizer', () => {
  it('classifies known domains across LifeTabs taxonomy', () => {
    expect(classifyVisit('github.com', 'React repository')).toBe('programming');
    expect(classifyVisit('arxiv.org', 'Attention papers')).toBe('ai-ml');
    expect(classifyVisit('morningstar.com', 'ETF report')).toBe('finance');
    expect(classifyVisit('wikipedia.org', 'Memex')).toBe('education');
  });

  it('falls back to title keyword matching for unknown domains', () => {
    expect(classifyVisit('personalblog.io', 'Understanding Transformer Embeddings')).toBe('ai-ml');
    expect(classifyVisit('notes.dev', 'TypeScript API Reference Guide')).toBe('programming');
  });

  it('returns other when neither domain nor title matches', () => {
    expect(classifyVisit('random-site-example.org', 'Homepage')).toBe('other');
  });
});
