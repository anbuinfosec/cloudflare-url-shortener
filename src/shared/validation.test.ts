import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateDestinationUrl,
  validateCustomAlias,
  validateExpirationDate,
  isLinkExpired,
  validateUsername,
  validatePasswordStrength,
  parsePagination,
  buildShortUrl,
  validateCustomDomain,
} from './validation';
import { parseUserAgent, extractReferrerHost, normalizeCountry } from './userAgent';
import { hashPassword, verifyPassword, sha256Hex, generateShortCode, timingSafeEqualString } from './crypto';

test('validateDestinationUrl accepts valid http and https URLs', () => {
  const httpsRes = validateDestinationUrl('https://anbusoft.com/docs?v=1');
  assert.equal(httpsRes.ok, true);
  assert.equal(httpsRes.value, 'https://anbusoft.com/docs?v=1');

  const httpRes = validateDestinationUrl('http://example.org/path');
  assert.equal(httpRes.ok, true);
  assert.equal(httpRes.value, 'http://example.org/path');
});

test('validateDestinationUrl rejects non-http schemes and redirect loops', () => {
  assert.equal(validateDestinationUrl('javascript:alert(1)').ok, false);
  assert.equal(validateDestinationUrl('data:text/html,hi').ok, false);
  assert.equal(validateDestinationUrl('ftp://files.example.com').ok, false);
  assert.equal(validateDestinationUrl('not a url').ok, false);
  assert.equal(
    validateDestinationUrl('https://s.anbusoft.com/abc', ['s.anbusoft.com']).ok,
    false
  );
  assert.equal(
    validateDestinationUrl('http://localhost:3000/abc', ['localhost:3000']).ok,
    false
  );
});

test('validateCustomAlias accepts valid aliases and rejects reserved or malformed ones', () => {
  assert.equal(validateCustomAlias('').ok, true);
  assert.equal(validateCustomAlias('launch-2027').ok, true);
  assert.equal(validateCustomAlias('doc_1').ok, true);
  assert.equal(validateCustomAlias('ab').ok, false);
  assert.equal(validateCustomAlias('admin').ok, false);
  assert.equal(validateCustomAlias('api').ok, false);
  assert.equal(validateCustomAlias('bad alias!').ok, false);
});

test('validateExpirationDate and isLinkExpired handle past and future timestamps', () => {
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const past = new Date(Date.now() - 86_400_000).toISOString();

  assert.equal(validateExpirationDate(future, true).ok, true);
  assert.equal(validateExpirationDate(past, true).ok, false);
  assert.equal(isLinkExpired(past), true);
  assert.equal(isLinkExpired(future), false);
  assert.equal(isLinkExpired(null), false);
});

test('parseUserAgent classifies browser, OS, and device categories safely', () => {
  const desktop = parseUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
  );
  assert.deepEqual(desktop, {
    browser: 'Chrome',
    operating_system: 'Windows',
    device_type: 'Desktop',
  });

  const mobile = parseUserAgent(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'
  );
  assert.deepEqual(mobile, {
    browser: 'Safari',
    operating_system: 'iOS',
    device_type: 'Mobile',
  });

  const bot = parseUserAgent('curl/8.5.0');
  assert.equal(bot.device_type, 'Bot');
});

test('extractReferrerHost strips path and query string and handles own domain', () => {
  assert.equal(
    extractReferrerHost('https://www.github.com/anbusoft/repo?token=secret', ['s.anbusoft.com']),
    'github.com'
  );
  assert.equal(extractReferrerHost('https://s.anbusoft.com/admin', ['s.anbusoft.com']), 'Direct');
  assert.equal(extractReferrerHost('', ['s.anbusoft.com']), 'Direct');
});

test('normalizeCountry accepts valid ISO codes only', () => {
  assert.equal(normalizeCountry('bd'), 'BD');
  assert.equal(normalizeCountry('US'), 'US');
  assert.equal(normalizeCountry('XX'), 'Unknown');
  assert.equal(normalizeCountry('127.0.0.1'), 'Unknown');
});

test('crypto PBKDF2 hashing, verification, SHA-256, and short code generation work', async () => {
  const hash = await hashPassword('StrongPass!2027');
  assert.ok(hash.startsWith('pbkdf2$100000$'));
  assert.equal(await verifyPassword('StrongPass!2027', hash), true);
  assert.equal(await verifyPassword('WrongPass!2027', hash), false);

  const d1 = await sha256Hex('token-abc');
  const d2 = await sha256Hex('token-abc');
  assert.equal(d1.length, 64);
  assert.equal(timingSafeEqualString(d1, d2), true);
  assert.equal(timingSafeEqualString(d1, 'different'), false);

  const code = generateShortCode(7);
  assert.equal(code.length, 7);
});

test('helpers validate usernames, passwords, domains, pagination, and short URLs', () => {
  assert.equal(validateUsername('admin@anbusoft.com').ok, true);
  assert.equal(validateUsername('a').ok, false);
  assert.equal(validatePasswordStrength('short').ok, false);
  assert.equal(validatePasswordStrength('SecurePass123').ok, true);
  assert.deepEqual(parsePagination('2', '150'), { page: 2, limit: 100, offset: 100 });
  assert.equal(buildShortUrl('abc123', 'http://localhost:3000'), 'http://localhost:3000/abc123');
  assert.equal(
    buildShortUrl('abc123', 'http://localhost:3000', 'https://s.anbusoft.com'),
    'https://s.anbusoft.com/abc123'
  );
  assert.equal(validateCustomDomain('s.anbusoft.com').value, 'https://s.anbusoft.com');
});
