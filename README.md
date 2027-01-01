<div align="center">
  <img src="./public/logo.svg" alt="AnbuSoft URL Shortener" width="240" />

  <h3>Fast, privacy-first URL shortener built for Cloudflare Workers &amp; D1</h3>

  <p>
    Custom aliases, PNG/SVG QR code exports, a full admin console, and privacy-safe click analytics — without ever storing visitor IP addresses.
  </p>

  <p>
    <a href="https://short.anbusoft.cv/">
      <img src="https://img.shields.io/badge/Live_Demo-short.anbusoft.cv-748FFF?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Live Demo" />
    </a>
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge&logo=opensourceinitiative&logoColor=white" alt="MIT License" />
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat-square&logo=cloudflareworkers&logoColor=white" alt="Cloudflare Workers" />
    <img src="https://img.shields.io/badge/Cloudflare_D1-F38020?style=flat-square&logo=cloudflare&logoColor=white" alt="Cloudflare D1" />
    <img src="https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind_CSS_4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
    <img src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
  </p>

  <p>
    <a href="https://short.anbusoft.cv/"><strong>Live Demo</strong></a>
    &nbsp;&middot;&nbsp;
    <a href="https://short.anbusoft.cv/admin"><strong>Admin Console</strong></a>
    &nbsp;&middot;&nbsp;
    <a href="#one-click-deploy-to-cloudflare"><strong>Deploy</strong></a>
    &nbsp;&middot;&nbsp;
    <a href="#rest-api-reference"><strong>API Docs</strong></a>
  </p>

  <p>
    <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/anbuinfosec/cloudflare-url-shortener">
      <img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare Workers" />
    </a>
  </p>

  <p>
    <img src="./public/og-preview.png" alt="AnbuSoft URL Shortener preview" width="840" />
  </p>
</div>

---

## Live Demo

Try it live at **[https://short.anbusoft.cv/](https://short.anbusoft.cv/)**.

---

## Features

- **Public Shortener Homepage** — Clean dark-first UI with URL validation, custom alias support, optional expiration dates, one-click copy, live QR code preview (PNG &amp; SVG downloads), and private per-user recent links stored in an `HttpOnly` session cookie.
- **Mobile-Ready Navigation Drawer** — Fully responsive layout with a slide-over drawer for Shortener, Features, Recent Links, API, and Admin Console on smaller screens, plus stacked link cards on mobile viewports.
- **Secure Admin Authentication** — PBKDF2-HMAC-SHA256 password hashing (Web Crypto API), SHA-256 hashed session tokens, `HttpOnly` / `Secure` / `SameSite` cookies, CSRF and Origin checks, login rate limiting, password rotation, active session revocation, and a one-time first-run setup flow.
- **Admin Dashboard** — Responsive sidebar covering **Overview**, **Links**, **Analytics**, **QR Codes**, **Settings**, **Security**, and **Logout**.
- **Privacy-First Analytics** — Daily and monthly click charts plus referrer hostname, browser, OS, device category, and country breakdowns powered by Cloudflare `request.cf.country`. **Raw IP addresses are never stored.**
- **Hardened Redirect Engine** — Parameterized D1/SQLite queries, HTTP 302/301 redirects, redirect-loop prevention, HTTP/HTTPS-only validation, and branded 404 / disabled / expired HTML pages.
- **Brand Assets &amp; Social SEO** — Built-in geometric SVG logo, favicon, Apple Touch Icon, Web App Manifest, 1200×630 OpenGraph / Twitter Card preview (`public/og-preview.png`), and Schema.org JSON-LD.

---

## Tech Stack

| Layer        | Technology                                              |
| ------------ | ------------------------------------------------------- |
| Runtime      | Cloudflare Workers (Edge) &amp; Node.js (local preview) |
| Database     | Cloudflare D1 (SQLite) with SQL migrations              |
| Frontend     | React 19, TypeScript, Tailwind CSS 4, Vite, Recharts    |
| Security     | Web Crypto PBKDF2-HMAC-SHA256, CSRF tokens, HttpOnly cookies |
| QR Export    | Client &amp; Server PNG / SVG QR code generation        |

---

## One-Click Deploy to Cloudflare

Click the button below to deploy directly to your Cloudflare account:

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/anbuinfosec/cloudflare-url-shortener)

After deploying, complete these two quick steps:

1. Apply database migrations to your D1 database (`cloudflare-url-shortener`).
2. Set your admin credentials as Worker secrets with `npx wrangler secret put ADMIN_USERNAME` and `npx wrangler secret put ADMIN_PASSWORD` (or visit `/admin` on first launch if left unset).

---

## Manual Cloudflare Workers + D1 Deployment

```bash
# 1. Install dependencies and build the frontend
npm install
npm run build

# 2. Authenticate with Cloudflare
npx wrangler login

# 3. Create a D1 database
npx wrangler d1 create cloudflare-url-shortener
```

Copy the returned `database_id` into `wrangler.toml`, then apply migrations, add secrets, and deploy:

```bash
# 4. Run D1 schema & index migrations
npx wrangler d1 migrations apply cloudflare-url-shortener --remote

# 5. Store your admin credentials securely as Worker secrets
npx wrangler secret put ADMIN_USERNAME
npx wrangler secret put ADMIN_PASSWORD

# 6. Deploy to Cloudflare Workers
npx wrangler deploy
```

### Custom Domain Routing

Uncomment the `routes` block in `wrangler.toml` and point it to your Cloudflare zone:

```toml
routes = [
  { pattern = "short.anbusoft.cv/*", zone_name = "anbusoft.cv" }
]
```

