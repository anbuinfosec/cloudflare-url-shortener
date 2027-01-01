import type { Request } from 'express';
import { sha256Hex } from '../src/shared/crypto.ts';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

// Periodically clean expired windows so memory stays bounded
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
}, 60_000).unref();

export function getTransientClientIdentifier(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  const forwarded = req.headers['x-forwarded-for'];
  const raw =
    typeof cfIp === 'string' && cfIp.trim()
      ? cfIp.trim()
      : typeof forwarded === 'string' && forwarded.trim()
        ? forwarded.split(',')[0].trim()
        : req.socket.remoteAddress || 'unknown';
  return raw;
}

/**
 * Checks a fixed-window rate limit using a transient SHA-256 hash of the caller IP.
 * Raw IP addresses are never stored or logged.
 */
export async function checkRateLimit(
  req: Request,
  scope: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = Date.now();
  const windowBucket = Math.floor(now / windowMs);
  const clientKey = await sha256Hex(`${scope}:${windowBucket}:${getTransientClientIdentifier(req)}`);
  const existing = buckets.get(clientKey);

  if (!existing || existing.resetAt <= now) {
    buckets.set(clientKey, { count: 1, resetAt: (windowBucket + 1) * windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}
