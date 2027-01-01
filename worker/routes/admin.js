import { jsonResponse } from '../utils/response.js';
import { authenticateRequest, verifyCsrf } from '../middleware/auth.js';
import {
  buildShortUrl,
  getD1Settings,
  mapLinkRow,
  parsePagination,
  RESERVED,
  sanitizeText,
  updateD1Settings,
  validateAlias,
  validateCustomDomain,
  validateExpirationDate,
  validatePasswordStrength,
  validateUrl,
} from '../utils/validation.js';
import { generateShortCode, hashPassword, verifyPassword } from '../utils/crypto.js';

function formatDayLabel(isoDate) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  if (!y || !m || !d) return String(isoDate);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatMonthLabel(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  if (!y || !m) return String(ym);
  const date = new Date(Date.UTC(y, m - 1, 1));
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function fillDailySeries(rows, days) {
  const map = new Map();
  for (const r of rows || []) {
    map.set(String(r.date), Number(r.clicks) || 0);
  }
  const out = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    out.push({
      date: key,
      label: formatDayLabel(key),
      clicks: map.get(key) || 0,
    });
  }
  return out;
}

function toBreakdown(rows, total) {
  if (total <= 0) return [];
  return (rows || []).map((row) => {
    const count = Number(row.count) || 0;
    return {
      name: row.name || 'Unknown',
      count,
      percentage: Math.round((count / total) * 1000) / 10,
    };
  });
}

async function computeD1AnalyticsReport(db, { range, linkId, retentionDays }) {
  const days = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 30;
  const cutoffIso =
    range === 'all' ? '1970-01-01T00:00:00.000Z' : new Date(Date.now() - days * 86_400_000).toISOString();

  const conditions = ['e.clicked_at >= ?'];
  const bindParams = [cutoffIso];
  if (typeof linkId === 'number' && Number.isInteger(linkId) && linkId > 0) {
    conditions.push('e.link_id = ?');
    bindParams.push(linkId);
  }
  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  const totalRow = await db
    .prepare(`SELECT COUNT(*) AS total FROM click_events e ${whereClause}`)
    .bind(...bindParams)
    .first();
  const totalClicks = Number(totalRow?.total) || 0;

  const [dailyRes, monthlyRes, refRes, browserRes, osRes, devRes, countryRes, recentRes] = await Promise.all([
    db
      .prepare(
        `SELECT substr(e.clicked_at, 1, 10) AS date, COUNT(*) AS clicks
         FROM click_events e ${whereClause}
         GROUP BY substr(e.clicked_at, 1, 10)
         ORDER BY date ASC`
      )
      .bind(...bindParams)
      .all(),
    db
      .prepare(
        `SELECT substr(e.clicked_at, 1, 7) AS month, COUNT(*) AS clicks
         FROM click_events e ${whereClause}
         GROUP BY substr(e.clicked_at, 1, 7)
         ORDER BY month ASC`
      )
      .bind(...bindParams)
      .all(),
    db
      .prepare(
        `SELECT e.referrer AS name, COUNT(*) AS count
         FROM click_events e ${whereClause}
         GROUP BY e.referrer
         ORDER BY count DESC, name ASC
         LIMIT 10`
      )
      .bind(...bindParams)
      .all(),
    db
      .prepare(
        `SELECT e.browser AS name, COUNT(*) AS count
         FROM click_events e ${whereClause}
         GROUP BY e.browser
         ORDER BY count DESC, name ASC
         LIMIT 10`
      )
      .bind(...bindParams)
      .all(),
    db
      .prepare(
        `SELECT e.operating_system AS name, COUNT(*) AS count
         FROM click_events e ${whereClause}
         GROUP BY e.operating_system
         ORDER BY count DESC, name ASC
         LIMIT 10`
      )
      .bind(...bindParams)
      .all(),
    db
      .prepare(
        `SELECT e.device_type AS name, COUNT(*) AS count
         FROM click_events e ${whereClause}
         GROUP BY e.device_type
         ORDER BY count DESC, name ASC
         LIMIT 10`
      )
      .bind(...bindParams)
      .all(),
    db
      .prepare(
        `SELECT e.country AS name, COUNT(*) AS count
         FROM click_events e ${whereClause}
         GROUP BY e.country
         ORDER BY count DESC, name ASC
         LIMIT 10`
      )
      .bind(...bindParams)
      .all(),
    db
      .prepare(
        `SELECT e.id, e.link_id, l.code, e.clicked_at, e.country, e.referrer, e.browser, e.operating_system, e.device_type
         FROM click_events e
         INNER JOIN links l ON l.id = e.link_id
         ${whereClause}
         ORDER BY e.clicked_at DESC, e.id DESC
         LIMIT 25`
      )
      .bind(...bindParams)
      .all(),
  ]);

  const dailyRows = dailyRes.results || [];
  const monthlyRows = monthlyRes.results || [];

  return {
    range,
    total_clicks: totalClicks,
    daily:
      range === 'all'
        ? dailyRows.map((d) => ({
            date: String(d.date),
            label: formatDayLabel(d.date),
            clicks: Number(d.clicks) || 0,
          }))
        : fillDailySeries(dailyRows, days),
    monthly: monthlyRows.map((m) => ({
      month: String(m.month),
      label: formatMonthLabel(m.month),
      clicks: Number(m.clicks) || 0,
    })),
    referrers: toBreakdown(refRes.results, totalClicks),
    browsers: toBreakdown(browserRes.results, totalClicks),
    operating_systems: toBreakdown(osRes.results, totalClicks),
    devices: toBreakdown(devRes.results, totalClicks),
    countries: toBreakdown(countryRes.results, totalClicks),
    recent_events: (recentRes.results || []).map((e) => ({
      id: Number(e.id),
      link_id: Number(e.link_id),
      code: String(e.code),
      clicked_at: String(e.clicked_at),
      country: String(e.country || 'Unknown'),
      referrer: String(e.referrer || 'Direct'),
      browser: String(e.browser || 'Other'),
      operating_system: String(e.operating_system || 'Other'),
      device_type: String(e.device_type || 'Desktop'),
    })),
    retention_days: retentionDays,
  };
}

