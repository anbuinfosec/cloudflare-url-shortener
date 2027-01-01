import { htmlResponse, renderStatusHtml } from '../utils/response.js';
import { classifyUserAgent, getD1Settings, validateUrl } from '../utils/validation.js';

export async function handleRedirect(request, env, ctx, url) {
  const code = decodeURIComponent(url.pathname.slice(1));
  if (!code || code.includes('/')) return null;

  const settings = await getD1Settings(env.DB);
  const link = await env.DB.prepare(
    'SELECT id, code, original_url, redirect_type, status, expires_at FROM links WHERE code = ?'
  ).bind(code).first();

  if (!link) {
    return htmlResponse(
      renderStatusHtml({
        statusCode: 404,
        title: 'Short link not found',
        message: 'This short link does not exist or has been removed.',
        siteName: settings.site_name,
        detail: `/${code}`,
      }),
      404
    );
  }

  if (link.status === 'disabled') {
    return htmlResponse(
      renderStatusHtml({
        statusCode: 410,
        title: 'Link disabled',
        message: 'This short link has been paused by an administrator.',
        siteName: settings.site_name,
        detail: `/${link.code}`,
      }),
      410
    );
  }

  if (link.expires_at && Date.parse(link.expires_at) <= Date.now()) {
    return htmlResponse(
      renderStatusHtml({
        statusCode: 410,
        title: 'Link expired',
        message: 'The expiration date for this short link has passed.',
        siteName: settings.site_name,
        detail: `/${link.code}`,
      }),
      410
    );
  }

  const check = validateUrl(link.original_url, url.host);
  if (!check.ok) {
    return htmlResponse(
      renderStatusHtml({
        statusCode: 400,
        title: 'Blocked destination',
        message: 'This destination URL failed validation.',
        siteName: settings.site_name,
        detail: `/${link.code}`,
      }),
      400
    );
  }

  // Track click asynchronously without storing raw IP addresses
  const ua = classifyUserAgent(request.headers.get('User-Agent'));
  const country = request.cf?.country || 'Unknown';
  let referrer = 'Direct';
  try {
    const ref = request.headers.get('Referer');
    if (ref) referrer = new URL(ref).hostname.replace(/^www\./, '') || 'Direct';
  } catch {
    referrer = 'Direct';
  }

  const recordClick = async () => {
    await env.DB.batch([
      env.DB.prepare('UPDATE links SET clicks = clicks + 1 WHERE id = ?').bind(link.id),
      env.DB.prepare(
        `INSERT INTO click_events (link_id, country, referrer, browser, operating_system, device_type)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(link.id, country, referrer, ua.browser, ua.operating_system, ua.device_type),
    ]);
  };

  if (ctx?.waitUntil) ctx.waitUntil(recordClick());
  else await recordClick();

  return Response.redirect(check.value, link.redirect_type === 301 ? 301 : 302);
}
