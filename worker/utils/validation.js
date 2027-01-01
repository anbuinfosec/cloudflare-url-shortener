export const RESERVED = new Set([
  'api', 'admin', 'login', 'logout', 'dashboard', 'settings', 'analytics', 'qr',
  'security', 'health', 'assets', 'favicon.ico', 'robots.txt', 'sitemap.xml',
]);

export function sanitizeText(raw, maxLen = 120) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export function isLinkExpired(expiresAt) {
  if (!expiresAt) return false;
  const ts = Date.parse(String(expiresAt));
  return !Number.isNaN(ts) && ts <= Date.now();
}

export function buildShortUrl(code, baseOrigin, customDomain = '') {
  const base = customDomain && customDomain.trim()
    ? customDomain.trim().replace(/\/+$/, '')
    : String(baseOrigin || '').replace(/\/+$/, '');
  return `${base}/${encodeURIComponent(code)}`;
}

export function mapLinkRow(row, baseOrigin, customDomain = '') {
  const code = String(row.code);
  const expiresAt = row.expires_at ? String(row.expires_at) : null;
  return {
    id: Number(row.id),
    code,
    original_url: String(row.original_url),
    short_url: buildShortUrl(code, baseOrigin, customDomain),
    title: row.title ? String(row.title) : '',
    description: row.description ? String(row.description) : '',
    redirect_type: Number(row.redirect_type) === 301 ? 301 : 302,
    clicks: Number(row.clicks) || 0,
    status: String(row.status) === 'disabled' ? 'disabled' : 'active',
    is_expired: isLinkExpired(expiresAt),
    expires_at: expiresAt,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function validateUrl(raw, ownHosts) {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, error: 'Destination URL is required.' };
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, error: 'Enter a valid URL starting with http:// or https://.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTP and HTTPS URLs are allowed.' };
  }
  const hostList = Array.isArray(ownHosts) ? ownHosts : ownHosts ? [ownHosts] : [];
  for (const h of hostList) {
    if (!h) continue;
    let candidate = String(h).trim().toLowerCase();
    try {
      if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
        candidate = new URL(candidate).host.toLowerCase();
      }
    } catch {
      // keep raw
    }
    if (candidate && parsed.host.toLowerCase() === candidate) {
      return { ok: false, error: 'Redirect loops pointing back to this domain are blocked.' };
    }
  }
  return { ok: true, value: parsed.toString() };
}

export function validateAlias(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return { ok: true, value: '' };
  const alias = String(raw).trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,30}[a-zA-Z0-9]$/.test(alias) && !/^[a-zA-Z0-9]{3}$/.test(alias)) {
    return { ok: false, error: 'Alias must be 3–32 alphanumeric characters, hyphens, or underscores.' };
  }
  if (RESERVED.has(alias.toLowerCase())) {
    return { ok: false, error: 'That alias is reserved.' };
  }
  return { ok: true, value: alias };
}

export function validateUsername(raw) {
  const username = String(raw || '').trim();
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
    return { ok: false, error: 'Username must be 3–32 characters (letters, numbers, ., _, -).' };
  }
  return { ok: true, value: username };
}

export function validatePasswordStrength(raw) {
  const password = String(raw || '');
  if (password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { ok: false, error: 'Password must be 128 characters or fewer.' };
  }
  return { ok: true, value: password };
}

export function validateCustomDomain(raw) {
  const value = String(raw || '').trim();
  if (!value) return { ok: true, value: '' };
  let parsed;
  try {
    parsed = new URL(value.startsWith('http://') || value.startsWith('https://') ? value : `https://${value}`);
  } catch {
    return { ok: false, error: 'Custom domain must be a valid URL (e.g. https://s.example.com).' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Custom domain must use http:// or https://.' };
  }
  return { ok: true, value: parsed.origin };
}

export function validateExpirationDate(raw, mustBeFuture = false) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: true, value: null };
  }
  const ts = Date.parse(String(raw));
  if (Number.isNaN(ts)) {
    return { ok: false, error: 'Invalid expiration date format.' };
  }
  if (mustBeFuture && ts <= Date.now()) {
    return { ok: false, error: 'Expiration date must be in the future.' };
  }
  return { ok: true, value: new Date(ts).toISOString() };
}

export function parsePagination(pageRaw, limitRaw, maxLimit = 100) {
  const page = Math.max(1, Math.floor(Number(pageRaw) || 1));
  const limit = Math.min(maxLimit, Math.max(1, Math.floor(Number(limitRaw) || 12)));
  return { page, limit, offset: (page - 1) * limit };
}

export function classifyUserAgent(uaRaw) {
  const ua = String(uaRaw || '').toLowerCase();
  if (!ua || /bot|crawl|spider|curl|wget|python/.test(ua)) {
    return { browser: 'Automated', operating_system: 'Other', device_type: 'Bot' };
  }
  let browser = 'Other';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('firefox/')) browser = 'Firefox';
  else if (ua.includes('chrome/')) browser = 'Chrome';
  else if (ua.includes('safari/')) browser = 'Safari';

  let operating_system = 'Other';
  if (ua.includes('windows')) operating_system = 'Windows';
  else if (ua.includes('iphone') || ua.includes('ipad')) operating_system = 'iOS';
  else if (ua.includes('android')) operating_system = 'Android';
  else if (ua.includes('mac os x')) operating_system = 'macOS';
  else if (ua.includes('linux')) operating_system = 'Linux';

  let device_type = 'Desktop';
  if (/ipad|tablet/.test(ua)) device_type = 'Tablet';
  else if (/mobile|iphone|android/.test(ua)) device_type = 'Mobile';
  return { browser, operating_system, device_type };
}

export async function getD1Settings(db) {
  const { results } = await db.prepare('SELECT setting_key, setting_value FROM settings').all();
  const map = new Map((results || []).map((r) => [r.setting_key, r.setting_value]));
  return {
    site_name: map.get('site_name') || 'AnbuSoft URL Shortener',
    site_description: map.get('site_description') || 'Fast, privacy-first link shortening and click analytics built by AnbuSoft.',
    default_redirect_type: Number(map.get('default_redirect_type')) === 301 ? 301 : 302,
    default_alias_length: Math.min(12, Math.max(4, Number(map.get('default_alias_length')) || 6)),
    custom_domain: map.get('custom_domain') || '',
    default_expiration_days: Math.max(0, Number(map.get('default_expiration_days')) || 0),
    maintenance_mode: map.get('maintenance_mode') === 'true',
    show_recent_links: map.get('show_recent_links') !== 'false',
    analytics_retention_days: Math.max(7, Number(map.get('analytics_retention_days')) || 365),
  };
}

export async function updateD1Settings(db, patch) {
  const entries = Object.entries(patch);
  if (entries.length === 0) return;
  const stmts = entries.map(([key, value]) =>
    db
      .prepare(
        `INSERT INTO settings (setting_key, setting_value, updated_at)
         VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
         ON CONFLICT(setting_key) DO UPDATE SET
           setting_value = excluded.setting_value,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
      )
      .bind(key, String(value))
  );
  await db.batch(stmts);
}
