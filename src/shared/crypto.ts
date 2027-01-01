/**
 * Web Crypto helpers compatible with BOTH Node.js 22+ and Cloudflare Workers.
 * Uses PBKDF2-HMAC-SHA256 for passwords and SHA-256 for session tokens.
 */

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const DERIVED_KEY_BYTES = 32;
const SHORT_CODE_ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  const buffer = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function getWebCrypto(): Crypto {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API is unavailable in this runtime.');
}

/**
 * Hashes a plaintext password using PBKDF2-HMAC-SHA256 with a random 16-byte salt.
 * Output format: `pbkdf2$<iterations>$<saltHex>$<hashHex>`
 */
export async function hashPassword(password: string): Promise<string> {
  const webCrypto = getWebCrypto();
  const salt = new Uint8Array(SALT_BYTES);
  webCrypto.getRandomValues(salt);

  const keyMaterial = await webCrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derived = await webCrypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    DERIVED_KEY_BYTES * 8
  );

  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

/**
 * Verifies a plaintext password against a stored PBKDF2 hash in constant time.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  try {
    const parts = storedHash.split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;

    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 500_000) {
      return false;
    }

    const salt = hexToBytes(parts[2]);
    const expected = hexToBytes(parts[3]);
    if (salt.length < 8 || expected.length !== DERIVED_KEY_BYTES) return false;

    const webCrypto = getWebCrypto();
    const keyMaterial = await webCrypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );

    const derived = await webCrypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      expected.length * 8
    );

    return timingSafeEqualBytes(new Uint8Array(derived), expected);
  } catch {
    return false;
  }
}

/**
 * Computes a SHA-256 hex digest (used to hash session tokens and transient rate-limit keys).
 */
export async function sha256Hex(input: string): Promise<string> {
  const webCrypto = getWebCrypto();
  const digest = await webCrypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Generates a cryptographically strong random token string (hex encoded).
 */
export function generateSecureToken(byteLength = 32): string {
  const webCrypto = getWebCrypto();
  const bytes = new Uint8Array(byteLength);
  webCrypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Generates a readable, unambiguous random short code using CSPRNG.
 */
export function generateShortCode(length = 6): string {
  const safeLen = Math.max(4, Math.min(16, Math.floor(length) || 6));
  const webCrypto = getWebCrypto();
  const randomBytes = new Uint8Array(safeLen);
  webCrypto.getRandomValues(randomBytes);
  let code = '';
  for (let i = 0; i < safeLen; i++) {
    code += SHORT_CODE_ALPHABET[randomBytes[i] % SHORT_CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Constant-time string comparison for CSRF tokens and secrets.
 */
export function timingSafeEqualString(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqualBytes(ab, bb);
}
