export interface ClientCategories {
  browser: string;
  operating_system: string;
  device_type: 'Desktop' | 'Mobile' | 'Tablet' | 'Bot';
}

/**
 * Privacy-preserving User-Agent classifier returning broad categories only.
 * Never returns raw UA strings for storage.
 */
export function parseUserAgent(uaRaw: string | null | undefined): ClientCategories {
  const ua = (uaRaw || '').toLowerCase();

  if (!ua || /bot|crawl|spider|slurp|curl|wget|python|postman|monitor|preview|facebookexternalhit|twitterbot|discordbot/.test(ua)) {
    return {
      browser: ua.includes('curl') ? 'cURL' : ua.includes('bot') || ua.includes('spider') ? 'Crawler' : 'Automated',
      operating_system: 'Other',
      device_type: 'Bot',
    };
  }

  let browser = 'Other';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('opr/') || ua.includes('opera')) browser = 'Opera';
  else if (ua.includes('samsungbrowser')) browser = 'Samsung';
  else if (ua.includes('firefox/') || ua.includes('fxios')) browser = 'Firefox';
  else if (ua.includes('chrome/') || ua.includes('crios')) browser = 'Chrome';
  else if (ua.includes('safari/')) browser = 'Safari';

  let operating_system = 'Other';
  if (ua.includes('windows')) operating_system = 'Windows';
  else if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) operating_system = 'iOS';
  else if (ua.includes('android')) operating_system = 'Android';
  else if (ua.includes('mac os x') || ua.includes('macintosh')) operating_system = 'macOS';
  else if (ua.includes('cros')) operating_system = 'ChromeOS';
  else if (ua.includes('linux')) operating_system = 'Linux';

  let device_type: ClientCategories['device_type'] = 'Desktop';
  if (/ipad|tablet|playbook|silk/.test(ua) || (ua.includes('android') && !ua.includes('mobile'))) {
    device_type = 'Tablet';
  } else if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/.test(ua)) {
    device_type = 'Mobile';
  }

  return { browser, operating_system, device_type };
}

/**
 * Extracts only the referrer hostname (never query strings or full URLs with potential tokens/PII).
 */
export function extractReferrerHost(referrerRaw: string | null | undefined, ownHosts: string[] = []): string {
  if (!referrerRaw || !referrerRaw.trim()) return 'Direct';
  try {
    const parsed = new URL(referrerRaw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'Direct';
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!host) return 'Direct';
    for (const own of ownHosts) {
      const cleanOwn = own.toLowerCase().replace(/^https?:\/\//, '').split(':')[0].replace(/^www\./, '');
      if (cleanOwn && host === cleanOwn) return 'Direct';
    }
    return host.slice(0, 120);
  } catch {
    return 'Direct';
  }
}

/**
 * Validates and normalizes Cloudflare/proxy country code without ever storing IP addresses.
 */
export function normalizeCountry(countryHeader: string | null | undefined): string {
  if (!countryHeader) return 'Unknown';
  const cleaned = countryHeader.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(cleaned) && cleaned !== 'XX' && cleaned !== 'T1') {
    return cleaned;
  }
  return 'Unknown';
}
