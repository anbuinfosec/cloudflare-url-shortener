/**
 * AnbuSoft URL Shortener — Cloudflare Workers Entry Point
 * Uses Cloudflare D1 (`env.DB`), Web Crypto API, and static SPA assets (`env.ASSETS`).
 */
import { handlePublicRoutes } from './routes/public.js';
import { handleAuthRoutes } from './routes/auth.js';
import { handleAdminRoutes } from './routes/admin.js';
import { handleRedirect } from './routes/redirect.js';
import { jsonResponse } from './utils/response.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    try {
      if (pathname.startsWith('/api/')) {
        const publicRes = await handlePublicRoutes(request, env, url);
        if (publicRes) return publicRes;

        const authRes = await handleAuthRoutes(request, env, url);
        if (authRes) return authRes;

        const adminRes = await handleAdminRoutes(request, env, url);
        if (adminRes) return adminRes;

        return jsonResponse({ error: 'API endpoint not found.' }, 404);
      }

      const isAdminSpaRoute = pathname === '/admin' || pathname.startsWith('/admin/');
      const isSpaOrAsset =
        pathname === '/' ||
        isAdminSpaRoute ||
        pathname.startsWith('/assets/') ||
        pathname.includes('.');

      if (!isSpaOrAsset && request.method === 'GET') {
        const redirectRes = await handleRedirect(request, env, ctx, url);
        if (redirectRes) return redirectRes;
      }

      if (env.ASSETS) {
        const assetRes = isAdminSpaRoute
          ? await env.ASSETS.fetch(new Request(new URL('/', url), request))
          : await env.ASSETS.fetch(request);
        const contentType = assetRes.headers.get('Content-Type') || '';
        if (contentType.includes('text/html')) {
          const res = new Response(assetRes.body, assetRes);
          res.headers.set('Cache-Control', 'no-cache, must-revalidate');
          return res;
        }
        return assetRes;
      }
      return new Response('AnbuSoft URL Shortener Worker is running.', { status: 200 });
    } catch {
      return jsonResponse({ error: 'An unexpected server error occurred.' }, 500);
    }
  },
};
