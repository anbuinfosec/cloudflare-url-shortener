export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderStatusHtml({ statusCode, title, message, siteName, detail }) {
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${escapeHtml(title)} — ${escapeHtml(siteName)}</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#080d18;color:#f8fafc;font-family:system-ui,sans-serif;padding:24px}.card{max-width:460px;width:100%;background:#111827;border:1px solid #1e293b;border-radius:16px;padding:36px 28px;text-align:center}.logo{margin-bottom:16px}.code{color:#748fff;font-family:monospace;font-size:13px;margin-bottom:10px}p{color:#94a3b8;line-height:1.6}a{display:inline-block;margin-top:18px;padding:10px 20px;border-radius:10px;background:#748fff;color:#080d18;font-weight:600;text-decoration:none}</style></head><body><main class="card"><div class="logo"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="42" height="42" fill="none"><rect x="2" y="2" width="60" height="60" rx="16" fill="#0b1120" stroke="#334155" stroke-width="2.5"/><path d="M21 43L32 18L43 43" stroke="#748fff" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M23.5 36.5H40.5" stroke="#f8fafc" stroke-width="4.5" stroke-linecap="round"/><circle cx="32" cy="18" r="3" fill="#f8fafc"/></svg></div><div class="code">HTTP ${escapeHtml(statusCode)}</div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>${detail ? `<p style="font-family:monospace;font-size:12px;color:#cbd5e1">${escapeHtml(detail)}</p>` : ''}<a href="/">Back to ${escapeHtml(siteName)}</a></main></body></html>`;
}
