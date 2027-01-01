import { parseCookies } from '../utils/response.js';
import { sha256Hex, timingSafeEqual } from '../utils/crypto.js';

export const SESSION_COOKIE = 'anbusoft_session';

export function buildSessionCookie(token, maxAge = 60 * 60 * 24 * 7, isSecure = true) {
  const secureFlag = isSecure ? ' Secure;' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly;${secureFlag} SameSite=Lax; Max-Age=${maxAge}`;
}

export async function authenticateRequest(request, env) {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const authHeader = request.headers.get('Authorization') || '';
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const token = bearer || cookies[SESSION_COOKIE] || '';
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT s.id AS session_id, s.csrf_token, s.expires_at, a.id AS admin_id, a.username, a.created_at, a.updated_at
     FROM sessions s INNER JOIN admins a ON a.id = s.admin_id
     WHERE s.token_hash = ?`
  ).bind(tokenHash).first();

  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(row.session_id).run();
    return null;
  }

  return {
    viaCookie: !bearer,
    sessionId: Number(row.session_id),
    csrfToken: row.csrf_token,
    user: {
      id: Number(row.admin_id),
      username: row.username,
      created_at: row.created_at,
      updated_at: row.updated_at,
    },
  };
}

export function verifyCsrf(request, session) {
  if (!session.viaCookie) return true;
  const origin = request.headers.get('Origin');
  if (origin) {
    try {
      if (new URL(origin).host.toLowerCase() !== new URL(request.url).host.toLowerCase()) return false;
    } catch {
      return false;
    }
  }
  const csrf = request.headers.get('X-CSRF-Token') || '';
  const xrw = request.headers.get('X-Requested-With') === 'XMLHttpRequest';
  if (!csrf && !xrw) return false;
  if (csrf && !timingSafeEqual(csrf, session.csrfToken)) return false;
  return true;
}
