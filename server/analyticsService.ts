import type { SqliteDb } from './db.ts';
import type { AnalyticsReport, BreakdownItem, DashboardStats, LinkRecord } from '../src/shared/types.ts';
import { buildShortUrl, isLinkExpired } from '../src/shared/validation.ts';

function toBreakdown(rows: Array<{ name: string; count: number }>, total: number): BreakdownItem[] {
  if (total <= 0) return [];
  return rows.map((row) => ({
    name: row.name || 'Unknown',
    count: Number(row.count) || 0,
    percentage: Math.round(((Number(row.count) || 0) / total) * 1000) / 10,
  }));
}

function formatDayLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const date = new Date(Date.UTC(y, m - 1, 1));
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function fillDailySeries(
  rows: Array<{ date: string; clicks: number }>,
  days: number
): Array<{ date: string; label: string; clicks: number }> {
  const map = new Map<string, number>();
  for (const r of rows) {
    map.set(r.date, Number(r.clicks) || 0);
  }
  const out: Array<{ date: string; label: string; clicks: number }> = [];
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

export function mapLinkRow(
  row: Record<string, unknown>,
  baseOrigin: string,
  customDomain: string
): LinkRecord {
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

export function computeDashboardStats(
  db: SqliteDb,
  baseOrigin: string,
  customDomain: string
): DashboardStats {
  const totals = db
    .prepare(
      `SELECT
        COUNT(*) as total_links,
        COALESCE(SUM(clicks), 0) as total_clicks,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active_links,
        SUM(CASE WHEN status = 'disabled' THEN 1 ELSE 0 END) as disabled_links,
        SUM(CASE WHEN expires_at IS NOT NULL AND expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now') THEN 1 ELSE 0 END) as expired_links
      FROM links`
    )
    .get() as Record<string, number>;

  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const cutoff7d = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const cutoff30d = new Date(now.getTime() - 30 * 86_400_000).toISOString();

  const clicksToday = Number(
    (db.prepare('SELECT COUNT(*) as c FROM click_events WHERE clicked_at >= ?').get(startOfToday) as { c: number }).c
  );
  const clicks7d = Number(
    (db.prepare('SELECT COUNT(*) as c FROM click_events WHERE clicked_at >= ?').get(cutoff7d) as { c: number }).c
  );
  const clicks30d = Number(
    (db.prepare('SELECT COUNT(*) as c FROM click_events WHERE clicked_at >= ?').get(cutoff30d) as { c: number }).c
  );

  const dailyRows = db
    .prepare(
      `SELECT substr(clicked_at, 1, 10) as date, COUNT(*) as clicks
       FROM click_events
       WHERE clicked_at >= ?
       GROUP BY substr(clicked_at, 1, 10)
       ORDER BY date ASC`
    )
    .all(cutoff30d) as Array<{ date: string; clicks: number }>;

  const topRows = db
    .prepare(
      `SELECT id, code, original_url, title, clicks, status
       FROM links
       ORDER BY clicks DESC, id DESC
       LIMIT 6`
    )
    .all() as Array<Record<string, unknown>>;

  return {
    total_links: Number(totals.total_links) || 0,
    total_clicks: Number(totals.total_clicks) || 0,
    active_links: Number(totals.active_links) || 0,
    disabled_links: Number(totals.disabled_links) || 0,
    expired_links: Number(totals.expired_links) || 0,
    clicks_today: clicksToday,
    clicks_7d: clicks7d,
    clicks_30d: clicks30d,
    daily_series: fillDailySeries(dailyRows, 30),
    top_links: topRows.map((r) => {
      const code = String(r.code);
      return {
        id: Number(r.id),
        code,
        short_url: buildShortUrl(code, baseOrigin, customDomain),
        original_url: String(r.original_url),
        title: r.title ? String(r.title) : '',
        clicks: Number(r.clicks) || 0,
        status: String(r.status) === 'disabled' ? 'disabled' : 'active',
      };
    }),
  };
}

export function computeAnalyticsReport(
  db: SqliteDb,
  params: {
    range: '7d' | '30d' | '90d' | 'all';
    linkId?: number;
    retentionDays: number;
  }
): AnalyticsReport {
  const { range, linkId, retentionDays } = params;
  const days = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 30;
  const cutoffIso =
    range === 'all' ? '1970-01-01T00:00:00.000Z' : new Date(Date.now() - days * 86_400_000).toISOString();

  const conditions: string[] = ['e.clicked_at >= ?'];
  const bindParams: Array<string | number> = [cutoffIso];

  if (typeof linkId === 'number' && Number.isInteger(linkId) && linkId > 0) {
    conditions.push('e.link_id = ?');
    bindParams.push(linkId);
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  const totalRow = db
    .prepare(`SELECT COUNT(*) as total FROM click_events e ${whereClause}`)
    .get(...bindParams) as { total: number };
  const totalClicks = Number(totalRow.total) || 0;

  const dailyRows = db
    .prepare(
      `SELECT substr(e.clicked_at, 1, 10) as date, COUNT(*) as clicks
       FROM click_events e ${whereClause}
       GROUP BY substr(e.clicked_at, 1, 10)
       ORDER BY date ASC`
    )
    .all(...bindParams) as Array<{ date: string; clicks: number }>;

  const monthlyRows = db
    .prepare(
      `SELECT substr(e.clicked_at, 1, 7) as month, COUNT(*) as clicks
       FROM click_events e ${whereClause}
       GROUP BY substr(e.clicked_at, 1, 7)
       ORDER BY month ASC`
    )
    .all(...bindParams) as Array<{ month: string; clicks: number }>;

  const queryBreakdown = (column: 'referrer' | 'browser' | 'operating_system' | 'device_type' | 'country') => {
    const rows = db
      .prepare(
        `SELECT e.${column} as name, COUNT(*) as count
         FROM click_events e ${whereClause}
         GROUP BY e.${column}
         ORDER BY count DESC, name ASC
         LIMIT 10`
      )
      .all(...bindParams) as Array<{ name: string; count: number }>;
    return toBreakdown(rows, totalClicks);
  };

  const recentEvents = db
    .prepare(
      `SELECT e.id, e.link_id, l.code, e.clicked_at, e.country, e.referrer, e.browser, e.operating_system, e.device_type
       FROM click_events e
       INNER JOIN links l ON l.id = e.link_id
       ${whereClause}
       ORDER BY e.clicked_at DESC, e.id DESC
       LIMIT 25`
    )
    .all(...bindParams) as Array<{
    id: number;
    link_id: number;
    code: string;
    clicked_at: string;
    country: string;
    referrer: string;
    browser: string;
    operating_system: string;
    device_type: string;
  }>;

  return {
    range,
    total_clicks: totalClicks,
    daily: range === 'all' ? dailyRows.map((d) => ({ date: d.date, label: formatDayLabel(d.date), clicks: Number(d.clicks) })) : fillDailySeries(dailyRows, days),
    monthly: monthlyRows.map((m) => ({
      month: m.month,
      label: formatMonthLabel(m.month),
      clicks: Number(m.clicks) || 0,
    })),
    referrers: queryBreakdown('referrer'),
    browsers: queryBreakdown('browser'),
    operating_systems: queryBreakdown('operating_system'),
    devices: queryBreakdown('device_type'),
    countries: queryBreakdown('country'),
    recent_events: recentEvents,
    retention_days: retentionDays,
  };
}
