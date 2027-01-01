function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderStatusPage(params: {
  statusCode: number;
  title: string;
  message: string;
  siteName: string;
  detail?: string;
}): string {
  const { statusCode, title, message, siteName, detail } = params;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — ${escapeHtml(siteName)}</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <meta property="og:image" content="/og-preview.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: #080d18;
      color: #f8fafc;
      font-family: "Plus Jakarta Sans", system-ui, sans-serif;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 480px;
      background: #111827;
      border: 1px solid #1e293b;
      border-radius: 16px;
      padding: 40px 32px;
      text-align: center;
    }
    .logo {
      display: inline-flex;
      margin-bottom: 18px;
    }
    .code {
      font-family: "JetBrains Mono", monospace;
      font-size: 13px;
      letter-spacing: 0.08em;
      color: #748fff;
      margin-bottom: 12px;
    }
    h1 {
      font-size: 24px;
      font-weight: 700;
      margin-bottom: 12px;
      letter-spacing: -0.02em;
    }
    p {
      font-size: 15px;
      line-height: 1.6;
      color: #94a3b8;
      margin-bottom: 24px;
    }
    .detail {
      font-family: "JetBrains Mono", monospace;
      font-size: 12px;
      color: #cbd5e1;
      background: #0b1120;
      border: 1px solid #1e293b;
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 24px;
      word-break: break-all;
    }
    .actions {
      display: flex;
      justify-content: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    a.btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 10px 20px;
      border-radius: 10px;
      font-size: 14px;
      font-weight: 600;
      text-decoration: none;
      background: #748fff;
      color: #080d18;
      transition: background 150ms ease;
    }
    a.btn:hover { background: #8aa1ff; }
    .brand {
      margin-top: 28px;
      font-size: 12px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="logo" aria-hidden="true">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="44" height="44" fill="none">
        <rect x="2" y="2" width="60" height="60" rx="16" fill="#0b1120" stroke="#334155" stroke-width="2.5"/>
        <path d="M21 43L32 18L43 43" stroke="#748fff" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M23.5 36.5H40.5" stroke="#f8fafc" stroke-width="4.5" stroke-linecap="round"/>
        <circle cx="32" cy="18" r="3" fill="#f8fafc"/>
      </svg>
    </div>
    <div class="code">HTTP ${escapeHtml(String(statusCode))}</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    ${detail ? `<div class="detail">${escapeHtml(detail)}</div>` : ''}
    <div class="actions">
      <a class="btn" href="/">Back to ${escapeHtml(siteName)}</a>
    </div>
    <div class="brand">AnbuSoft URL Shortener</div>
  </main>
</body>
</html>`;
}
