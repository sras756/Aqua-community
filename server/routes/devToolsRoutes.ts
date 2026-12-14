import dns from 'node:dns/promises';
import net from 'node:net';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth.ts';
import { safeJsonParse, sqlite } from '../db.ts';

export const devToolsRoutes = Router();

const PAGESPEED_FRESH_TTL_MS = 6 * 60 * 60 * 1000;
const inFlightPageSpeed = new Map<string, Promise<any>>();

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isPrivateOrBlockedIp(ip: string): boolean {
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
    return (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:169.254.') ||
      normalized.startsWith('::ffff:192.168.')
    );
  }
  return true;
}

function isPrivateOrLocalHost(hostname: string): boolean {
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

async function validatePublicHttpUrl(rawUrl: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Enter a valid URL starting with https:// or http://');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }
  if (isPrivateOrLocalHost(parsed.hostname)) {
    throw new Error('Localhost and private network URLs cannot be audited remotely.');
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

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractTagAttr(html: string, pattern: RegExp): string {
  const match = html.match(pattern);
  return match?.[1] ? decodeHtmlEntities(match[1]).slice(0, 320) : '';
}

function isQuotaError(status: number, message: string): boolean {
  const lower = message.toLowerCase();
  return (
    status === 429 ||
    lower.includes('quota exceeded') ||
    lower.includes('rate limit') ||
    lower.includes('queries per day') ||
    lower.includes('resource_exhausted')
  );
}

interface DirectProbePayload {
  mode: 'direct-probe';
  finalUrl: string;
  strategy: 'mobile' | 'desktop';
  fetchTime: string;
  statusCode: number;
  ttfbMs: number;
  totalMs: number;
  bytesTransferred: number;
  contentType: string;
  compression: string;
  cacheControl: string;
  httpsEnabled: boolean;
  securityHeaders: Array<{ name: string; present: boolean; value: string }>;
  seoAndHtml: {
    title: string;
    description: string;
    canonical: string;
    viewport: string;
    lang: string;
    ogTitle: string;
    ogImage: string;
    h1Count: number;
    imgCount: number;
    imgMissingAlt: number;
    scriptCount: number;
    stylesheetCount: number;
    hasJsonLd: boolean;
  };
  recommendations: string[];
  quotaFallbackReason?: string;
}

async function runDirectHttpProbe(
  targetUrl: string,
  strategy: 'mobile' | 'desktop',
  quotaFallbackReason?: string,
): Promise<DirectProbePayload> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  const ua =
    strategy === 'mobile'
      ? 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36 AquaDevTools/1.0'
      : 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 AquaDevTools/1.0';

  const startedAt = performance.now();
  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': ua,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Encoding': 'gzip, deflate, br',
      },
    });
    const ttfbMs = Math.max(1, Math.round(performance.now() - startedAt));
    const finalUrl = res.url || targetUrl;
    const contentType = res.headers.get('content-type') || 'unknown';
    const compression = res.headers.get('content-encoding') || 'none';
    const cacheControl = res.headers.get('cache-control') || 'not set';

    let html = '';
    let bytesTransferred = 0;
    const reader = res.body?.getReader();
    if (reader) {
      const decoder = new TextDecoder();
      while (bytesTransferred < 512 * 1024) {
        const { done, value } = await reader.read();
        if (done) break;
        bytesTransferred += value.byteLength;
        if (contentType.includes('html') || contentType.includes('xml') || contentType.includes('text')) {
          html += decoder.decode(value, { stream: true });
        }
      }
      await reader.cancel().catch(() => {});
    }
    const totalMs = Math.max(ttfbMs, Math.round(performance.now() - startedAt));

    const headerChecks = [
      'strict-transport-security',
      'content-security-policy',
      'x-frame-options',
      'x-content-type-options',
      'referrer-policy',
      'permissions-policy',
    ].map((name) => {
      const val = res.headers.get(name) || '';
      return { name, present: Boolean(val), value: val.slice(0, 180) };
    });

    const title = extractTagAttr(html, /<title[^>]*>([^<]+)<\/title>/i);
    const description =
      extractTagAttr(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
      extractTagAttr(html, /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
    const canonical =
      extractTagAttr(html, /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
      extractTagAttr(html, /<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i);
    const viewport =
      extractTagAttr(html, /<meta[^>]+name=["']viewport["'][^>]+content=["']([^"']+)["']/i) ||
      extractTagAttr(html, /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']viewport["']/i);
    const lang = extractTagAttr(html, /<html[^>]+lang=["']([^"']+)["']/i);
    const ogTitle =
      extractTagAttr(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      extractTagAttr(html, /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
    const ogImage =
      extractTagAttr(html, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      extractTagAttr(html, /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);

    const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
    const imgTags = html.match(/<img\b[^>]*>/gi) || [];
    const imgCount = imgTags.length;
    const imgMissingAlt = imgTags.filter((tag) => !/\balt\s*=\s*["'][^"']*["']/i.test(tag)).length;
    const scriptCount = (html.match(/<script\b/gi) || []).length;
    const stylesheetCount = (html.match(/<link[^>]+rel=["']stylesheet["']/gi) || []).length;
    const hasJsonLd = /type=["']application\/ld\+json["']/i.test(html);
    const httpsEnabled = finalUrl.startsWith('https://');

    const recommendations: string[] = [];
    if (!httpsEnabled) recommendations.push('Serve the site over HTTPS.');
    if (ttfbMs > 600) recommendations.push(`High server TTFB (${ttfbMs} ms) — consider edge caching or faster origin responses.`);
    if (compression === 'none') recommendations.push('Enable gzip or Brotli compression on HTML/text responses.');
    if (cacheControl === 'not set') recommendations.push('Configure explicit Cache-Control headers for static and HTML routes.');
    if (!title) recommendations.push('Add a descriptive <title> tag.');
    if (!description) recommendations.push('Add a <meta name="description"> tag for search snippets.');
    if (!viewport) recommendations.push('Add a responsive <meta name="viewport"> tag.');
    if (imgMissingAlt > 0) recommendations.push(`Add alt attributes to ${imgMissingAlt} image${imgMissingAlt === 1 ? '' : 's'} for accessibility.`);
    if (!headerChecks.find((h) => h.name === 'content-security-policy')?.present) {
      recommendations.push('Set a Content-Security-Policy header to harden against XSS.');
    }

    return {
      mode: 'direct-probe',
      finalUrl,
      strategy,
      fetchTime: new Date().toISOString(),
      statusCode: res.status,
      ttfbMs,
      totalMs,
      bytesTransferred,
      contentType,
      compression,
      cacheControl,
      httpsEnabled,
      securityHeaders: headerChecks,
      seoAndHtml: {
        title,
        description,
        canonical,
        viewport,
        lang,
        ogTitle,
        ogImage,
        h1Count,
        imgCount,
        imgMissingAlt,
        scriptCount,
        stylesheetCount,
        hasJsonLd,
      },
      recommendations,
      ...(quotaFallbackReason ? { quotaFallbackReason } : {}),
    };
  } finally {
    clearTimeout(timeout);
  }
}

const pageSpeedSchema = z.object({
  url: z.string().trim().min(4).max(500),
  strategy: z.enum(['mobile', 'desktop']).optional().default('mobile'),
  forceRefresh: z.boolean().optional().default(false),
  apiKey: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{20,80}$/, 'Invalid Google PageSpeed API key format.')
    .optional()
    .or(z.literal('')),
});

devToolsRoutes.post('/dev-tools/pagespeed', requireAuth, async (req, res) => {
  const parsed = pageSpeedSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid audit URL.' });
  }

  let targetUrl: string;
  try {
    targetUrl = await validatePublicHttpUrl(parsed.data.url);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Invalid public URL.' });
  }

  const cacheKey = `${parsed.data.strategy}:${targetUrl}`;
  const cachedRow = sqlite
    .prepare('SELECT payload_json, fetched_at FROM pagespeed_cache WHERE cache_key = ?')
    .get(cacheKey) as { payload_json: string; fetched_at: string } | undefined;

  const cachedPayload = cachedRow ? safeJsonParse<any>(cachedRow.payload_json, null) : null;
  const cacheAgeMs = cachedRow ? Date.now() - new Date(cachedRow.fetched_at).getTime() : Number.POSITIVE_INFINITY;

  if (!parsed.data.forceRefresh && cachedPayload && cacheAgeMs < PAGESPEED_FRESH_TTL_MS) {
    return res.json({
      ...cachedPayload,
      mode: 'pagespeed',
      cached: true,
      cachedAt: cachedRow!.fetched_at,
    });
  }

  const runFetch = async () => {
    const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
    endpoint.searchParams.set('url', targetUrl);
    endpoint.searchParams.set('strategy', parsed.data.strategy);
    endpoint.searchParams.append('category', 'performance');
    endpoint.searchParams.append('category', 'accessibility');
    endpoint.searchParams.append('category', 'best-practices');
    endpoint.searchParams.append('category', 'seo');

    const rawServerKey = (process.env.GOOGLE_PAGESPEED_API_KEY || '').trim();
    const userKey = (parsed.data.apiKey || '').trim();
    const psiKey = userKey || (rawServerKey && !rawServerKey.startsWith('MY_') ? rawServerKey : '');
    if (psiKey) {
      endpoint.searchParams.set('key', psiKey);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    const apiRes = await fetch(endpoint.toString(), {
      method: 'GET',
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    const data = (await apiRes.json().catch(() => null)) as any;
    if (!apiRes.ok) {
      const apiMsg =
        data?.error?.message ||
        `Google PageSpeed Insights returned status ${apiRes.status}.`;
      const err: any = new Error(apiMsg);
      err.status = apiRes.status;
      err.isQuota = isQuotaError(apiRes.status, apiMsg);
      throw err;
    }

    const lr = data?.lighthouseResult;
    if (!lr) {
      const err: any = new Error('Incomplete Lighthouse report returned by Google PageSpeed Insights.');
      err.status = 502;
      throw err;
    }

    const cats = lr.categories || {};
    const toScore = (cat: any) =>
      typeof cat?.score === 'number' ? Math.round(cat.score * 100) : null;

    const audits = lr.audits || {};
    const pickVital = (id: string, label: string) => {
      const a = audits[id];
      if (!a) return null;
      return {
        id,
        label,
        displayValue: String(a.displayValue || '—'),
        score: typeof a.score === 'number' ? Math.round(a.score * 100) : null,
      };
    };

    const vitals = [
      pickVital('largest-contentful-paint', 'Largest Contentful Paint (LCP)'),
      pickVital('first-contentful-paint', 'First Contentful Paint (FCP)'),
      pickVital('cumulative-layout-shift', 'Cumulative Layout Shift (CLS)'),
      pickVital('total-blocking-time', 'Total Blocking Time (TBT)'),
      pickVital('speed-index', 'Speed Index'),
      pickVital('interactive', 'Time to Interactive'),
    ].filter((v): v is NonNullable<typeof v> => Boolean(v));

    const opportunities = Object.values(audits)
      .filter(
        (a: any) =>
          a &&
          typeof a.score === 'number' &&
          a.score < 0.9 &&
          (a.details?.type === 'opportunity' || a.displayValue) &&
          a.title,
      )
      .sort((a: any, b: any) => (a.score ?? 1) - (b.score ?? 1))
      .slice(0, 6)
      .map((a: any) => ({
        id: String(a.id || ''),
        title: String(a.title || ''),
        displayValue: String(a.displayValue || ''),
        score: typeof a.score === 'number' ? Math.round(a.score * 100) : null,
      }));

    const resultPayload = {
      mode: 'pagespeed' as const,
      cached: false,
      finalUrl: String(lr.finalDisplayedUrl || lr.finalUrl || data.id || targetUrl),
      strategy: parsed.data.strategy,
      fetchTime: String(lr.fetchTime || new Date().toISOString()),
      lighthouseVersion: String(lr.lighthouseVersion || ''),
      scores: {
        performance: toScore(cats.performance),
        accessibility: toScore(cats.accessibility),
        bestPractices: toScore(cats['best-practices']),
        seo: toScore(cats.seo),
      },
      vitals,
      opportunities,
    };

    sqlite
      .prepare(
        `INSERT INTO pagespeed_cache (cache_key, url, strategy, payload_json, fetched_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, fetched_at = excluded.fetched_at`,
      )
      .run(cacheKey, targetUrl, parsed.data.strategy, JSON.stringify(resultPayload), new Date().toISOString());

    return resultPayload;
  };

  try {
    let pending = inFlightPageSpeed.get(cacheKey);
    if (!pending) {
      pending = runFetch().finally(() => {
        inFlightPageSpeed.delete(cacheKey);
      });
      inFlightPageSpeed.set(cacheKey, pending);
    }
    const fresh = await pending;
    return res.json(fresh);
  } catch (err: any) {
    const errMsg = String(err?.message || 'Unable to reach Google PageSpeed Insights API.');
    const isQuota = Boolean(err?.isQuota) || isQuotaError(Number(err?.status || 0), errMsg);

    if (isQuota) {
      if (cachedPayload) {
        return res.json({
          ...cachedPayload,
          mode: 'pagespeed',
          cached: true,
          staleFallback: true,
          cachedAt: cachedRow!.fetched_at,
          quotaFallbackReason:
            'Google PageSpeed daily shared quota was reached; showing the last cached Lighthouse report.',
        });
      }

      try {
        const directProbe = await runDirectHttpProbe(
          targetUrl,
          parsed.data.strategy,
          'Google PageSpeed daily shared quota was reached — ran a live Direct Server HTTP, Security & SEO Probe instead.',
        );
        return res.json(directProbe);
      } catch (probeErr: any) {
        return res.status(502).json({
          error: probeErr?.message || 'Both PageSpeed quota fallback and direct HTTP probe failed.',
        });
      }
    }

    if (err?.name === 'AbortError') {
      if (cachedPayload) {
        return res.json({
          ...cachedPayload,
          mode: 'pagespeed',
          cached: true,
          staleFallback: true,
          cachedAt: cachedRow!.fetched_at,
          quotaFallbackReason: 'Google PageSpeed request timed out; showing last cached report.',
        });
      }
      return res.status(504).json({ error: 'PageSpeed Insights request timed out. Try again shortly.' });
    }

    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({ error: errMsg });
  }
});

const headersSeoSchema = z.object({
  url: z.string().trim().min(4).max(500),
});

devToolsRoutes.post('/dev-tools/headers-seo', requireAuth, async (req, res) => {
  const parsed = headersSeoSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid URL.' });
  }

  let targetUrl: string;
  try {
    targetUrl = await validatePublicHttpUrl(parsed.data.url);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Invalid public URL.' });
  }

  try {
    const probe = await runDirectHttpProbe(targetUrl, 'desktop');
    return res.json(probe);
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({ error: 'Live inspection timed out.' });
    }
    return res.status(502).json({ error: err?.message || 'Unable to inspect target URL.' });
  }
});

const endpointTesterSchema = z.object({
  url: z.string().trim().min(4).max(500),
  method: z.enum(['GET', 'HEAD', 'OPTIONS']).optional().default('GET'),
  accept: z.string().trim().max(120).optional().default('application/json, text/plain, */*'),
});

devToolsRoutes.post('/dev-tools/endpoint-tester', requireAuth, async (req, res) => {
  const parsed = endpointTesterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid endpoint request.' });
  }

  let targetUrl: string;
  try {
    targetUrl = await validatePublicHttpUrl(parsed.data.url);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Invalid public URL.' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const start = performance.now();

  try {
    const apiRes = await fetch(targetUrl, {
      method: parsed.data.method,
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: parsed.data.accept,
        'User-Agent': 'AquaDevEndpointProbe/1.0',
      },
    });
    const ttfbMs = Math.max(1, Math.round(performance.now() - start));

    const headersList: Array<{ key: string; value: string }> = [];
    apiRes.headers.forEach((value, key) => {
      if (!key.toLowerCase().includes('set-cookie')) {
        headersList.push({ key, value: value.slice(0, 300) });
      }
    });

    let bodyPreview = '';
    let bytes = 0;
    let isJson = false;
    if (parsed.data.method !== 'HEAD' && apiRes.body) {
      const reader = apiRes.body.getReader();
      const decoder = new TextDecoder();
      while (bytes < 64 * 1024) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        bodyPreview += decoder.decode(value, { stream: true });
      }
      await reader.cancel().catch(() => {});
      const ct = apiRes.headers.get('content-type') || '';
      if (ct.includes('json')) {
        try {
          bodyPreview = JSON.stringify(JSON.parse(bodyPreview), null, 2);
          isJson = true;
        } catch {
          // keep raw preview
        }
      }
    }

    const totalMs = Math.max(ttfbMs, Math.round(performance.now() - start));
    return res.json({
      method: parsed.data.method,
      finalUrl: apiRes.url || targetUrl,
      status: apiRes.status,
      statusText: apiRes.statusText || '',
      ttfbMs,
      totalMs,
      bytes,
      isJson,
      headers: headersList,
      bodyPreview: bodyPreview.slice(0, 12000),
      testedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({ error: 'Endpoint request timed out after 10s.' });
    }
    return res.status(502).json({ error: err?.message || 'Unable to reach endpoint.' });
  } finally {
    clearTimeout(timeout);
  }
});

const osvSchema = z.object({
  ecosystem: z.enum([
    'npm',
    'PyPI',
    'Go',
    'crates.io',
    'Maven',
    'RubyGems',
    'NuGet',
    'Packagist',
  ]),
  packageName: z.string().trim().min(1).max(200),
  version: z.string().trim().max(80).optional().default(''),
});

devToolsRoutes.post('/dev-tools/osv', requireAuth, async (req, res) => {
  const parsed = osvSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid package query.' });
  }

  const { ecosystem, packageName, version } = parsed.data;
  const payload: Record<string, unknown> = {
    package: {
      name: packageName,
      ecosystem,
    },
  };
  if (version) {
    payload.version = version;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const osvRes = await fetch('https://api.osv.dev/v1/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    const data = (await osvRes.json().catch(() => null)) as any;
    if (!osvRes.ok) {
      return res.status(osvRes.status >= 400 && osvRes.status < 600 ? osvRes.status : 502).json({
        error: data?.message || `Google OSV API returned status ${osvRes.status}.`,
      });
    }

    const rawVulns: any[] = Array.isArray(data?.vulns) ? data.vulns : [];
    const vulnerabilities = rawVulns.slice(0, 20).map((v) => {
      const fixedVersions = new Set<string>();
      if (Array.isArray(v.affected)) {
        for (const aff of v.affected) {
          if (Array.isArray(aff?.ranges)) {
            for (const rng of aff.ranges) {
              if (Array.isArray(rng?.events)) {
                for (const ev of rng.events) {
                  if (ev?.fixed) fixedVersions.add(String(ev.fixed));
                }
              }
            }
          }
        }
      }

      const severityEntries = Array.isArray(v.severity) ? v.severity : [];
      const dbSeverity = v.database_specific?.severity ? String(v.database_specific.severity) : '';
      const severity =
        dbSeverity ||
        (severityEntries[0]?.type ? `${severityEntries[0].type}: ${severityEntries[0].score}` : '');

      return {
        id: String(v.id || ''),
        aliases: Array.isArray(v.aliases) ? v.aliases.slice(0, 4).map(String) : [],
        summary: String(v.summary || v.details || 'Security advisory').slice(0, 260),
        severity,
        published: String(v.published || ''),
        modified: String(v.modified || ''),
        fixedVersions: Array.from(fixedVersions).slice(0, 6),
        advisoryUrl: `https://osv.dev/vulnerability/${encodeURIComponent(String(v.id || ''))}`,
      };
    });

    return res.json({
      ecosystem,
      packageName,
      version: version || null,
      totalFound: rawVulns.length,
      vulnerabilities,
      checkedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({ error: 'Google OSV security query timed out.' });
    }
    return res.status(502).json({
      error: err?.message || 'Unable to reach Google OSV vulnerability database.',
    });
  }
});

const docsSearchSchema = z.object({
  query: z.string().trim().min(2, 'Enter at least 2 characters.').max(400),
  docUrl: z.string().trim().max(500).optional().default(''),
});

devToolsRoutes.post('/dev-tools/docs-search', requireAuth, async (req, res) => {
  const parsed = docsSearchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid developer query.' });
  }

  let validatedDocUrl = '';
  if (parsed.data.docUrl) {
    try {
      validatedDocUrl = await validatePublicHttpUrl(parsed.data.docUrl);
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Invalid documentation URL.' });
    }
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server.',
    });
  }

  try {
    const prompt = validatedDocUrl
      ? `Using the documentation at ${validatedDocUrl} and official web sources, answer this developer question concisely with accurate API usage or code guidance:\n\n${parsed.data.query}`
      : `Answer this software engineering / developer documentation question concisely using current official sources, version notes, and code examples where helpful:\n\n${parsed.data.query}`;

    const tools: Array<Record<string, unknown>> = validatedDocUrl
      ? [{ googleSearch: {} }, { urlContext: {} }]
      : [{ googleSearch: {} }];

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are a precise Google Search-grounded developer documentation assistant for Aqua Community. Be accurate, concise, and cite official behavior without fabricating APIs.',
        tools,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const answer = (response.text || '').trim();
    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const seenUrls = new Set<string>();
    const sources: Array<{ title: string; uri: string }> = [];

    for (const chunk of rawChunks) {
      const uri = chunk?.web?.uri;
      const title = chunk?.web?.title;
      if (uri && !seenUrls.has(uri)) {
        seenUrls.add(uri);
        sources.push({
          title: String(title || uri),
          uri: String(uri),
        });
      }
    }

    const searchQueries =
      response.candidates?.[0]?.groundingMetadata?.webSearchQueries?.map(String) || [];

    return res.json({
      answer: answer || 'No grounded documentation response was returned for that query.',
      sources: sources.slice(0, 8),
      searchQueries: searchQueries.slice(0, 4),
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({
      error: err?.message || 'Google Search-grounded docs lookup failed.',
    });
  }
});