export async function handleAdminRoutes(request, env, url) {
  if (!url.pathname.startsWith('/api/admin/')) return null;

  const session = await authenticateRequest(request, env);
  if (!session) return jsonResponse({ error: 'Authentication required.' }, 401);
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method) && !verifyCsrf(request, session)) {
    return jsonResponse({ error: 'Invalid CSRF token or origin.' }, 403);
  }

  const settings = await getD1Settings(env.DB);
  const ownHosts = [url.host, settings.custom_domain];

  // GET /api/admin/stats
  if (url.pathname === '/api/admin/stats' && request.method === 'GET') {
    const now = new Date();
    const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
    const cutoff7d = new Date(now.getTime() - 7 * 86_400_000).toISOString();
    const cutoff30d = new Date(now.getTime() - 30 * 86_400_000).toISOString();

    const [totals, todayRow, row7d, row30d, dailyRes, topRes] = await Promise.all([
      env.DB.prepare(
        `SELECT
          COUNT(*) AS total_links,
          COALESCE(SUM(clicks), 0) AS total_clicks,
          COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END), 0) AS active_links,
          COALESCE(SUM(CASE WHEN status = 'disabled' THEN 1 ELSE 0 END), 0) AS disabled_links,
          COALESCE(SUM(CASE WHEN expires_at IS NOT NULL AND expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now') THEN 1 ELSE 0 END), 0) AS expired_links
         FROM links`
      ).first(),
      env.DB.prepare('SELECT COUNT(*) AS c FROM click_events WHERE clicked_at >= ?').bind(startOfToday).first(),
      env.DB.prepare('SELECT COUNT(*) AS c FROM click_events WHERE clicked_at >= ?').bind(cutoff7d).first(),
      env.DB.prepare('SELECT COUNT(*) AS c FROM click_events WHERE clicked_at >= ?').bind(cutoff30d).first(),
      env.DB.prepare(
        `SELECT substr(clicked_at, 1, 10) AS date, COUNT(*) AS clicks
         FROM click_events
         WHERE clicked_at >= ?
         GROUP BY substr(clicked_at, 1, 10)
         ORDER BY date ASC`
      )
        .bind(cutoff30d)
        .all(),
      env.DB.prepare(
        `SELECT id, code, original_url, title, clicks, status
         FROM links
         ORDER BY clicks DESC, id DESC
         LIMIT 6`
      ).all(),
    ]);

    return jsonResponse({
      total_links: Number(totals?.total_links) || 0,
      total_clicks: Number(totals?.total_clicks) || 0,
      active_links: Number(totals?.active_links) || 0,
      disabled_links: Number(totals?.disabled_links) || 0,
      expired_links: Number(totals?.expired_links) || 0,
      clicks_today: Number(todayRow?.c) || 0,
      clicks_7d: Number(row7d?.c) || 0,
      clicks_30d: Number(row30d?.c) || 0,
      daily_series: fillDailySeries(dailyRes.results || [], 30),
      top_links: (topRes.results || []).map((r) => ({
        id: Number(r.id),
        code: String(r.code),
        short_url: buildShortUrl(String(r.code), url.origin, settings.custom_domain),
        original_url: String(r.original_url),
        title: r.title ? String(r.title) : '',
        clicks: Number(r.clicks) || 0,
        status: String(r.status) === 'disabled' ? 'disabled' : 'active',
      })),
    });
  }

  // GET /api/admin/links
  if (url.pathname === '/api/admin/links' && request.method === 'GET') {
    const { page, limit, offset } = parsePagination(
      url.searchParams.get('page'),
      url.searchParams.get('limit'),
      100
    );
    const search = (url.searchParams.get('search') || '').trim();
    const statusFilter = (url.searchParams.get('status') || 'all').trim();
    const createdFrom = (url.searchParams.get('created_from') || '').trim();
    const createdTo = (url.searchParams.get('created_to') || '').trim();
    const sortBy = url.searchParams.get('sort') || 'created_desc';

    const where = [];
    const params = [];

    if (search) {
      where.push('(code LIKE ? OR original_url LIKE ? OR title LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
    }

    if (statusFilter === 'active') {
      where.push(
        `status = 'active' AND (expires_at IS NULL OR expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`
      );
    } else if (statusFilter === 'disabled') {
      where.push(`status = 'disabled'`);
    } else if (statusFilter === 'expired') {
      where.push(`expires_at IS NOT NULL AND expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`);
    }

    if (createdFrom && !Number.isNaN(Date.parse(createdFrom))) {
      where.push('created_at >= ?');
      params.push(new Date(createdFrom).toISOString());
    }

    if (createdTo && !Number.isNaN(Date.parse(createdTo))) {
      const endDate = new Date(createdTo);
      if (createdTo.length === 10) endDate.setUTCHours(23, 59, 59, 999);
      where.push('created_at <= ?');
      params.push(endDate.toISOString());
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    let orderSql = 'ORDER BY created_at DESC, id DESC';
    switch (sortBy) {
      case 'clicks_desc':
        orderSql = 'ORDER BY clicks DESC, id DESC';
        break;
      case 'clicks_asc':
        orderSql = 'ORDER BY clicks ASC, id ASC';
        break;
      case 'created_asc':
        orderSql = 'ORDER BY created_at ASC, id ASC';
        break;
      case 'code_asc':
        orderSql = 'ORDER BY code ASC';
        break;
    }

    const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS total FROM links ${whereSql}`)
      .bind(...params)
      .first();
    const total = Number(totalRow?.total) || 0;

    const { results } = await env.DB.prepare(`SELECT * FROM links ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
      .bind(...params, limit, offset)
      .all();

    return jsonResponse({
      items: (results || []).map((r) => mapLinkRow(r, url.origin, settings.custom_domain)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  }

  // POST /api/admin/links
  if (url.pathname === '/api/admin/links' && request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const urlCheck = validateUrl(body?.original_url ?? body?.url, ownHosts);
    if (!urlCheck.ok) return jsonResponse({ error: urlCheck.error }, 400);
    const aliasCheck = validateAlias(body?.code ?? body?.alias);
    if (!aliasCheck.ok) return jsonResponse({ error: aliasCheck.error }, 400);
    const expCheck = validateExpirationDate(body?.expires_at, false);
    if (!expCheck.ok) return jsonResponse({ error: expCheck.error }, 400);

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

    const redirectType = Number(body?.redirect_type) === 301 ? 301 : Number(body?.redirect_type) === 302 ? 302 : settings.default_redirect_type;
    await env.DB.prepare(
      `INSERT INTO links (code, original_url, title, description, redirect_type, status, expires_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?)`
    )
      .bind(
        code,
        urlCheck.value,
        sanitizeText(body?.title, 120),
        sanitizeText(body?.description, 280),
        redirectType,
        expCheck.value
      )
      .run();

    const link = await env.DB.prepare('SELECT * FROM links WHERE code = ?').bind(code).first();
    return jsonResponse({ link: mapLinkRow(link, url.origin, settings.custom_domain) }, 201);
  }

  // /api/admin/links/:id
  if (url.pathname.startsWith('/api/admin/links/')) {
    const id = Number(url.pathname.slice('/api/admin/links/'.length));
    if (!Number.isInteger(id) || id <= 0) return jsonResponse({ error: 'Invalid link ID.' }, 400);

    if (request.method === 'GET') {
      const existing = await env.DB.prepare('SELECT * FROM links WHERE id = ?').bind(id).first();
      if (!existing) return jsonResponse({ error: 'Link not found.' }, 404);
      const analytics = await computeD1AnalyticsReport(env.DB, {
        range: '30d',
        linkId: id,
        retentionDays: settings.analytics_retention_days,
      });
      return jsonResponse({
        link: mapLinkRow(existing, url.origin, settings.custom_domain),
        analytics,
      });
    }

    if (request.method === 'DELETE') {
      const existing = await env.DB.prepare('SELECT id FROM links WHERE id = ?').bind(id).first();
      if (!existing) return jsonResponse({ error: 'Link not found.' }, 404);
      await env.DB.prepare('DELETE FROM links WHERE id = ?').bind(id).run();
      return jsonResponse({ ok: true, id });
    }

    if (request.method === 'PATCH') {
      const body = await request.json().catch(() => null);
      const existing = await env.DB.prepare('SELECT * FROM links WHERE id = ?').bind(id).first();
      if (!existing) return jsonResponse({ error: 'Link not found.' }, 404);

      let nextCode = String(existing.code);
      let nextUrl = String(existing.original_url);
      let nextTitle = existing.title ? String(existing.title) : '';
      let nextDescription = existing.description ? String(existing.description) : '';
      let nextRedirectType = Number(existing.redirect_type) === 301 ? 301 : 302;
      let nextStatus = String(existing.status) === 'disabled' ? 'disabled' : 'active';
      let nextExpiresAt = existing.expires_at ? String(existing.expires_at) : null;

      if (body?.code !== undefined) {
        const aliasCheck = validateAlias(body.code);
        if (!aliasCheck.ok || !aliasCheck.value) {
          return jsonResponse({ error: aliasCheck.error || 'Alias cannot be empty.' }, 400);
        }
        if (aliasCheck.value !== nextCode) {
          const conflict = await env.DB.prepare('SELECT id FROM links WHERE code = ? AND id != ?')
            .bind(aliasCheck.value, id)
            .first();
          if (conflict) {
            return jsonResponse({ error: `The alias "${aliasCheck.value}" is already in use.` }, 409);
          }
          nextCode = aliasCheck.value;
        }
      }

      if (body?.original_url !== undefined) {
        const urlCheck = validateUrl(body.original_url, ownHosts);
        if (!urlCheck.ok) return jsonResponse({ error: urlCheck.error }, 400);
        nextUrl = urlCheck.value;
      }

      if (body?.title !== undefined) nextTitle = sanitizeText(body.title, 120);
      if (body?.description !== undefined) nextDescription = sanitizeText(body.description, 280);
      if (body?.redirect_type !== undefined) {
        nextRedirectType = Number(body.redirect_type) === 301 ? 301 : 302;
      }
      if (body?.status !== undefined) {
        if (body.status !== 'active' && body.status !== 'disabled') {
          return jsonResponse({ error: 'Status must be "active" or "disabled".' }, 400);
        }
        nextStatus = body.status;
      }
      if (body?.expires_at !== undefined) {
        const expCheck = validateExpirationDate(body.expires_at, false);
        if (!expCheck.ok) return jsonResponse({ error: expCheck.error }, 400);
        nextExpiresAt = expCheck.value;
      }

      await env.DB.prepare(
        `UPDATE links
         SET code = ?, original_url = ?, title = ?, description = ?, redirect_type = ?, status = ?, expires_at = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      )
        .bind(nextCode, nextUrl, nextTitle, nextDescription, nextRedirectType, nextStatus, nextExpiresAt, id)
        .run();

      const updated = await env.DB.prepare('SELECT * FROM links WHERE id = ?').bind(id).first();
      return jsonResponse({ link: mapLinkRow(updated, url.origin, settings.custom_domain) });
    }
  }

  // GET /api/admin/analytics
  if (url.pathname === '/api/admin/analytics' && request.method === 'GET') {
    const rawRange = url.searchParams.get('range') || '30d';
    const range = ['7d', '30d', '90d', 'all'].includes(rawRange) ? rawRange : '30d';
    const rawLinkId = url.searchParams.get('linkId');
    const linkId = rawLinkId ? Number(rawLinkId) : undefined;
    const report = await computeD1AnalyticsReport(env.DB, {
      range,
      linkId: linkId && Number.isInteger(linkId) && linkId > 0 ? linkId : undefined,
      retentionDays: settings.analytics_retention_days,
    });
    return jsonResponse(report);
  }

  // POST /api/admin/analytics/purge
  if (url.pathname === '/api/admin/analytics/purge' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const daysRaw = body?.days !== undefined ? Number(body.days) : settings.analytics_retention_days;
    const retentionDays = Math.max(7, Math.min(3650, Math.floor(daysRaw) || settings.analytics_retention_days));
    const cutoff = new Date(Date.now() - retentionDays * 86_400_000).toISOString();
    const res = await env.DB.prepare('DELETE FROM click_events WHERE clicked_at < ?').bind(cutoff).run();
    return jsonResponse({
      ok: true,
      deleted_events: Number(res.meta?.changes) || 0,
      retention_days: retentionDays,
    });
  }

  // GET /api/admin/settings
  if (url.pathname === '/api/admin/settings' && request.method === 'GET') {
    return jsonResponse(settings);
  }

  // PATCH /api/admin/settings
  if (url.pathname === '/api/admin/settings' && request.method === 'PATCH') {
    const body = await request.json().catch(() => null);
    if (!body) return jsonResponse({ error: 'Invalid JSON body.' }, 400);
    const patch = {};

    if (body.site_name !== undefined) {
      const name = sanitizeText(body.site_name, 80);
      if (!name) return jsonResponse({ error: 'Website name cannot be empty.' }, 400);
      patch.site_name = name;
    }
    if (body.site_description !== undefined) {
      patch.site_description = sanitizeText(body.site_description, 240);
    }
    if (body.default_redirect_type !== undefined) {
      const rt = Number(body.default_redirect_type);
      if (rt !== 301 && rt !== 302) {
        return jsonResponse({ error: 'Default redirect type must be 301 or 302.' }, 400);
      }
      patch.default_redirect_type = String(rt);
    }
    if (body.default_alias_length !== undefined) {
      const len = Math.floor(Number(body.default_alias_length));
      if (!Number.isFinite(len) || len < 4 || len > 12) {
        return jsonResponse({ error: 'Default alias length must be between 4 and 12.' }, 400);
      }
      patch.default_alias_length = String(len);
    }
    if (body.custom_domain !== undefined) {
      const domainCheck = validateCustomDomain(body.custom_domain);
      if (!domainCheck.ok) return jsonResponse({ error: domainCheck.error }, 400);
      patch.custom_domain = domainCheck.value || '';
    }
    if (body.default_expiration_days !== undefined) {
      const days = Math.floor(Number(body.default_expiration_days));
      if (!Number.isFinite(days) || days < 0 || days > 3650) {
        return jsonResponse({ error: 'Default expiration days must be between 0 and 3650.' }, 400);
      }
      patch.default_expiration_days = String(days);
    }
    if (body.maintenance_mode !== undefined) {
      patch.maintenance_mode = Boolean(body.maintenance_mode) ? 'true' : 'false';
    }
    if (body.show_recent_links !== undefined) {
      patch.show_recent_links = Boolean(body.show_recent_links) ? 'true' : 'false';
    }
    if (body.analytics_retention_days !== undefined) {
      const retention = Math.floor(Number(body.analytics_retention_days));
      if (!Number.isFinite(retention) || retention < 7 || retention > 3650) {
        return jsonResponse({ error: 'Analytics retention must be between 7 and 3650 days.' }, 400);
      }
      patch.analytics_retention_days = String(retention);
    }

    await updateD1Settings(env.DB, patch);
    return jsonResponse(await getD1Settings(env.DB));
  }

  // GET /api/admin/sessions
  if (url.pathname === '/api/admin/sessions' && request.method === 'GET') {
    await env.DB.prepare(
      `DELETE FROM sessions WHERE expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
    ).run();
    const { results } = await env.DB.prepare(
      `SELECT id, user_agent_summary, created_at, expires_at
       FROM sessions
       WHERE admin_id = ?
       ORDER BY created_at DESC`
    )
      .bind(session.user.id)
      .all();

    return jsonResponse({
      sessions: (results || []).map((row) => ({
        id: Number(row.id),
        is_current: Number(row.id) === session.sessionId,
        user_agent_summary: row.user_agent_summary || 'Web session',
        created_at: String(row.created_at),
        expires_at: String(row.expires_at),
      })),
    });
  }

  // DELETE /api/admin/sessions/others
  if (url.pathname === '/api/admin/sessions/others' && request.method === 'DELETE') {
    const res = await env.DB.prepare('DELETE FROM sessions WHERE admin_id = ? AND id != ?')
      .bind(session.user.id, session.sessionId)
      .run();
    return jsonResponse({ ok: true, revoked: Number(res.meta?.changes) || 0 });
  }

  // POST /api/admin/change-password
  if (url.pathname === '/api/admin/change-password' && request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const currentPassword = typeof body?.current_password === 'string' ? body.current_password : '';
    const newPassword = typeof body?.new_password === 'string' ? body.new_password : '';
    if (!currentPassword) return jsonResponse({ error: 'Current password is required.' }, 400);

    const strengthCheck = validatePasswordStrength(newPassword);
    if (!strengthCheck.ok) return jsonResponse({ error: strengthCheck.error }, 400);

    const adminRow = await env.DB.prepare('SELECT id, password_hash FROM admins WHERE id = ?')
      .bind(session.user.id)
      .first();
    if (!adminRow) return jsonResponse({ error: 'Admin account not found.' }, 404);

    const matchesStored = await verifyPassword(currentPassword, adminRow.password_hash);
    if (!matchesStored) return jsonResponse({ error: 'Current password is incorrect.' }, 401);

    const newHash = await hashPassword(newPassword);
    await env.DB.prepare(
      `UPDATE admins SET password_hash = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    )
      .bind(newHash, adminRow.id)
      .run();
    await env.DB.prepare('DELETE FROM sessions WHERE admin_id = ? AND id != ?')
      .bind(adminRow.id, session.sessionId)
      .run();

    return jsonResponse({
      ok: true,
      message: 'Password updated and other active sessions revoked.',
    });
  }

  return jsonResponse({ error: 'Admin endpoint not found.' }, 404);
}
