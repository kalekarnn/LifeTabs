const BLOCKED_PROTOCOLS = new Set([
  'chrome:',
  'chrome-extension:',
  'edge:',
  'about:',
  'file:',
  'data:',
  'javascript:',
  'moz-extension:',
  'view-source:',
  'blob:',
]);

const TRACKING_PARAM_PATTERNS = [
  /^utm_/i,
  /^fbclid$/i,
  /^gclid$/i,
  /^yclid$/i,
  /^msclkid$/i,
  /^mc_cid$/i,
  /^mc_eid$/i,
  /^igshid$/i,
  /^_hsenc$/i,
  /^_hsmi$/i,
  /^ref_src$/i,
  /^vero_id$/i,
  /^si$/i,
];

const SENSITIVE_PARAM_PATTERNS = [
  /^token$/i,
  /^access_?token$/i,
  /^refresh_?token$/i,
  /^id_?token$/i,
  /^auth(_?token)?$/i,
  /^bearer$/i,
  /^oauth_?token$/i,
  /^password$/i,
  /^passwd$/i,
  /^secret$/i,
  /^client_?secret$/i,
  /^private_?key$/i,
  /^api_?key$/i,
  /^session(_?id)?$/i,
  /^sid$/i,
  /^jwt$/i,
  /^signature$/i,
  /^sig$/i,
  /^code$/i,
  /^state$/i,
  /^otp$/i,
  /^pin$/i,
  /^ssn$/i,
  /^csrf(_?token)?$/i,
  /^xsrf(_?token)?$/i,
  /^nonce$/i,
  /^recovery_?token$/i,
  /^reset_?token$/i,
  /^magic_?link$/i,
  /^credential/i,
];

const SENSITIVE_PATH_PATTERN =
  /\/(login|signin|sign-in|signup|sign-up|reset-password|forgot-password|oauth|authorize|checkout|billing|2fa|mfa|verify-email)\b/i;

export interface ProcessedUrlResult {
  accepted: boolean;
  reason?:
    | 'invalid_url'
    | 'internal_protocol'
    | 'excluded_domain'
    | 'sensitive_path';
  normalizedUrl: string;
  domain: string;
}

export function isDomainExcluded(domain: string, excludedDomains: string[]): boolean {
  const normalizedDomain = domain.toLowerCase().trim();
  if (!normalizedDomain) return true;
  return excludedDomains.some((rawExcl) => {
    const excl = rawExcl.toLowerCase().trim().replace(/^www\./, '');
    if (!excl) return false;
    return normalizedDomain === excl || normalizedDomain.endsWith(`.${excl}`);
  });
}

export function sanitizeTitle(rawTitle: string | undefined, fallbackDomain: string): string {
  const cleaned = (rawTitle ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallbackDomain;
  return cleaned.length > 240 ? `${cleaned.slice(0, 237)}...` : cleaned;
}

export function processAndFilterUrl(
  rawUrl: string,
  excludedDomains: string[] = []
): ProcessedUrlResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { accepted: false, reason: 'invalid_url', normalizedUrl: '', domain: '' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { accepted: false, reason: 'invalid_url', normalizedUrl: '', domain: '' };
  }

  if (BLOCKED_PROTOCOLS.has(parsed.protocol) || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
    return { accepted: false, reason: 'internal_protocol', normalizedUrl: '', domain: '' };
  }

  // Strip embedded credentials
  parsed.username = '';
  parsed.password = '';
  // Remove fragments
  parsed.hash = '';

  const domain = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  if (!domain) {
    return { accepted: false, reason: 'invalid_url', normalizedUrl: '', domain: '' };
  }

  if (isDomainExcluded(domain, excludedDomains)) {
    return { accepted: false, reason: 'excluded_domain', normalizedUrl: '', domain };
  }

  if (SENSITIVE_PATH_PATTERN.test(parsed.pathname)) {
    return { accepted: false, reason: 'sensitive_path', normalizedUrl: '', domain };
  }

  // Normalize hostname without unnecessary www.
  parsed.hostname = domain;

  // Remove tracking and sensitive query parameters while preserving meaningful identifiers
  for (const key of Array.from(parsed.searchParams.keys())) {
    const isTracking = TRACKING_PARAM_PATTERNS.some((p) => p.test(key));
    const isSensitive = SENSITIVE_PARAM_PATTERNS.some((p) => p.test(key));
    if (isTracking || isSensitive) {
      parsed.searchParams.delete(key);
    }
  }

  // Sort remaining search parameters deterministically for deduplication
  parsed.searchParams.sort();

  let normalizedUrl = parsed.toString();
  if (normalizedUrl.endsWith('/') && parsed.pathname === '/' && !parsed.search) {
    normalizedUrl = normalizedUrl.slice(0, -1);
  }

  return {
    accepted: true,
    normalizedUrl,
    domain,
  };
}

export function buildVisitKey(
  normalizedUrl: string,
  visitTime: number,
  chromeVisitId?: string
): string {
  if (chromeVisitId) {
    return `chrome:${chromeVisitId}`;
  }
  const bucketSeconds = Math.floor(visitTime / 1000);
  return `${normalizedUrl}::${bucketSeconds}`;
}
