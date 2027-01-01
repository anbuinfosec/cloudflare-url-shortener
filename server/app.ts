import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import QRCode from "qrcode";
import {
  initDatabase,
  getSettings,
  updateSettings,
  type SqliteDb,
} from "./db.ts";
import { checkRateLimit } from "./rateLimit.ts";
import { renderStatusPage } from "./statusPages.ts";
import {
  computeAnalyticsReport,
  computeDashboardStats,
  mapLinkRow,
} from "./analyticsService.ts";
import {
  generateSecureToken,
  generateShortCode,
  hashPassword,
  sha256Hex,
  timingSafeEqualString,
  verifyPassword,
} from "../src/shared/crypto.ts";
import {
  isLinkExpired,
  parsePagination,
  parseRedirectType,
  RESERVED_CODES,
  sanitizeText,
  validateCustomAlias,
  validateCustomDomain,
  validateDestinationUrl,
  validateExpirationDate,
  validatePasswordStrength,
  validateUsername,
} from "../src/shared/validation.ts";
import {
  extractReferrerHost,
  normalizeCountry,
  parseUserAgent,
} from "../src/shared/userAgent.ts";
import type { AdminUser } from "../src/shared/types.ts";

const SESSION_COOKIE_NAME = "anbusoft_session";
const RECENT_LINKS_COOKIE_NAME = "anbusoft_recent_links";
const MAX_RECENT_LINKS = 6;
const SAFE_CODE_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function parseRecentCodes(cookieHeader: string | undefined): string[] {
  const cookies = parseCookies(cookieHeader);
  const raw = cookies[RECENT_LINKS_COOKIE_NAME];
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const code = part.trim();
    if (code && SAFE_CODE_RE.test(code) && !seen.has(code)) {
      seen.add(code);
      out.push(code);
      if (out.length >= MAX_RECENT_LINKS) break;
    }
  }
  return out;
}

function setRecentLinksCookie(req: Request, res: Response, codes: string[]): void {
  const proto =
    typeof req.headers["x-forwarded-proto"] === "string"
      ? req.headers["x-forwarded-proto"].split(",")[0].trim()
      : req.protocol;
  const secureFlag = proto === "https" ? " Secure;" : "";
  res.append(
    "Set-Cookie",
    `${RECENT_LINKS_COOKIE_NAME}=${encodeURIComponent(codes.join(","))}; Path=/; HttpOnly;${secureFlag} SameSite=Lax`,
  );
}

export interface CreateApiAppOptions {
  dbPath?: string;
  db?: SqliteDb;
  seedDemoData?: boolean;
  skipRateLimit?: boolean;
}

interface AuthenticatedRequest extends Request {
  adminUser?: AdminUser;
  sessionId?: number;
  sessionCsrf?: string;
  sessionToken?: string;
  authViaCookie?: boolean;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function extractSessionToken(req: Request): {
  token: string | null;
  viaCookie: boolean;
} {
  const authHeader = req.headers.authorization;
  if (
    typeof authHeader === "string" &&
    authHeader.toLowerCase().startsWith("bearer ")
  ) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function getRequestOrigin(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  const forwardedProto = req.headers["x-forwarded-proto"];
  const forwardedHost = req.headers["x-forwarded-host"];
  const host =
    typeof forwardedHost === "string" && forwardedHost.trim()
      ? forwardedHost.split(",")[0].trim()
      : req.headers.host;

  if (host) {
    const proto =
      typeof forwardedProto === "string" && forwardedProto.trim()
        ? forwardedProto.split(",")[0].trim()
        : req.protocol || "http";
    return `${proto}://${host}`;
  }
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
}

function getOwnHosts(req: Request, customDomain: string): string[] {
  const hosts: string[] = [];
  const origin = getRequestOrigin(req);
  if (origin) hosts.push(origin);
  if (req.headers.host) hosts.push(req.headers.host);
  if (typeof req.headers["x-forwarded-host"] === "string") {
    hosts.push(req.headers["x-forwarded-host"].split(",")[0].trim());
  }
  if (customDomain) hosts.push(customDomain);
  return hosts;
}

function setSessionCookie(res: Response, token: string): void {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`,
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`,
  );
}

function verifyOriginIfPresent(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== "string") return true;
  try {
    const parsedOrigin = new URL(originHeader);
    const expectedHost =
      (typeof req.headers["x-forwarded-host"] === "string" &&
        req.headers["x-forwarded-host"].split(",")[0].trim()) ||
      req.headers.host ||
      "";
    if (!expectedHost) return true;
    return parsedOrigin.host.toLowerCase() === expectedHost.toLowerCase();
  } catch {
    return false;
  }
}

function isSpaOrReservedPath(pathname: string): boolean {
  if (!pathname || pathname === "/") return true;
  if (
    pathname.startsWith("/api") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/assets") ||
    pathname.startsWith("/src/") ||
    pathname.startsWith("/@") ||
    pathname.startsWith("/node_modules")
  ) {
    return true;
  }
  const clean = pathname.replace(/^\/+/, "");
  if (clean.includes("/")) return true;
  if (clean.includes(".")) return true;
  if (RESERVED_CODES.has(clean.toLowerCase())) return true;
  return false;
}

