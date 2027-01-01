import { jsonResponse, parseCookies } from '../utils/response.js';
import { generateShortCode } from '../utils/crypto.js';
import {
  getD1Settings,
  mapLinkRow,
  RESERVED,
  sanitizeText,
  validateAlias,
  validateExpirationDate,
  validateUrl,
} from '../utils/validation.js';

const RECENT_LINKS_COOKIE = 'anbusoft_recent_links';
const MAX_RECENT_LINKS = 6;
const SAFE_CODE_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function parseRecentCodes(cookieHeader) {
  const cookies = parseCookies(cookieHeader);
  const raw = cookies[RECENT_LINKS_COOKIE];
  if (!raw) return [];
  const seen = new Set();
  const out = [];
  for (const part of raw.split(',')) {
    const code = part.trim();
    if (code && SAFE_CODE_RE.test(code) && !seen.has(code)) {
      seen.add(code);
      out.push(code);
      if (out.length >= MAX_RECENT_LINKS) break;
    }
  }
  return out;
}

function buildRecentLinksCookie(codes, isSecure) {
  const secureFlag = isSecure ? ' Secure;' : '';
  return `${RECENT_LINKS_COOKIE}=${encodeURIComponent(codes.join(','))}; Path=/; HttpOnly;${secureFlag} SameSite=Lax`;
}

export async function handlePublicRoutes(request, env, url) {
  if (url.pathname === '/api/health' && request.method === 'GET') {
    await env.DB.prepare('SELECT 1').first();
    return jsonResponse({
      status: 'ok',
      service: 'cloudflare-url-shortener',
      timestamp: new Date().toISOString(),
    });
  }

  if (url.pathname === '/api/config' && request.method === 'GET') {
    const settings = await getD1Settings(env.DB);
    return jsonResponse({
      site_name: settings.site_name,
      site_description: settings.site_description,
      custom_domain: settings.custom_domain,
      default_redirect_type: settings.default_redirect_type,
      default_alias_length: settings.default_alias_length,
      maintenance_mode: settings.maintenance_mode,
      show_recent_links: settings.show_recent_links,
    });
  }

  if (url.pathname === '/api/recent-links' && request.method === 'GET') {
    const settings = await getD1Settings(env.DB);
    if (!settings.show_recent_links) {
      return jsonResponse({ enabled: false, links: [] });
    }
    const codes = parseRecentCodes(request.headers.get('Cookie'));
    if (codes.length === 0) {
      return jsonResponse({ enabled: true, links: [] });
    }
    const placeholders = codes.map(() => '?').join(', ');
    const { results } = await env.DB.prepare(
      `SELECT id, code, original_url, title, description, redirect_type, clicks, status, expires_at, created_at, updated_at
       FROM links
       WHERE code IN (${placeholders})
         AND status = 'active'
         AND (expires_at IS NULL OR expires_at = '' OR expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`
    )
      .bind(...codes)
      .all();

    const byCode = new Map((results || []).map((row) => [String(row.code), row]));
    const ordered = codes
      .map((c) => byCode.get(c))
      .filter(Boolean)
      .map((row) => mapLinkRow(row, url.origin, settings.custom_domain));

    return jsonResponse({
      enabled: true,
      links: ordered,
    });
  }

  if (url.pathname === '/api/shorten' && request.method === 'POST') {
    const settings = await getD1Settings(env.DB);
    if (settings.maintenance_mode) {
      return jsonResponse({ error: 'URL shortening is paused for maintenance.' }, 503);
    }

    const body = await request.json().catch(() => null);
    if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);

    const urlCheck = validateUrl(body.url, [url.host, settings.custom_domain]);
    if (!urlCheck.ok) return jsonResponse({ error: urlCheck.error }, 400);

    const aliasCheck = validateAlias(body.alias ?? body.custom_alias);
    if (!aliasCheck.ok) return jsonResponse({ error: aliasCheck.error }, 400);

    let expiresAt = null;
    if (body.expires_at) {
      const expCheck = validateExpirationDate(body.expires_at, true);
      if (!expCheck.ok) return jsonResponse({ error: expCheck.error }, 400);
      expiresAt = expCheck.value;
    } else if (settings.default_expiration_days > 0) {
      expiresAt = new Date(Date.now() + settings.default_expiration_days * 86_400_000).toISOString();
    }

    let code = aliasCheck.value;
    if (code) {
      const exists = await env.DB.prepare('SELECT id FROM links WHERE code = ?').bind(code).first();
      if (exists) return jsonResponse({ error: `The custom alias "${code}" is already taken.` }, 409);
    } else {
      for (let i = 0; i < 10; i++) {
        const candidate = generateShortCode(settings.default_alias_length);
        if (!RESERVED.has(candidate.toLowerCase())) {
          const exists = await env.DB.prepare('SELECT id FROM links WHERE code = ?').bind(candidate).first();
          if (!exists) {
            code = candidate;
            break;
          }
        }
      }
      if (!code) code = generateShortCode(settings.default_alias_length + 2);
    }

    await env.DB.prepare(
      `INSERT INTO links (code, original_url, title, description, redirect_type, status, expires_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?)`
    )
      .bind(
        code,
        urlCheck.value,
        sanitizeText(body.title, 120),
        sanitizeText(body.description, 280),
        settings.default_redirect_type,
        expiresAt
      )
      .run();

    const link = await env.DB.prepare('SELECT * FROM links WHERE code = ?').bind(code).first();
    const prevCodes = parseRecentCodes(request.headers.get('Cookie'));
    const nextCodes = [code, ...prevCodes.filter((c) => c !== code)].slice(0, MAX_RECENT_LINKS);
    return jsonResponse(
      { link: mapLinkRow(link, url.origin, settings.custom_domain) },
      201,
      { 'Set-Cookie': buildRecentLinksCookie(nextCodes, url.protocol === 'https:') }
    );
  }

  if (url.pathname.startsWith('/api/links/') && request.method === 'GET') {
    const code = decodeURIComponent(url.pathname.slice('/api/links/'.length)).trim();
    if (!code || code.length > 64) return jsonResponse({ error: 'Invalid short code.' }, 400);
    const link = await env.DB.prepare('SELECT * FROM links WHERE code = ?').bind(code).first();
    if (!link) return jsonResponse({ error: 'Short link not found.' }, 404);
    const settings = await getD1Settings(env.DB);
    return jsonResponse({ link: mapLinkRow(link, url.origin, settings.custom_domain) });
  }

  return null;
}
