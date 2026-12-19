import { z } from 'zod';

export function isTrackableUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export function extractDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Strips unnecessary query parameters (tracking params like utm_*, fbclid, gclid)
 * and fragments while preserving meaningful resource paths.
 */
const TRACKING_PARAM_PREFIXES = ['utm_', 'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref'];

export function normalizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = '';
    for (const key of Array.from(parsed.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
        parsed.searchParams.delete(key);
      }
    }
    const clean = parsed.toString();
    return clean.endsWith('/') && parsed.pathname === '/' ? clean.slice(0, -1) : clean;
  } catch {
    return rawUrl;
  }
}

export function formatDomainDisplayName(domain: string): string {
  if (!domain) return 'Unknown';
  const parts = domain.split('.');
  const root = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  return root.charAt(0).toUpperCase() + root.slice(1);
}

export function toLocalDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const domainExclusionSchema = z
  .string()
  .trim()
  .min(3)
  .max(253)
  .transform((val) => val.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0])
  .refine((val) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(val), {
    message: 'Enter a valid domain such as example.com',
  });
