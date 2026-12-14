import dns from 'node:dns/promises';
import net from 'node:net';
import { decodeAndStripHtml } from '../src/shared/libraryImport.ts';
import type { LinkPreview } from '../src/shared/types.ts';

export function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized.startsWith('::ffff:')) {
      const mappedV4 = normalized.slice(7);
      if (net.isIPv4(mappedV4)) {
        return isPrivateOrBlockedIp(mappedV4);
      }
      return true;
    }
    return (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd')
    );
  }
  return true;
}

export function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIP(host)) {
    return isPrivateOrBlockedIp(host);
  }
  return false;
}

export async function validatePublicHttpUrl(rawUrl: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Enter a valid URL starting with https:// or http://');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }
  if (isPrivateOrLocalHost(parsed.hostname)) {
    throw new Error('Localhost and private network URLs cannot be fetched.');
  }
  try {
    const records = await dns.lookup(parsed.hostname, { all: true });
    if (!records.length || records.some((r) => isPrivateOrBlockedIp(r.address))) {
      throw new Error('Target resolves to a private or blocked network address.');
    }
  } catch (err: any) {
    if (err?.message?.includes('private or blocked')) throw err;
    throw new Error('Unable to resolve target hostname.');
  }
  return parsed.toString();
}

export async function safeFetchPublicUrl(
  rawUrl: string,
  options?: {
    accept?: string;
    maxBytes?: number;
    timeoutMs?: number;
    maxRedirects?: number;
  },
): Promise<{
  finalUrl: string;
  status: number;
  contentType: string;
  text: string;
}> {
  const maxBytes = options?.maxBytes ?? 2 * 1024 * 1024;
  const timeoutMs = options?.timeoutMs ?? 10000;
  const maxRedirects = options?.maxRedirects ?? 3;

  let currentUrl = await validatePublicHttpUrl(rawUrl);

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'AquaCommunityLibraryImporter/1.0',
        Accept:
          options?.accept ||
          'application/json, application/atom+xml, application/rss+xml, application/xml, text/xml, text/html, text/csv;q=0.9',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location || hop === maxRedirects) {
        throw new Error('Too many redirects while fetching external website.');
      }
      const nextRaw = new URL(location, currentUrl).toString();
      currentUrl = await validatePublicHttpUrl(nextRaw);
      continue;
    }

    if (!res.ok) {
      throw new Error(`External website returned HTTP ${res.status}.`);
    }

    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      throw new Error('External page exceeds the 2 MB import size limit.');
    }

    const reader = res.body?.getReader();
    let totalBytes = 0;
    const chunks: Uint8Array[] = [];

    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => {});
            throw new Error('External response exceeds the 2 MB import size limit.');
          }
          chunks.push(value);
        }
      }
    }

    const combined = Buffer.concat(chunks);
    const text = combined.toString('utf8');
    return {
      finalUrl: currentUrl,
      status: res.status,
      contentType: (res.headers.get('content-type') || '').toLowerCase(),
      text,
    };
  }

  throw new Error('Unable to fetch external website.');
}

function extractMetaTag(html: string, attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i',
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i',
  );
  const m = re1.exec(html) || re2.exec(html);
  return m?.[1] ? decodeAndStripHtml(m[1], 300) : '';
}

export async function fetchSafeLinkPreview(rawUrl: string): Promise<LinkPreview> {
  const fetched = await safeFetchPublicUrl(rawUrl, {
    accept: 'text/html, application/xhtml+xml;q=0.9, */*;q=0.5',
    maxBytes: 512 * 1024,
    timeoutMs: 8000,
    maxRedirects: 3,
  });

  const html = fetched.text;
  const hostname = new URL(fetched.finalUrl).hostname.replace(/^www\./, '');
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);

  const title =
    extractMetaTag(html, 'og:title') ||
    extractMetaTag(html, 'twitter:title') ||
    (titleMatch?.[1] ? decodeAndStripHtml(titleMatch[1], 160) : '') ||
    hostname;

  const description =
    extractMetaTag(html, 'og:description') ||
    extractMetaTag(html, 'twitter:description') ||
    extractMetaTag(html, 'description');

  const siteName = extractMetaTag(html, 'og:site_name') || hostname;

  return {
    url: fetched.finalUrl,
    title: title.slice(0, 160),
    description: description.slice(0, 320),
    siteName: siteName.slice(0, 80),
  };
}
