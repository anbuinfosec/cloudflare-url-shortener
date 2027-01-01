import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApiApp } from '../server/app.ts';

async function startTestServer() {
  const { app, db } = createApiApp({ dbPath: ':memory:', seedDemoData: false, skipRateLimit: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    db,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('full auth, shorten, redirect, disable, expiry, and privacy workflow', async () => {
  const srv = await startTestServer();
  try {
    // 1. Health check
    const health = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.status, 'ok');

    // 2. Protected admin route rejects unauthenticated requests
    const unauth = await fetch(`${srv.baseUrl}/api/admin/stats`);
    assert.equal(unauth.status, 401);

    // 3. First-run setup required when no admin exists
    const meBefore = await fetch(`${srv.baseUrl}/api/admin/me`);
    const meBeforeJson = await meBefore.json();
    assert.equal(meBeforeJson.setup_required, true);

    // 4. Claim first-run admin account
    const setupRes = await fetch(`${srv.baseUrl}/api/admin/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'TestPassword!2027' }),
    });
    assert.equal(setupRes.status, 201);
    const setupJson = await setupRes.json();
    const bearer = setupJson.session_token;
    assert.ok(bearer);

    // 5. Setup endpoint locks permanently after first admin is created
    const setupAgain = await fetch(`${srv.baseUrl}/api/admin/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'hacker', password: 'TestPassword!2027' }),
    });
    assert.equal(setupAgain.status, 409);

    // 6. Shorten a URL with custom alias
    const shortenRes = await fetch(`${srv.baseUrl}/api/shorten`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: 'https://anbusoft.com/products',
        alias: 'products',
        title: 'AnbuSoft Products',
      }),
    });
    assert.equal(shortenRes.status, 201);
    const { link } = await shortenRes.json();
    assert.equal(link.code, 'products');

    // 7. Reject dangerous scheme & duplicate alias
    const badScheme = await fetch(`${srv.baseUrl}/api/shorten`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'javascript:alert(1)' }),
    });
    assert.equal(badScheme.status, 400);

    const dupAlias = await fetch(`${srv.baseUrl}/api/shorten`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.org', alias: 'products' }),
    });
    assert.equal(dupAlias.status, 409);

    // 8. Redirect works and records click analytics without IP address
    const redirectRes = await fetch(`${srv.baseUrl}/products`, {
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
        Referer: 'https://github.com/anbusoft/shortener?secret=abc',
        'CF-IPCountry': 'BD',
      },
    });
    assert.equal(redirectRes.status, 302);
    assert.equal(redirectRes.headers.get('location'), 'https://anbusoft.com/products');

    const eventRow = srv.db
      .prepare('SELECT country, referrer, browser, operating_system, device_type FROM click_events LIMIT 1')
      .get() as Record<string, string>;
    assert.deepEqual({ ...eventRow }, {
      country: 'BD',
      referrer: 'github.com',
      browser: 'Chrome',
      operating_system: 'macOS',
      device_type: 'Desktop',
    });

    // 9. Admin can disable the link -> returns HTTP 410
    const patchRes = await fetch(`${srv.baseUrl}/api/admin/links/${link.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ status: 'disabled' }),
    });
    assert.equal(patchRes.status, 200);

    const disabledRes = await fetch(`${srv.baseUrl}/products`, { redirect: 'manual' });
    assert.equal(disabledRes.status, 410);

    // 10. Expired link returns HTTP 410
    const expRes = await fetch(`${srv.baseUrl}/api/admin/links`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({
        original_url: 'https://example.org/old',
        code: 'expired1',
        expires_at: new Date(Date.now() - 60_000).toISOString(),
      }),
    });
    assert.equal(expRes.status, 201);
    const expiredRedirect = await fetch(`${srv.baseUrl}/expired1`, { redirect: 'manual' });
    assert.equal(expiredRedirect.status, 410);

    // 11. Invalid code returns 404 HTML page
    const notFound = await fetch(`${srv.baseUrl}/doesnotexist`, { redirect: 'manual' });
    assert.equal(notFound.status, 404);
  } finally {
    await srv.close();
  }
});
