export const RESERVED_CODES = new Set([
  'api',
  'admin',
  'login',
  'logout',
  'dashboard',
  'settings',
  'analytics',
  'qr',
  'qr-codes',
  'security',
  'health',
  'assets',
  'src',
  'static',
  'public',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
  '_next',
  '__vite_ping',
  '@vite',
  '@react-refresh',
  'node_modules',
  'shorten',
]);

export interface ValidationResult<T = string> {
  ok: boolean;
  value?: T;
  error?: string;
}

/**
 * Validates destination URLs strictly allowing http:// and https:// schemes,
 * enforcing length limits, and rejecting redirect loops pointing back to this host.
 */
export function validateDestinationUrl(
  rawUrl: unknown,
  currentHosts: string[] = []
): ValidationResult<string> {
  if (typeof rawUrl !== 'string') {
    return { ok: false, error: 'Please enter a valid URL.' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Destination URL is required.' };
  }

  if (trimmed.length > 2048) {
    return { ok: false, error: 'URL must be 2,048 characters or fewer.' };
  }

  // Reject dangerous or whitespace-injected schemes early
  if (/[\r\n\t]/.test(trimmed)) {
    return { ok: false, error: 'URL contains invalid control characters.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Enter a complete URL starting with http:// or https://.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTP and HTTPS URLs are allowed.' };
  }

  if (!parsed.hostname || parsed.hostname.length < 3) {
    return { ok: false, error: 'URL must include a valid domain name.' };
  }

  const normalizedTargetHost = parsed.host.toLowerCase();
  const normalizedTargetHostname = parsed.hostname.toLowerCase();

  for (const host of currentHosts) {
    const clean = host.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!clean) continue;
    const cleanHostname = clean.split(':')[0];
    if (
      normalizedTargetHost === clean ||
      (cleanHostname !== 'localhost' &&
        cleanHostname !== '127.0.0.1' &&
        normalizedTargetHostname === cleanHostname)
    ) {
      return {
        ok: false,
        error: 'Cannot shorten a URL pointing back to this domain (redirect loop protection).',
      };
    }
  }

  return { ok: true, value: parsed.toString() };
}

/**
 * Validates custom short aliases: 3–32 chars, alphanumeric plus single hyphen/underscore,
 * not matching reserved application routes.
 */
export function validateCustomAlias(rawAlias: unknown): ValidationResult<string> {
  if (rawAlias === undefined || rawAlias === null || rawAlias === '') {
    return { ok: true, value: '' };
  }
  if (typeof rawAlias !== 'string') {
    return { ok: false, error: 'Custom alias must be text.' };
  }

  const alias = rawAlias.trim();
  if (!alias) {
    return { ok: true, value: '' };
  }

  if (alias.length < 3 || alias.length > 32) {
    return { ok: false, error: 'Custom alias must be between 3 and 32 characters.' };
  }

  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*[a-zA-Z0-9]$/.test(alias) && !/^[a-zA-Z0-9]{3}$/.test(alias)) {
    return {
      ok: false,
      error: 'Alias may only contain letters, numbers, hyphens, and underscores.',
    };
  }

  if (RESERVED_CODES.has(alias.toLowerCase())) {
    return { ok: false, error: `"${alias}" is reserved by the platform. Choose another alias.` };
  }

  return { ok: true, value: alias };
}

/**
 * Validates an optional ISO expiration date string and ensures it is in the future when creating.
 */
export function validateExpirationDate(
  rawDate: unknown,
  requireFuture = false
): ValidationResult<string | null> {
  if (rawDate === undefined || rawDate === null || rawDate === '') {
    return { ok: true, value: null };
  }
  if (typeof rawDate !== 'string') {
    return { ok: false, error: 'Invalid expiration date.' };
  }
  const timestamp = Date.parse(rawDate);
  if (Number.isNaN(timestamp)) {
    return { ok: false, error: 'Expiration date must be a valid date.' };
  }
  if (requireFuture && timestamp <= Date.now()) {
    return { ok: false, error: 'Expiration date must be in the future.' };
  }
  return { ok: true, value: new Date(timestamp).toISOString() };
}

/**
 * Checks whether a link's ISO expires_at timestamp has passed.
 */
export function isLinkExpired(expiresAt: string | null | undefined, nowMs = Date.now()): boolean {
  if (!expiresAt) return false;
  const ts = Date.parse(expiresAt);
  if (Number.isNaN(ts)) return false;
  return ts <= nowMs;
}

/**
 * Validates username format for admin accounts.
 */
export function validateUsername(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Username is required.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 48) {
    return { ok: false, error: 'Username must be between 3 and 48 characters.' };
  }
  if (!/^[a-zA-Z0-9._@-]+$/.test(trimmed)) {
    return {
      ok: false,
      error: 'Username may contain letters, numbers, dots, underscores, @, or hyphens.',
    };
  }
  return { ok: true, value: trimmed };
}

/**
 * Validates password strength for admin setup and password changes.
 */
export function validatePasswordStrength(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string' || raw.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }
  if (raw.length > 128) {
    return { ok: false, error: 'Password must be 128 characters or fewer.' };
  }
  return { ok: true, value: raw };
}

/**
 * Sanitizes text fields (title, description) by trimming and bounding length.
 */
export function sanitizeText(raw: unknown, maxLength = 200): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

/**
 * Safely validates a redirect type value (301 or 302).
 */
export function parseRedirectType(raw: unknown, fallback: 301 | 302 = 302): 301 | 302 {
  const num = Number(raw);
  if (num === 301) return 301;
  if (num === 302) return 302;
  return fallback;
}

/**
 * Parses and clamps pagination query params.
 */
export function parsePagination(pageRaw: unknown, limitRaw: unknown, maxLimit = 100): {
  page: number;
  limit: number;
  offset: number;
} {
  const pageNum = Math.floor(Number(pageRaw));
  const limitNum = Math.floor(Number(limitRaw));
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : 1;
  const limit = Number.isFinite(limitNum) && limitNum >= 1 ? Math.min(limitNum, maxLimit) : 20;
  return { page, limit, offset: (page - 1) * limit };
}

/**
 * Formats a short URL consistently from base origin / custom domain and code.
 */
export function buildShortUrl(code: string, baseOrigin: string, customDomain?: string): string {
  if (customDomain && customDomain.trim()) {
    const clean = customDomain.trim().replace(/\/+$/, '');
    const prefix = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    return `${prefix}/${encodeURIComponent(code)}`;
  }
  const cleanOrigin = baseOrigin.trim().replace(/\/+$/, '');
  return `${cleanOrigin}/${encodeURIComponent(code)}`;
}

/**
 * Validates custom domain setting (empty allowed, otherwise hostname or https://hostname).
 */
export function validateCustomDomain(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Custom domain must be text.' };
  }
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return { ok: true, value: '' };

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Custom domain must use http or https.' };
    }
    return { ok: true, value: parsed.origin };
  } catch {
    return { ok: false, error: 'Enter a valid domain such as s.anbusoft.com.' };
  }
}

/**
 * Safe CSV/URL checker used before rendering href attributes on the client.
 */
export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
