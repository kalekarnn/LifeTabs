import { describe, expect, it } from 'vitest';
import {
  domainExclusionSchema,
  extractDomain,
  formatDomainDisplayName,
  isTrackableUrl,
  normalizeUrl,
  toLocalDateKey,
} from './url';

describe('URL & Domain utilities', () => {
  it('validates trackable http/https URLs and rejects internal chrome URLs', () => {
    expect(isTrackableUrl('https://github.com/facebook/react')).toBe(true);
    expect(isTrackableUrl('http://localhost:3000')).toBe(true);
    expect(isTrackableUrl('chrome://extensions')).toBe(false);
    expect(isTrackableUrl('about:blank')).toBe(false);
  });

  it('extracts normalized lowercase hostname without www', () => {
    expect(extractDomain('https://www.GitHub.com/pmndrs/zustand')).toBe('github.com');
    expect(extractDomain('https://developer.chrome.com/docs')).toBe('developer.chrome.com');
    expect(extractDomain('not-a-url')).toBe('');
  });

  it('strips fragments and tracking query parameters while keeping resource queries', () => {
    const cleaned = normalizeUrl(
      'https://example.com/article?id=42&utm_source=newsletter&fbclid=abc#section'
    );
    expect(cleaned).toBe('https://example.com/article?id=42');
  });

  it('formats readable domain display names', () => {
    expect(formatDomainDisplayName('github.com')).toBe('Github');
    expect(formatDomainDisplayName('developer.chrome.com')).toBe('Chrome');
  });

  it('validates exclusion domain strings via Zod', () => {
    const valid = domainExclusionSchema.safeParse('https://www.BankOfAmerica.com/login');
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data).toBe('bankofamerica.com');
    }
    expect(domainExclusionSchema.safeParse('bad').success).toBe(false);
  });

  it('produces local YYYY-MM-DD keys consistently', () => {
    const ts = new Date(2026, 4, 9, 14, 30).getTime();
    expect(toLocalDateKey(ts)).toBe('2026-05-09');
  });
});