---

## Local Development

```bash
# Install dependencies
npm install

# Run typecheck and tests
npm run lint
npm test

# Start local Express + SQLite dev server (http://localhost:3000)
npm run dev
```

The local Express + `node:sqlite` server runs on `http://localhost:3000` and applies the exact same SQL migrations (`migrations/0001_initial_schema.sql` and `migrations/0002_analytics_indexes.sql`) used by Cloudflare D1.

You can also preview the Cloudflare Worker runtime locally with Wrangler:

```bash
npm run build
npx wrangler d1 migrations apply cloudflare-url-shortener --local
npx wrangler dev
```

If `ADMIN_PASSWORD` is unset locally, visit `/admin` to complete the one-time setup form. That endpoint locks itself permanently once the first admin account is created (or whenever `ADMIN_PASSWORD` is configured).

---

## Environment Variables &amp; Secrets

| Variable         | Type       | Required    | Description                                                              |
| ---------------- | ---------- | ----------- | ------------------------------------------------------------------------ |
| `ADMIN_USERNAME` | Secret     | Recommended | Admin username stored as a Worker secret (defaults to `admin` if unset). |
| `ADMIN_PASSWORD` | Secret     | Recommended | Provisions and authorizes the admin account in production.               |
| `PORT`           | Local only | No          | Local Express server port (defaults to `3000`).                          |
| `APP_URL`        | Local only | No          | Base URL for local preview (defaults to `http://localhost:3000`).        |
| `DATABASE_PATH`  | Local only | No          | Path for local SQLite preview DB (defaults to `./data/anbusoft.sqlite`). |

See [`.env.example`](./.env.example) and [`.dev.vars.example`](./.dev.vars.example) for templates. Never commit real secrets.

---

## REST API Reference

### Public Endpoints

| Method | Endpoint                        | Description                                                            |
| ------ | ------------------------------- | ---------------------------------------------------------------------- |
| `POST` | `/api/shorten`                  | Create a short URL (supports optional `alias`, `title`, `expires_at`). |
| `GET`  | `/api/links/:code`              | Fetch public link metadata and status.                                 |
| `GET`  | `/api/recent-links`             | List the current browser session's recent active links (via `HttpOnly` session cookie). |
| `GET`  | `/api/qr/:code?format=svg\|png` | Generate QR code image for an existing short link.                     |
| `GET`  | `/api/config`                   | Read public site configuration and branding settings.                  |
| `GET`  | `/api/health`                   | Service and database health check.                                     |

### Admin Endpoints (Authenticated Session + CSRF)

| Method           | Endpoint                     | Description                                                         |
| ---------------- | ---------------------------- | ------------------------------------------------------------------- |
| `POST`           | `/api/admin/login`           | Sign in and create a hashed session.                                |
| `POST`           | `/api/admin/logout`          | Destroy current session and clear cookie.                           |
| `GET`            | `/api/admin/me`              | Return current session, CSRF token, and setup status.               |
| `GET`            | `/api/admin/stats`           | Overview KPIs, daily click series, and top links.                   |
| `GET`            | `/api/admin/links`           | Paginated link list with search, status, date filter, and sorting.  |
| `POST`           | `/api/admin/links`           | Create a short link with redirect type and expiration options.      |
| `GET`            | `/api/admin/links/:id`       | Link details and individual 30-day analytics report.                |
| `PATCH`          | `/api/admin/links/:id`       | Update destination, alias, title, status, redirect type, or expiry. |
| `DELETE`         | `/api/admin/links/:id`       | Delete a short link and cascade-remove its click events.            |
| `GET`            | `/api/admin/analytics`       | Full analytics report (`range=7d\|30d\|90d\|all`).                  |
| `POST`           | `/api/admin/analytics/purge` | Purge click events older than the retention policy.                 |
| `GET` / `PATCH`  | `/api/admin/settings`        | Read or update site configuration.                                  |
| `POST`           | `/api/admin/change-password` | Change admin password and revoke other active sessions.             |
| `GET` / `DELETE` | `/api/admin/sessions`        | Inspect active sessions or revoke other sessions (`/others`).       |

---

## Project Structure

```text
cloudflare-url-shortener/
├── public/                     # SVG logo, favicon, Apple icon, manifest, OG preview PNG/SVG
├── migrations/
│   ├── 0001_initial_schema.sql # Core tables: admins, sessions, links, click_events, settings
│   └── 0002_analytics_indexes.sql
├── worker/                     # Production Cloudflare Workers + D1 source code
│   ├── index.js
│   ├── middleware/auth.js
│   ├── routes/ (public, auth, admin, redirect)
│   └── utils/ (crypto, response, validation)
├── server/                     # Local Express + node:sqlite runtime (same SQL schema)
├── server.ts
├── src/
│   ├── App.tsx
│   ├── components/             # Public homepage, mobile drawer, QR view, admin console
│   ├── lib/api.ts
│   └── shared/                 # Pure validation, user-agent, and Web Crypto helpers + unit tests
├── tests/api.test.ts           # End-to-end API integration tests
├── wrangler.toml
├── .dev.vars.example
├── .env.example
├── .gitignore
└── LICENSE
```

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](./LICENSE) file for details.

---

## Credits

- **Live Demo:** [short.anbusoft.cv](https://short.anbusoft.cv/)
- **Product:** AnbuSoft URL Shortener
- **Developer:** Mohammad Alamin
- **Organization:** AnbuSoft
- **Repository:** [github.com/anbuinfosec/cloudflare-url-shortener](https://github.com/anbuinfosec/cloudflare-url-shortener)
