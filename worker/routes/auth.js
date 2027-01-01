import { jsonResponse } from '../utils/response.js';
import { generateToken, hashPassword, sha256Hex, timingSafeEqual, verifyPassword } from '../utils/crypto.js';
import { authenticateRequest, buildSessionCookie } from '../middleware/auth.js';
import { classifyUserAgent, validatePasswordStrength, validateUsername } from '../utils/validation.js';

export async function handleAuthRoutes(request, env, url) {
  const isSecure = url.protocol === 'https:';
  const envPassword = String(env.ADMIN_PASSWORD || '').trim();
  const envUsername = String(env.ADMIN_USERNAME || 'admin').trim() || 'admin';
  const envConfigured = envPassword.length > 0;

  if (url.pathname === '/api/admin/me' && request.method === 'GET') {
    const session = await authenticateRequest(request, env);
    const countRow = await env.DB.prepare('SELECT COUNT(*) AS c FROM admins').first();
    let activeSessions = 0;
    if (session) {
      await env.DB.prepare(
        `DELETE FROM sessions WHERE expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
      ).run();
      const sRow = await env.DB.prepare('SELECT COUNT(*) AS c FROM sessions WHERE admin_id = ?')
        .bind(session.user.id)
        .first();
      activeSessions = Number(sRow?.c || 0);
    }
    return jsonResponse({
      authenticated: Boolean(session),
      setup_required: Number(countRow?.c || 0) === 0 && !envConfigured,
      env_admin_configured: envConfigured,
      user: session ? session.user : null,
      csrf_token: session ? session.csrfToken : null,
      active_sessions_count: activeSessions,
    });
  }

  if (url.pathname === '/api/admin/setup' && request.method === 'POST') {
    if (envConfigured) {
      return jsonResponse({ error: 'Admin credentials are managed via Worker secrets.' }, 403);
    }
    const countRow = await env.DB.prepare('SELECT COUNT(*) AS c FROM admins').first();
    if (Number(countRow?.c || 0) > 0) {
      return jsonResponse({ error: 'Admin already configured.' }, 409);
    }
    const body = await request.json().catch(() => null);
    const userCheck = validateUsername(body?.username || 'admin');
    if (!userCheck.ok) return jsonResponse({ error: userCheck.error }, 400);
    const passCheck = validatePasswordStrength(body?.password);
    if (!passCheck.ok) return jsonResponse({ error: passCheck.error }, 400);

    const hash = await hashPassword(passCheck.value);
    const inserted = await env.DB.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)')
      .bind(userCheck.value, hash)
      .run();
    const adminRow = await env.DB.prepare(
      'SELECT id, username, created_at, updated_at FROM admins WHERE id = ?'
    )
      .bind(inserted.meta.last_row_id)
      .first();

    const rawToken = generateToken(32);
    const csrfToken = generateToken(24);
    const ua = classifyUserAgent(request.headers.get('User-Agent'));
    const uaSummary = `${ua.browser} on ${ua.operating_system} (${ua.device_type})`;
    await env.DB.prepare(
      'INSERT INTO sessions (admin_id, token_hash, csrf_token, user_agent_summary, expires_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(
        adminRow.id,
        await sha256Hex(rawToken),
        csrfToken,
        uaSummary,
        new Date(Date.now() + 7 * 86_400_000).toISOString()
      )
      .run();

    return jsonResponse(
      {
        authenticated: true,
        user: {
          id: Number(adminRow.id),
          username: adminRow.username,
          created_at: adminRow.created_at,
          updated_at: adminRow.updated_at,
        },
        csrf_token: csrfToken,
        session_token: rawToken,
      },
      201,
      { 'Set-Cookie': buildSessionCookie(rawToken, 60 * 60 * 24 * 7, isSecure) }
    );
  }

  if (url.pathname === '/api/admin/login' && request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const username = String(body?.username || '').trim();
    const password = String(body?.password || '');
    if (!username || !password) return jsonResponse({ error: 'Username and password are required.' }, 400);

    let admin = await env.DB.prepare('SELECT * FROM admins WHERE username = ?').bind(username).first();
    let valid = false;

    if (envConfigured && username.toLowerCase() === envUsername.toLowerCase()) {
      if (timingSafeEqual(password, envPassword)) {
        valid = true;
        if (!admin) {
          const hash = await hashPassword(envPassword);
          await env.DB.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)')
            .bind(envUsername, hash)
            .run();
          admin = await env.DB.prepare('SELECT * FROM admins WHERE username = ?').bind(envUsername).first();
        }
      }
    }
    if (!valid && admin) valid = await verifyPassword(password, admin.password_hash);
    if (!valid || !admin) return jsonResponse({ error: 'Invalid username or password.' }, 401);

    const rawToken = generateToken(32);
    const csrfToken = generateToken(24);
    const ua = classifyUserAgent(request.headers.get('User-Agent'));
    const uaSummary = `${ua.browser} on ${ua.operating_system} (${ua.device_type})`;
    await env.DB.prepare(
      'INSERT INTO sessions (admin_id, token_hash, csrf_token, user_agent_summary, expires_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(
        admin.id,
        await sha256Hex(rawToken),
        csrfToken,
        uaSummary,
        new Date(Date.now() + 7 * 86_400_000).toISOString()
      )
      .run();

    return jsonResponse(
      {
        authenticated: true,
        user: {
          id: Number(admin.id),
          username: admin.username,
          created_at: admin.created_at,
          updated_at: admin.updated_at,
        },
        csrf_token: csrfToken,
        session_token: rawToken,
      },
      200,
      { 'Set-Cookie': buildSessionCookie(rawToken, 60 * 60 * 24 * 7, isSecure) }
    );
  }

  if (url.pathname === '/api/admin/logout' && request.method === 'POST') {
    const session = await authenticateRequest(request, env);
    if (session) {
      await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(session.sessionId).run();
    }
    return jsonResponse({ ok: true }, 200, { 'Set-Cookie': buildSessionCookie('', 0, isSecure) });
  }

  return null;
}
