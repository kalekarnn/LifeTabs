import { describe, expect, it } from 'vitest';
import {
  buildVisitKey,
  isDomainExcluded,
  processAndFilterUrl,
  sanitizeTitle,
} from './urlProcessor';
import { isSafeHttpUrl } from '../../utils/url';

describe('URL Normalization and Privacy Filtering', () => {
  it('normalizes www, strips fragments and tracking params, and preserves resource IDs', () => {
    const res = processAndFilterUrl(
      'https://www.Example.com/article?id=123&utm_source=google&fbclid=xyz#comments'
    );
    expect(res.accepted).toBe(true);
    expect(res.domain).toBe('example.com');
    expect(res.normalizedUrl).toBe('https://example.com/article?id=123');
  });

  it('strips embedded credentials and sensitive query parameters', () => {
    const res = processAndFilterUrl(
      'https://user:secretpass@docs.example.com/guide?page=2&access_token=abc&api_key=123'
    );
    expect(res.accepted).toBe(true);
    expect(res.normalizedUrl).toBe('https://docs.example.com/guide?page=2');
  });

  it('rejects internal browser URLs, invalid URLs, and sensitive paths', () => {
    expect(processAndFilterUrl('chrome://extensions').accepted).toBe(false);
    expect(processAndFilterUrl('chrome-extension://abcdef/popup.html').accepted).toBe(false);
    expect(processAndFilterUrl('about:blank').accepted).toBe(false);
    expect(processAndFilterUrl('not-a-valid-url').accepted).toBe(false);
    expect(processAndFilterUrl('https://bank.com/login').accepted).toBe(false);
    expect(processAndFilterUrl('https://auth.service.com/oauth/authorize').accepted).toBe(false);
  });

  it('enforces exact and subdomain exclusion rules', () => {
    const exclusions = ['accounts.google.com', 'internal.corp'];
    expect(isDomainExcluded('accounts.google.com', exclusions)).toBe(true);
    expect(isDomainExcluded('sub.internal.corp', exclusions)).toBe(true);
    expect(isDomainExcluded('developer.chrome.com', exclusions)).toBe(false);
    expect(processAndFilterUrl('https://sub.internal.corp/docs', exclusions).accepted).toBe(false);
  });

  it('sanitizes control characters and whitespace from page titles', () => {
    expect(sanitizeTitle('  React\n\t Docs \u0000 ', 'react.dev')).toBe('React Docs');
    expect(sanitizeTitle('   ', 'react.dev')).toBe('react.dev');
  });

  it('builds deterministic deduplication keys', () => {
    expect(buildVisitKey('https://react.dev', 1700000001234, '991')).toBe('chrome:991');
    expect(buildVisitKey('https://react.dev', 1700000001234)).toBe('https://react.dev::1700000001');
  });

  it('strips expanded sensitive auth, otp, and reset query parameters', () => {
    const res = processAndFilterUrl(
      'https://app.example.com/verify?doc=42&bearer=secret&otp=991200&reset_token=abc&magic_link=xyz&client_secret=123'
    );
    expect(res.accepted).toBe(true);
    expect(res.normalizedUrl).toBe('https://app.example.com/verify?doc=42');
  });

  it('blocks javascript, data, file, and empty URLs via isSafeHttpUrl', () => {
    expect(isSafeHttpUrl('https://github.com/modelcontextprotocol')).toBe(true);
    expect(isSafeHttpUrl('http://localhost:3000/test')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(document.domain)')).toBe(false);
    expect(isSafeHttpUrl('JAVASCRIPT:void(0)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeHttpUrl('/relative/path')).toBe(false);
    expect(isSafeHttpUrl(null)).toBe(false);
  });
});
