import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppSettings, RedirectType } from '../src/shared/types.ts';

export type SqliteDb = DatabaseSync;

const DEFAULT_SETTINGS: AppSettings = {
  site_name: 'AnbuSoft URL Shortener',
  site_description: 'Fast, privacy-first link shortening and click analytics built by AnbuSoft.',
  default_redirect_type: 302,
  default_alias_length: 6,
  custom_domain: '',
  default_expiration_days: 0,
  maintenance_mode: false,
  show_recent_links: true,
  analytics_retention_days: 365,
};

/**
 * Opens the SQLite database (mirroring Cloudflare D1 schema), runs SQL migration files,
 * and optionally seeds initial demo links/events when the database is brand new.
 */
export function initDatabase(dbPath: string, seedDemoData = true): SqliteDb {
  if (dbPath !== ':memory:') {
    const resolved = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  if (fs.existsSync(migrationsDir)) {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      db.exec(sql);
    }
  }

  if (seedDemoData) {
    seedInitialDataIfEmpty(db);
  }

  return db;
}

/**
 * Deterministic initial seed so Analytics charts, Overview KPIs, QR Codes, and Recent Links
 * reflect real SQLite rows immediately on first launch. Skips if any link already exists.
 */
function seedInitialDataIfEmpty(db: SqliteDb): void {
  const existing = db.prepare('SELECT COUNT(*) as count FROM links').get() as { count: number };
  if (existing.count > 0) return;

  const now = Date.now();
  const dayMs = 86_400_000;
  const isoDaysAgo = (days: number, hour = 10, min = 15) => {
    const d = new Date(now - days * dayMs);
    d.setUTCHours(hour, min, 0, 0);
    return d.toISOString();
  };

  const seedLinks = [
    {
      code: 'docs',
      original_url: 'https://developers.cloudflare.com/d1/',
      title: 'Cloudflare D1 Documentation',
      description: 'Official SQLite database reference for Cloudflare Workers.',
      redirect_type: 302,
      status: 'active',
      created_at: isoDaysAgo(42, 9, 10),
      expires_at: null,
      target_clicks: 38,
    },
    {
      code: 'anbu-ui',
      original_url: 'https://anbusoft.example.com/design-system',
      title: 'AnbuSoft Design System',
      description: 'Internal component library and dark theme specification.',
      redirect_type: 301,
      status: 'active',
      created_at: isoDaysAgo(28, 14, 20),
      expires_at: null,
      target_clicks: 29,
    },
    {
      code: 'workers',
      original_url: 'https://developers.cloudflare.com/workers/',
      title: 'Workers Runtime Guide',
      description: 'Edge runtime quickstart and deployment documentation.',
      redirect_type: 302,
      status: 'active',
      created_at: isoDaysAgo(19, 11, 5),
      expires_at: null,
      target_clicks: 24,
    },
    {
      code: 'launch27',
      original_url: 'https://anbusoft.example.com/releases/2027-roadmap',
      title: '2027 Product Roadmap',
      description: 'Quarterly milestones and upcoming platform releases.',
      redirect_type: 302,
      status: 'active',
      created_at: isoDaysAgo(12, 16, 40),
      expires_at: new Date(now + 90 * dayMs).toISOString(),
      target_clicks: 19,
    },
    {
      code: 'status',
      original_url: 'https://www.cloudflarestatus.com/',
      title: 'Edge Network Status',
      description: 'Global service availability and incident updates.',
      redirect_type: 302,
      status: 'active',
      created_at: isoDaysAgo(8, 8, 30),
      expires_at: null,
      target_clicks: 14,
    },
    {
      code: 'legacy',
      original_url: 'https://anbusoft.example.com/archive/v1-migration',
      title: 'Legacy Migration Notice',
      description: 'Archived migration link kept disabled for reference.',
      redirect_type: 302,
      status: 'disabled',
      created_at: isoDaysAgo(55, 13, 0),
      expires_at: null,
      target_clicks: 11,
    },
    {
      code: 'promo26',
      original_url: 'https://anbusoft.example.com/campaigns/year-end-2026',
      title: 'Year-End Campaign Link',
      description: 'Expired promotional link demonstrating automatic expiry handling.',
      redirect_type: 302,
      status: 'active',
      created_at: isoDaysAgo(65, 9, 45),
      expires_at: isoDaysAgo(5, 23, 59),
      target_clicks: 9,
    },
  ];

  const insertLink = db.prepare(`
    INSERT INTO links (code, original_url, title, description, redirect_type, clicks, status, expires_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEvent = db.prepare(`
    INSERT INTO click_events (link_id, clicked_at, country, referrer, browser, operating_system, device_type)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const countries = ['BD', 'US', 'GB', 'IN', 'SG', 'DE', 'CA', 'AU'];
  const referrers = ['Direct', 'github.com', 'x.com', 'linkedin.com', 'google.com', 'dev.to'];
  const browsers = ['Chrome', 'Safari', 'Firefox', 'Edge', 'Opera'];
  const operatingSystems = ['Windows', 'macOS', 'Android', 'iOS', 'Linux'];
  const devices: Array<'Desktop' | 'Mobile' | 'Tablet'> = ['Desktop', 'Desktop', 'Mobile', 'Desktop', 'Mobile', 'Tablet'];

  db.exec('BEGIN TRANSACTION');
  try {
    seedLinks.forEach((link, linkIdx) => {
      const result = insertLink.run(
        link.code,
        link.original_url,
        link.title,
        link.description,
        link.redirect_type,
        link.target_clicks,
        link.status,
        link.expires_at,
        link.created_at,
        link.created_at
      );
      const linkId = Number(result.lastInsertRowid);

      for (let i = 0; i < link.target_clicks; i++) {
        // Spread events organically across last 30 days (with a cluster today and last 7 days)
        const daysAgo =
          i < 3 && link.status === 'active' && !link.expires_at
            ? 0
            : (i * 3 + linkIdx * 5) % 38;
        const hour = (8 + i * 3 + linkIdx) % 24;
        const minute = (i * 11 + linkIdx * 7) % 60;
        insertEvent.run(
          linkId,
          isoDaysAgo(daysAgo, hour, minute),
          countries[(i + linkIdx * 2) % countries.length],
          referrers[(i * 2 + linkIdx) % referrers.length],
          browsers[(i + linkIdx) % browsers.length],
          operatingSystems[(i * 3 + linkIdx) % operatingSystems.length],
          devices[(i + linkIdx) % devices.length]
        );
      }
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getSettings(db: SqliteDb): AppSettings {
  const rows = db.prepare('SELECT setting_key, setting_value FROM settings').all() as Array<{
    setting_key: string;
    setting_value: string;
  }>;

  const map = new Map<string, string>();
  for (const row of rows) {
    map.set(row.setting_key, row.setting_value);
  }

  const redirectNum = Number(map.get('default_redirect_type'));
  const redirectType: RedirectType = redirectNum === 301 ? 301 : 302;
  const aliasLen = Math.min(12, Math.max(4, Number(map.get('default_alias_length')) || 6));
  const expDays = Math.max(0, Math.min(3650, Number(map.get('default_expiration_days')) || 0));
  const retentionDays = Math.max(7, Math.min(3650, Number(map.get('analytics_retention_days')) || 365));

  return {
    site_name: map.get('site_name') || DEFAULT_SETTINGS.site_name,
    site_description: map.get('site_description') || DEFAULT_SETTINGS.site_description,
    default_redirect_type: redirectType,
    default_alias_length: aliasLen,
    custom_domain: map.get('custom_domain') || '',
    default_expiration_days: expDays,
    maintenance_mode: map.get('maintenance_mode') === 'true',
    show_recent_links: map.get('show_recent_links') !== 'false',
    analytics_retention_days: retentionDays,
  };
}

export function updateSettings(db: SqliteDb, patch: Record<string, string>): void {
  const stmt = db.prepare(`
    INSERT INTO settings (setting_key, setting_value, updated_at)
    VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    ON CONFLICT(setting_key) DO UPDATE SET
      setting_value = excluded.setting_value,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  `);
  db.exec('BEGIN TRANSACTION');
  try {
    for (const [key, value] of Object.entries(patch)) {
      stmt.run(key, value);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