export function createApiApp(options: CreateApiAppOptions = {}) {
  const dbPath =
    options.dbPath || process.env.DATABASE_PATH || "./data/anbusoft.sqlite";
  const db = options.db || initDatabase(dbPath, options.seedDemoData !== false);
  const app = express();

  app.set("trust proxy", 1);
  app.use(express.json({ limit: "64kb" }));

  // Baseline security headers (avoiding X-Frame-Options so AI Studio iframe preview works cleanly)
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    next();
  });

  const pruneExpiredSessions = () => {
    db.prepare(
      `DELETE FROM sessions WHERE expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    ).run();
  };

  const getAdminCount = () => {
    const row = db.prepare("SELECT COUNT(*) as c FROM admins").get() as {
      c: number;
    };
    return Number(row.c) || 0;
  };

  const isEnvAdminConfigured = () => {
    return Boolean(
      process.env.ADMIN_PASSWORD &&
      process.env.ADMIN_PASSWORD.trim().length > 0,
    );
  };

  const createSession = async (
    req: Request,
    res: Response,
    adminId: number,
  ) => {
    pruneExpiredSessions();
    const rawToken = generateSecureToken(32);
    const tokenHash = await sha256Hex(rawToken);
    const csrfToken = generateSecureToken(24);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    const ua = parseUserAgent(req.headers["user-agent"]);
    const uaSummary = `${ua.browser} on ${ua.operating_system} (${ua.device_type})`;

    db.prepare(
      `INSERT INTO sessions (admin_id, token_hash, csrf_token, user_agent_summary, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(adminId, tokenHash, csrfToken, uaSummary, expiresAt);

    setSessionCookie(res, rawToken);
    return { token: rawToken, csrfToken, expiresAt };
  };

  const resolveAuth = async (req: AuthenticatedRequest): Promise<boolean> => {
    const { token, viaCookie } = extractSessionToken(req);
    if (!token) return false;
    const tokenHash = await sha256Hex(token);
    const row = db
      .prepare(
        `SELECT s.id as session_id, s.csrf_token, s.expires_at,
                a.id as admin_id, a.username, a.created_at, a.updated_at
         FROM sessions s
         INNER JOIN admins a ON a.id = s.admin_id
         WHERE s.token_hash = ?`,
      )
      .get(tokenHash) as Record<string, unknown> | undefined;

    if (!row) return false;
    if (Date.parse(String(row.expires_at)) <= Date.now()) {
      db.prepare("DELETE FROM sessions WHERE id = ?").run(
        Number(row.session_id),
      );
      return false;
    }

    req.adminUser = {
      id: Number(row.admin_id),
      username: String(row.username),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    };
    req.sessionId = Number(row.session_id);
    req.sessionCsrf = String(row.csrf_token);
    req.sessionToken = token;
    req.authViaCookie = viaCookie;
    return true;
  };

  const requireAdmin = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    const ok = await resolveAuth(req);
    if (!ok || !req.adminUser) {
      res
        .status(401)
        .json({
          error: "Authentication required. Please sign in to continue.",
        });
      return;
    }
    const isMutation =
      req.method === "POST" ||
      req.method === "PATCH" ||
      req.method === "PUT" ||
      req.method === "DELETE";
    if (isMutation && req.authViaCookie) {
      if (!verifyOriginIfPresent(req)) {
        res.status(403).json({ error: "Origin mismatch rejected." });
        return;
      }
      const headerCsrf =
        typeof req.headers["x-csrf-token"] === "string"
          ? req.headers["x-csrf-token"]
          : "";
      const hasRequestedWith =
        req.headers["x-requested-with"] === "XMLHttpRequest";
      if (!headerCsrf && !hasRequestedWith) {
        res.status(403).json({ error: "Missing CSRF protection header." });
        return;
      }
      if (
        headerCsrf &&
        req.sessionCsrf &&
        !timingSafeEqualString(headerCsrf, req.sessionCsrf)
      ) {
        res
          .status(403)
          .json({ error: "Invalid CSRF token. Please refresh and try again." });
        return;
      }
    }
    next();
  };

  const insertShortLink = (params: {
    originalUrl: string;
    customAlias: string;
    title: string;
    description: string;
    redirectType: 301 | 302;
    expiresAt: string | null;
    defaultAliasLength: number;
    baseOrigin: string;
    customDomain: string;
  }) => {
    let code = params.customAlias;
    if (code) {
      const existing = db
        .prepare("SELECT id FROM links WHERE code = ?")
        .get(code);
      if (existing) {
        return {
          error: `The custom alias "${code}" is already taken.`,
          status: 409 as const,
        };
      }
    } else {
      let attempts = 0;
      while (attempts < 10) {
        const candidate = generateShortCode(params.defaultAliasLength);
        if (!RESERVED_CODES.has(candidate.toLowerCase())) {
          const existing = db
            .prepare("SELECT id FROM links WHERE code = ?")
            .get(candidate);
          if (!existing) {
            code = candidate;
            break;
          }
        }
        attempts++;
      }
      if (!code) {
        code = generateShortCode(params.defaultAliasLength + 2);
      }
    }

    const result = db
      .prepare(
        `INSERT INTO links (code, original_url, title, description, redirect_type, status, expires_at)
         VALUES (?, ?, ?, ?, ?, 'active', ?)`,
      )
      .run(
        code,
        params.originalUrl,
        params.title,
        params.description,
        params.redirectType,
        params.expiresAt,
      );

    const created = db
      .prepare("SELECT * FROM links WHERE id = ?")
      .get(Number(result.lastInsertRowid)) as Record<string, unknown>;
    return {
      link: mapLinkRow(created, params.baseOrigin, params.customDomain),
      status: 201 as const,
    };
  };

  // ==================== PUBLIC APIs ====================

  app.get("/api/health", (_req, res) => {
    const dbCheck = db.prepare("SELECT 1 as ok").get() as { ok: number };
    res.json({
      status: dbCheck.ok === 1 ? "ok" : "degraded",
      service: "cloudflare-url-shortener",
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/config", (_req, res) => {
    const settings = getSettings(db);
    res.json({
      site_name: settings.site_name,
      site_description: settings.site_description,
      custom_domain: settings.custom_domain,
      default_redirect_type: settings.default_redirect_type,
      default_alias_length: settings.default_alias_length,
      maintenance_mode: settings.maintenance_mode,
      show_recent_links: settings.show_recent_links,
    });
  });

  app.get("/api/recent-links", (req, res) => {
    const settings = getSettings(db);
    if (!settings.show_recent_links) {
      res.json({ enabled: false, links: [] });
      return;
    }
    const codes = parseRecentCodes(req.headers.cookie);
    if (codes.length === 0) {
      res.json({ enabled: true, links: [] });
      return;
    }
    const baseOrigin = getRequestOrigin(req);
    const placeholders = codes.map(() => "?").join(", ");
    const rows = db
      .prepare(
        `SELECT id, code, original_url, title, description, redirect_type, clicks, status, expires_at, created_at, updated_at
         FROM links
         WHERE code IN (${placeholders})
           AND status = 'active'
           AND (expires_at IS NULL OR expires_at = '' OR expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
      )
      .all(...codes) as Array<Record<string, unknown>>;

    const byCode = new Map(rows.map((row) => [String(row.code), row]));
    const ordered = codes
      .map((c) => byCode.get(c))
      .filter((r): r is Record<string, unknown> => Boolean(r))
      .map((row) => mapLinkRow(row, baseOrigin, settings.custom_domain));

    res.json({
      enabled: true,
      links: ordered,
    });
  });

  app.post("/api/shorten", async (req, res) => {
    if (!options.skipRateLimit) {
      const limit = await checkRateLimit(req, "shorten", 30, 60_000);
      if (!limit.allowed) {
        res.setHeader("Retry-After", String(limit.retryAfterSec));
        res.status(429).json({
          error: `Too many requests. Please wait ${limit.retryAfterSec} seconds and try again.`,
        });
        return;
      }
    }

    const settings = getSettings(db);
    if (settings.maintenance_mode) {
      res.status(503).json({
        error:
          "URL shortening is temporarily paused for maintenance. Please try again shortly.",
      });
      return;
    }

    const ownHosts = getOwnHosts(req, settings.custom_domain);
    const urlCheck = validateDestinationUrl(req.body?.url, ownHosts);
    if (!urlCheck.ok || !urlCheck.value) {
      res.status(400).json({ error: urlCheck.error });
      return;
    }

    const aliasCheck = validateCustomAlias(
      req.body?.alias ?? req.body?.custom_alias,
    );
    if (!aliasCheck.ok) {
      res.status(400).json({ error: aliasCheck.error });
      return;
    }

    let expiresAt: string | null = null;
    if (req.body?.expires_at) {
      const expCheck = validateExpirationDate(req.body.expires_at, true);
      if (!expCheck.ok) {
        res.status(400).json({ error: expCheck.error });
        return;
      }
      expiresAt = expCheck.value || null;
    } else if (settings.default_expiration_days > 0) {
      expiresAt = new Date(
        Date.now() + settings.default_expiration_days * 86_400_000,
      ).toISOString();
    }

    const outcome = insertShortLink({
      originalUrl: urlCheck.value,
      customAlias: aliasCheck.value || "",
      title: sanitizeText(req.body?.title, 120),
      description: sanitizeText(req.body?.description, 280),
      redirectType: settings.default_redirect_type,
      expiresAt,
      defaultAliasLength: settings.default_alias_length,
      baseOrigin: getRequestOrigin(req),
      customDomain: settings.custom_domain,
    });

    if ("error" in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    const prevCodes = parseRecentCodes(req.headers.cookie);
    const nextCodes = [
      outcome.link.code,
      ...prevCodes.filter((c) => c !== outcome.link.code),
    ].slice(0, MAX_RECENT_LINKS);
    setRecentLinksCookie(req, res, nextCodes);

    res.status(201).json({ link: outcome.link });
  });

  app.get("/api/links/:code", (req, res) => {
    const code = String(req.params.code || "").trim();
    if (!code || code.length > 64) {
      res.status(400).json({ error: "Invalid short code." });
      return;
    }
    const settings = getSettings(db);
    const row = db
      .prepare(
        `SELECT id, code, original_url, title, description, redirect_type, clicks, status, expires_at, created_at, updated_at
         FROM links WHERE code = ?`,
      )
      .get(code) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: "Short link not found." });
      return;
    }
    res.json({
      link: mapLinkRow(row, getRequestOrigin(req), settings.custom_domain),
    });
  });

  app.get("/api/qr/:code", async (req, res) => {
    const code = String(req.params.code || "").trim();
    const format = req.query.format === "svg" ? "svg" : "png";
    const settings = getSettings(db);
    const row = db
      .prepare("SELECT code FROM links WHERE code = ?")
      .get(code) as { code: string } | undefined;
    if (!row) {
      res.status(404).json({ error: "Short link not found." });
      return;
    }

    const baseOrigin = getRequestOrigin(req);
    const targetUrl = settings.custom_domain
      ? `${settings.custom_domain.replace(/\/+$/, "")}/${encodeURIComponent(row.code)}`
      : `${baseOrigin}/${encodeURIComponent(row.code)}`;

    try {
      if (format === "svg") {
        const svg = await QRCode.toString(targetUrl, {
          type: "svg",
          width: 360,
          margin: 2,
          color: { dark: "#080D18", light: "#FFFFFF" },
        });
        res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          `inline; filename="anbusoft-${row.code}.svg"`,
        );
        res.send(svg);
        return;
      }

      const buffer = await QRCode.toBuffer(targetUrl, {
        type: "png",
        width: 512,
        margin: 2,
        color: { dark: "#080D18", light: "#FFFFFF" },
      });
      res.setHeader("Content-Type", "image/png");
      res.setHeader(
        "Content-Disposition",
        `inline; filename="anbusoft-${row.code}.png"`,
      );
      res.send(buffer);
    } catch {
      res.status(500).json({ error: "Failed to generate QR code." });
    }
  });

  // ==================== ADMIN AUTH APIs ====================

  app.get("/api/admin/me", async (req: AuthenticatedRequest, res) => {
    const adminCount = getAdminCount();
    const envConfigured = isEnvAdminConfigured();
    const authenticated = await resolveAuth(req);

    let activeSessions = 0;
    if (authenticated && req.adminUser) {
      pruneExpiredSessions();
      activeSessions = Number(
        (
          db
            .prepare("SELECT COUNT(*) as c FROM sessions WHERE admin_id = ?")
            .get(req.adminUser.id) as { c: number }
        ).c,
      );
    }

    res.json({
      authenticated,
      setup_required: adminCount === 0 && !envConfigured,
      env_admin_configured: envConfigured,
      user: authenticated ? req.adminUser : null,
      csrf_token: authenticated ? req.sessionCsrf : null,
      active_sessions_count: activeSessions,
    });
  });

  app.post("/api/admin/setup", async (req, res) => {
    if (!options.skipRateLimit) {
      const limit = await checkRateLimit(req, "admin-setup", 10, 60_000);
      if (!limit.allowed) {
        res
          .status(429)
          .json({ error: "Too many setup attempts. Please wait a minute." });
        return;
      }
    }

    if (isEnvAdminConfigured()) {
      res.status(403).json({
        error:
          "Admin credentials are managed via environment variables. Please sign in directly.",
      });
      return;
    }

    if (getAdminCount() > 0) {
      res
        .status(409)
        .json({
          error: "Admin account has already been configured. Please sign in.",
        });
      return;
    }

    const userCheck = validateUsername(req.body?.username || "admin");
    if (!userCheck.ok || !userCheck.value) {
      res.status(400).json({ error: userCheck.error });
      return;
    }

    const passCheck = validatePasswordStrength(req.body?.password);
    if (!passCheck.ok || !passCheck.value) {
      res.status(400).json({ error: passCheck.error });
      return;
    }

    const passwordHash = await hashPassword(passCheck.value);
    const result = db
      .prepare("INSERT INTO admins (username, password_hash) VALUES (?, ?)")
      .run(userCheck.value, passwordHash);

    const adminId = Number(result.lastInsertRowid);
    const adminRow = db
      .prepare(
        "SELECT id, username, created_at, updated_at FROM admins WHERE id = ?",
      )
      .get(adminId) as unknown as AdminUser;

    const session = await createSession(req, res, adminId);

    res.status(201).json({
      authenticated: true,
      user: adminRow,
      csrf_token: session.csrfToken,
      session_token: session.token,
    });
  });

  app.post("/api/admin/login", async (req, res) => {
    if (!options.skipRateLimit) {
      const limit = await checkRateLimit(req, "admin-login", 10, 60_000);
      if (!limit.allowed) {
        res.setHeader("Retry-After", String(limit.retryAfterSec));
        res.status(429).json({
          error: `Too many login attempts. Try again in ${limit.retryAfterSec} seconds.`,
        });
        return;
      }
    }

    const username =
      typeof req.body?.username === "string" ? req.body.username.trim() : "";
    const password =
      typeof req.body?.password === "string" ? req.body.password : "";
    if (!username || !password) {
      res.status(400).json({ error: "Username and password are required." });
      return;
    }

    const envPassword = process.env.ADMIN_PASSWORD?.trim() || "";
    const envUsername = (process.env.ADMIN_USERNAME || "admin").trim();

    let adminRow = db
      .prepare(
        "SELECT id, username, password_hash, created_at, updated_at FROM admins WHERE username = ?",
      )
      .get(username) as
      | {
          id: number;
          username: string;
          password_hash: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    let valid = false;

    if (envPassword && username.toLowerCase() === envUsername.toLowerCase()) {
      // Configured environment passcode always takes precedence for the env admin user
      if (timingSafeEqualString(password, envPassword)) {
        valid = true;
        if (!adminRow) {
          const hashed = await hashPassword(envPassword);
          const inserted = db
            .prepare(
              "INSERT INTO admins (username, password_hash) VALUES (?, ?)",
            )
            .run(envUsername, hashed);
          adminRow = db
            .prepare(
              "SELECT id, username, password_hash, created_at, updated_at FROM admins WHERE id = ?",
            )
            .get(Number(inserted.lastInsertRowid)) as typeof adminRow;
        }
      }
    }

    if (!valid && adminRow) {
      valid = await verifyPassword(password, adminRow.password_hash);
    }

    if (!valid || !adminRow) {
      res.status(401).json({ error: "Invalid username or password." });
      return;
    }

    const session = await createSession(req, res, adminRow.id);
    res.json({
      authenticated: true,
      user: {
        id: adminRow.id,
        username: adminRow.username,
        created_at: adminRow.created_at,
        updated_at: adminRow.updated_at,
      },
      csrf_token: session.csrfToken,
      session_token: session.token,
    });
  });

  app.post("/api/admin/logout", async (req: AuthenticatedRequest, res) => {
    const { token } = extractSessionToken(req);
    if (token) {
      const tokenHash = await sha256Hex(token);
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // ==================== PROTECTED ADMIN APIs ====================

  app.get("/api/admin/stats", requireAdmin, (req, res) => {
    const settings = getSettings(db);
    const stats = computeDashboardStats(
      db,
      getRequestOrigin(req),
      settings.custom_domain,
    );
    res.json(stats);
  });

  app.get("/api/admin/links", requireAdmin, (req, res) => {
    const settings = getSettings(db);
    const { page, limit, offset } = parsePagination(
      req.query.page,
      req.query.limit,
      100,
    );
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    const statusFilter =
      typeof req.query.status === "string" ? req.query.status.trim() : "all";
    const createdFrom =
      typeof req.query.created_from === "string"
        ? req.query.created_from.trim()
        : "";
    const createdTo =
      typeof req.query.created_to === "string"
        ? req.query.created_to.trim()
        : "";
    const sortBy =
      typeof req.query.sort === "string" ? req.query.sort : "created_desc";

    const where: string[] = [];
    const params: Array<string | number> = [];

    if (search) {
      where.push("(code LIKE ? OR original_url LIKE ? OR title LIKE ?)");
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
    }

    if (statusFilter === "active") {
      where.push(
        `status = 'active' AND (expires_at IS NULL OR expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
      );
    } else if (statusFilter === "disabled") {
      where.push(`status = 'disabled'`);
    } else if (statusFilter === "expired") {
      where.push(
        `expires_at IS NOT NULL AND expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      );
    }

    if (createdFrom && !Number.isNaN(Date.parse(createdFrom))) {
      where.push("created_at >= ?");
      params.push(new Date(createdFrom).toISOString());
    }

    if (createdTo && !Number.isNaN(Date.parse(createdTo))) {
      const endDate = new Date(createdTo);
      if (createdTo.length === 10) {
        endDate.setUTCHours(23, 59, 59, 999);
      }
      where.push("created_at <= ?");
      params.push(endDate.toISOString());
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    let orderSql = "ORDER BY created_at DESC, id DESC";
    switch (sortBy) {
      case "clicks_desc":
        orderSql = "ORDER BY clicks DESC, id DESC";
        break;
      case "clicks_asc":
        orderSql = "ORDER BY clicks ASC, id ASC";
        break;
      case "created_asc":
        orderSql = "ORDER BY created_at ASC, id ASC";
        break;
      case "code_asc":
        orderSql = "ORDER BY code ASC";
        break;
    }

    const totalRow = db
      .prepare(`SELECT COUNT(*) as total FROM links ${whereSql}`)
      .get(...params) as { total: number };
    const total = Number(totalRow.total) || 0;

    const rows = db
      .prepare(`SELECT * FROM links ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as Array<Record<string, unknown>>;

    const baseOrigin = getRequestOrigin(req);
    res.json({
      items: rows.map((r) => mapLinkRow(r, baseOrigin, settings.custom_domain)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  });

  app.post("/api/admin/links", requireAdmin, (req, res) => {
    const settings = getSettings(db);
    const urlCheck = validateDestinationUrl(
      req.body?.original_url ?? req.body?.url,
      getOwnHosts(req, settings.custom_domain),
    );
    if (!urlCheck.ok || !urlCheck.value) {
      res.status(400).json({ error: urlCheck.error });
      return;
    }

    const aliasCheck = validateCustomAlias(req.body?.code ?? req.body?.alias);
    if (!aliasCheck.ok) {
      res.status(400).json({ error: aliasCheck.error });
      return;
    }

    const expCheck = validateExpirationDate(req.body?.expires_at, false);
    if (!expCheck.ok) {
      res.status(400).json({ error: expCheck.error });
      return;
    }

    const redirectType = parseRedirectType(
      req.body?.redirect_type,
      settings.default_redirect_type,
    );

    const outcome = insertShortLink({
      originalUrl: urlCheck.value,
      customAlias: aliasCheck.value || "",
      title: sanitizeText(req.body?.title, 120),
      description: sanitizeText(req.body?.description, 280),
      redirectType,
      expiresAt: expCheck.value || null,
      defaultAliasLength: settings.default_alias_length,
      baseOrigin: getRequestOrigin(req),
      customDomain: settings.custom_domain,
    });

    if ("error" in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.status(201).json({ link: outcome.link });
  });

  app.get("/api/admin/links/:id", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid link ID." });
      return;
    }
    const row = db.prepare("SELECT * FROM links WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: "Link not found." });
      return;
    }
    const settings = getSettings(db);
    const analytics = computeAnalyticsReport(db, {
      range: "30d",
      linkId: id,
      retentionDays: settings.analytics_retention_days,
    });
    res.json({
      link: mapLinkRow(row, getRequestOrigin(req), settings.custom_domain),
      analytics,
    });
  });

  app.patch("/api/admin/links/:id", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid link ID." });
      return;
    }

    const existing = db.prepare("SELECT * FROM links WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: "Link not found." });
      return;
    }

    const settings = getSettings(db);
    let nextCode = String(existing.code);
    let nextUrl = String(existing.original_url);
    let nextTitle = existing.title ? String(existing.title) : "";
    let nextDescription = existing.description
      ? String(existing.description)
      : "";
    let nextRedirectType: 301 | 302 =
      Number(existing.redirect_type) === 301 ? 301 : 302;
    let nextStatus: "active" | "disabled" =
      String(existing.status) === "disabled" ? "disabled" : "active";
    let nextExpiresAt: string | null = existing.expires_at
      ? String(existing.expires_at)
      : null;

    if (req.body?.code !== undefined) {
      const aliasCheck = validateCustomAlias(req.body.code);
      if (!aliasCheck.ok || !aliasCheck.value) {
        res
          .status(400)
          .json({ error: aliasCheck.error || "Alias cannot be empty." });
        return;
      }
      if (aliasCheck.value !== nextCode) {
        const conflict = db
          .prepare("SELECT id FROM links WHERE code = ? AND id != ?")
          .get(aliasCheck.value, id);
        if (conflict) {
          res
            .status(409)
            .json({
              error: `The alias "${aliasCheck.value}" is already in use.`,
            });
          return;
        }
        nextCode = aliasCheck.value;
      }
    }

    if (req.body?.original_url !== undefined) {
      const urlCheck = validateDestinationUrl(
        req.body.original_url,
        getOwnHosts(req, settings.custom_domain),
      );
      if (!urlCheck.ok || !urlCheck.value) {
        res.status(400).json({ error: urlCheck.error });
        return;
      }
      nextUrl = urlCheck.value;
    }

    if (req.body?.title !== undefined) {
      nextTitle = sanitizeText(req.body.title, 120);
    }

    if (req.body?.description !== undefined) {
      nextDescription = sanitizeText(req.body.description, 280);
    }

    if (req.body?.redirect_type !== undefined) {
      nextRedirectType = parseRedirectType(
        req.body.redirect_type,
        nextRedirectType,
      );
    }

    if (req.body?.status !== undefined) {
      if (req.body.status !== "active" && req.body.status !== "disabled") {
        res
          .status(400)
          .json({ error: 'Status must be "active" or "disabled".' });
        return;
      }
      nextStatus = req.body.status;
    }

    if (req.body?.expires_at !== undefined) {
      const expCheck = validateExpirationDate(req.body.expires_at, false);
      if (!expCheck.ok) {
        res.status(400).json({ error: expCheck.error });
        return;
      }
      nextExpiresAt = expCheck.value || null;
    }

    db.prepare(
      `UPDATE links
       SET code = ?, original_url = ?, title = ?, description = ?, redirect_type = ?, status = ?, expires_at = ?,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`,
    ).run(
      nextCode,
      nextUrl,
      nextTitle,
      nextDescription,
      nextRedirectType,
      nextStatus,
      nextExpiresAt,
      id,
    );

    const updated = db
      .prepare("SELECT * FROM links WHERE id = ?")
      .get(id) as Record<string, unknown>;
    res.json({
      link: mapLinkRow(updated, getRequestOrigin(req), settings.custom_domain),
    });
  });

  app.delete("/api/admin/links/:id", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid link ID." });
      return;
    }
    const existing = db.prepare("SELECT id FROM links WHERE id = ?").get(id);
    if (!existing) {
      res.status(404).json({ error: "Link not found." });
      return;
    }
    db.prepare("DELETE FROM links WHERE id = ?").run(id);
    res.json({ ok: true, id });
  });

  app.get("/api/admin/analytics", requireAdmin, (req, res) => {
    const settings = getSettings(db);
    const rawRange = String(req.query.range || "30d");
    const range: "7d" | "30d" | "90d" | "all" =
      rawRange === "7d" ||
      rawRange === "30d" ||
      rawRange === "90d" ||
      rawRange === "all"
        ? rawRange
        : "30d";
    const linkId = req.query.linkId ? Number(req.query.linkId) : undefined;
    const report = computeAnalyticsReport(db, {
      range,
      linkId:
        linkId && Number.isInteger(linkId) && linkId > 0 ? linkId : undefined,
      retentionDays: settings.analytics_retention_days,
    });
    res.json(report);
  });

  app.post("/api/admin/analytics/purge", requireAdmin, (req, res) => {
    const settings = getSettings(db);
    const daysRaw =
      req.body?.days !== undefined
        ? Number(req.body.days)
        : settings.analytics_retention_days;
    const retentionDays = Math.max(
      7,
      Math.min(3650, Math.floor(daysRaw) || settings.analytics_retention_days),
    );
    const cutoff = new Date(
      Date.now() - retentionDays * 86_400_000,
    ).toISOString();
    const result = db
      .prepare("DELETE FROM click_events WHERE clicked_at < ?")
      .run(cutoff);
    res.json({
      ok: true,
      deleted_events: Number(result.changes) || 0,
      retention_days: retentionDays,
    });
  });

  app.get("/api/admin/settings", requireAdmin, (_req, res) => {
    res.json(getSettings(db));
  });

  app.patch("/api/admin/settings", requireAdmin, (req, res) => {
    const patch: Record<string, string> = {};

    if (req.body?.site_name !== undefined) {
      const name = sanitizeText(req.body.site_name, 80);
      if (!name) {
        res.status(400).json({ error: "Website name cannot be empty." });
        return;
      }
      patch.site_name = name;
    }

    if (req.body?.site_description !== undefined) {
      patch.site_description = sanitizeText(req.body.site_description, 240);
    }

    if (req.body?.default_redirect_type !== undefined) {
      const rt = Number(req.body.default_redirect_type);
      if (rt !== 301 && rt !== 302) {
        res
          .status(400)
          .json({ error: "Default redirect type must be 301 or 302." });
        return;
      }
      patch.default_redirect_type = String(rt);
    }

    if (req.body?.default_alias_length !== undefined) {
      const len = Math.floor(Number(req.body.default_alias_length));
      if (!Number.isFinite(len) || len < 4 || len > 12) {
        res
          .status(400)
          .json({ error: "Default alias length must be between 4 and 12." });
        return;
      }
      patch.default_alias_length = String(len);
    }

    if (req.body?.custom_domain !== undefined) {
      const domainCheck = validateCustomDomain(req.body.custom_domain);
      if (!domainCheck.ok) {
        res.status(400).json({ error: domainCheck.error });
        return;
      }
      patch.custom_domain = domainCheck.value || "";
    }

    if (req.body?.default_expiration_days !== undefined) {
      const days = Math.floor(Number(req.body.default_expiration_days));
      if (!Number.isFinite(days) || days < 0 || days > 3650) {
        res
          .status(400)
          .json({
            error: "Default expiration days must be between 0 and 3650.",
          });
        return;
      }
      patch.default_expiration_days = String(days);
    }

    if (req.body?.maintenance_mode !== undefined) {
      patch.maintenance_mode = Boolean(req.body.maintenance_mode)
        ? "true"
        : "false";
    }

    if (req.body?.show_recent_links !== undefined) {
      patch.show_recent_links = Boolean(req.body.show_recent_links)
        ? "true"
        : "false";
    }

    if (req.body?.analytics_retention_days !== undefined) {
      const retention = Math.floor(Number(req.body.analytics_retention_days));
      if (!Number.isFinite(retention) || retention < 7 || retention > 3650) {
        res
          .status(400)
          .json({
            error: "Analytics retention must be between 7 and 3650 days.",
          });
        return;
      }
      patch.analytics_retention_days = String(retention);
    }

    if (Object.keys(patch).length > 0) {
      updateSettings(db, patch);
    }

    res.json(getSettings(db));
  });

  app.get(
    "/api/admin/sessions",
    requireAdmin,
    (req: AuthenticatedRequest, res) => {
      pruneExpiredSessions();
      const rows = db
        .prepare(
          `SELECT id, user_agent_summary, created_at, expires_at
         FROM sessions
         WHERE admin_id = ?
         ORDER BY created_at DESC`,
        )
        .all(req.adminUser!.id) as Array<{
        id: number;
        user_agent_summary: string | null;
        created_at: string;
        expires_at: string;
      }>;

      res.json({
        sessions: rows.map((row) => ({
          id: Number(row.id),
          is_current: Number(row.id) === req.sessionId,
          user_agent_summary: row.user_agent_summary || "Web session",
          created_at: row.created_at,
          expires_at: row.expires_at,
        })),
      });
    },
  );

  app.delete(
    "/api/admin/sessions/others",
    requireAdmin,
    (req: AuthenticatedRequest, res) => {
      const result = db
        .prepare("DELETE FROM sessions WHERE admin_id = ? AND id != ?")
        .run(req.adminUser!.id, req.sessionId!);
      res.json({ ok: true, revoked: Number(result.changes) || 0 });
    },
  );

  app.post(
    "/api/admin/change-password",
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      const currentPassword =
        typeof req.body?.current_password === "string"
          ? req.body.current_password
          : "";
      const newPassword =
        typeof req.body?.new_password === "string" ? req.body.new_password : "";

      if (!currentPassword) {
        res.status(400).json({ error: "Current password is required." });
        return;
      }

      const strengthCheck = validatePasswordStrength(newPassword);
      if (!strengthCheck.ok) {
        res.status(400).json({ error: strengthCheck.error });
        return;
      }

      const adminRow = db
        .prepare("SELECT id, password_hash FROM admins WHERE id = ?")
        .get(req.adminUser!.id) as
        | { id: number; password_hash: string }
        | undefined;

      if (!adminRow) {
        res.status(404).json({ error: "Admin account not found." });
        return;
      }

      const matchesStored = await verifyPassword(
        currentPassword,
        adminRow.password_hash,
      );
      if (!matchesStored) {
        res.status(401).json({ error: "Current password is incorrect." });
        return;
      }

      const newHash = await hashPassword(newPassword);
      db.prepare(
        `UPDATE admins SET password_hash = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
      ).run(newHash, adminRow.id);

      // Revoke all other sessions for security
      db.prepare("DELETE FROM sessions WHERE admin_id = ? AND id != ?").run(
        adminRow.id,
        req.sessionId!,
      );

      res.json({
        ok: true,
        message: "Password updated and other active sessions revoked.",
      });
    },
  );

  // Return JSON 404 for unknown API paths
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  // ==================== REDIRECT ENGINE ====================

  app.get("/:code", (req, res, next) => {
    if (isSpaOrReservedPath(req.path)) {
      next();
      return;
    }

    const code = String(req.params.code || "").trim();
    if (!code || code.length > 64) {
      next();
      return;
    }

    const settings = getSettings(db);
    const link = db
      .prepare(
        `SELECT id, code, original_url, redirect_type, status, expires_at
         FROM links WHERE code = ?`,
      )
      .get(code) as
      | {
          id: number;
          code: string;
          original_url: string;
          redirect_type: number;
          status: string;
          expires_at: string | null;
        }
      | undefined;

    if (!link) {
      res.status(404).send(
        renderStatusPage({
          statusCode: 404,
          title: "Short link not found",
          message:
            "This short link does not exist or may have been removed by an administrator.",
          siteName: settings.site_name,
          detail: `/${code}`,
        }),
      );
      return;
    }

    if (link.status === "disabled") {
      res.status(410).send(
        renderStatusPage({
          statusCode: 410,
          title: "This link is disabled",
          message: "The administrator has temporarily paused this short URL.",
          siteName: settings.site_name,
          detail: `/${link.code}`,
        }),
      );
      return;
    }

    if (isLinkExpired(link.expires_at)) {
      res.status(410).send(
        renderStatusPage({
          statusCode: 410,
          title: "This link has expired",
          message: "The expiration date for this short link has passed.",
          siteName: settings.site_name,
          detail: `/${link.code}`,
        }),
      );
      return;
    }

    // Re-validate destination right before redirecting (defense in depth against open redirects / loops)
    const destCheck = validateDestinationUrl(
      link.original_url,
      getOwnHosts(req, settings.custom_domain),
    );
    if (!destCheck.ok || !destCheck.value) {
      res.status(400).send(
        renderStatusPage({
          statusCode: 400,
          title: "Unsafe destination blocked",
          message:
            "This destination URL failed security validation and cannot be redirected.",
          siteName: settings.site_name,
          detail: `/${link.code}`,
        }),
      );
      return;
    }

    // Record privacy-safe click event (NEVER storing raw IP addresses)
    const uaInfo = parseUserAgent(req.headers["user-agent"]);
    const referrerHost = extractReferrerHost(
      typeof req.headers.referer === "string" ? req.headers.referer : undefined,
      getOwnHosts(req, settings.custom_domain),
    );
    const countryHeader =
      typeof req.headers["cf-ipcountry"] === "string"
        ? req.headers["cf-ipcountry"]
        : typeof req.headers["x-country-code"] === "string"
          ? req.headers["x-country-code"]
          : "";
    const country = normalizeCountry(countryHeader);

    try {
      db.prepare("UPDATE links SET clicks = clicks + 1 WHERE id = ?").run(
        link.id,
      );
      db.prepare(
        `INSERT INTO click_events (link_id, country, referrer, browser, operating_system, device_type)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        link.id,
        country,
        referrerHost,
        uaInfo.browser,
        uaInfo.operating_system,
        uaInfo.device_type,
      );
    } catch {
      // Never block redirect if telemetry insert encounters an unexpected transient issue
    }

    const statusCode = link.redirect_type === 301 ? 301 : 302;
    res.setHeader(
      "Cache-Control",
      statusCode === 301 ? "public, max-age=300" : "no-store",
    );
    res.redirect(statusCode, destCheck.value);
  });

  // Centralized error handler (never leaks stack traces to clients)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && "status" in err) {
      res.status(400).json({ error: "Malformed JSON request body." });
      return;
    }
    res.status(500).json({ error: "An unexpected server error occurred." });
  });

  return { app, db };
}
