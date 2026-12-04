import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth.ts';

export const devToolsRoutes = Router();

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

  // Block IPv4 private/loopback/link-local ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }

  // Block IPv6 link-local / unique-local
  if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }

  return false;
}

function validatePublicHttpUrl(rawUrl: string): string {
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
  return parsed.toString();
}

const pageSpeedSchema = z.object({
  url: z.string().trim().min(4).max(500),
  strategy: z.enum(['mobile', 'desktop']).optional().default('mobile'),
});

devToolsRoutes.post('/dev-tools/pagespeed', requireAuth, async (req, res) => {
  const parsed = pageSpeedSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid audit URL.' });
  }

  let targetUrl: string;
  try {
    targetUrl = validatePublicHttpUrl(parsed.data.url);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Invalid public URL.' });
  }

  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  endpoint.searchParams.set('url', targetUrl);
  endpoint.searchParams.set('strategy', parsed.data.strategy);
  endpoint.searchParams.append('category', 'performance');
  endpoint.searchParams.append('category', 'accessibility');
  endpoint.searchParams.append('category', 'best-practices');
  endpoint.searchParams.append('category', 'seo');

  const psiKey = (process.env.GOOGLE_PAGESPEED_API_KEY || '').trim();
  if (psiKey) {
    endpoint.searchParams.set('key', psiKey);
  }

  try {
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
      return res.status(apiRes.status >= 400 && apiRes.status < 600 ? apiRes.status : 502).json({
        error: apiMsg,
      });
    }

    const lr = data?.lighthouseResult;
    if (!lr) {
      return res.status(502).json({ error: 'Incomplete Lighthouse report returned by Google PageSpeed Insights.' });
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

    return res.json({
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
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({ error: 'PageSpeed Insights request timed out. Try again shortly.' });
    }
    return res.status(502).json({
      error: err?.message || 'Unable to reach Google PageSpeed Insights API.',
    });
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
      validatedDocUrl = validatePublicHttpUrl(parsed.data.docUrl);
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
