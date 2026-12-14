import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Gauge,
  Globe,
  History,
  KeyRound,
  Monitor,
  RefreshCw,
  Smartphone,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { GoogleSignInButton } from '../ui/GoogleSignInButton';

export interface LighthousePageSpeedResult {
  mode?: 'pagespeed';
  cached?: boolean;
  staleFallback?: boolean;
  cachedAt?: string;
  quotaFallbackReason?: string;
  finalUrl: string;
  strategy: 'mobile' | 'desktop';
  fetchTime: string;
  lighthouseVersion: string;
  scores: {
    performance: number | null;
    accessibility: number | null;
    bestPractices: number | null;
    seo: number | null;
  };
  vitals: Array<{
    id: string;
    label: string;
    displayValue: string;
    score: number | null;
  }>;
  opportunities: Array<{
    id: string;
    title: string;
    displayValue: string;
    score: number | null;
  }>;
}

export interface DirectProbeResult {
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

export type PageSpeedResponse = LighthousePageSpeedResult | DirectProbeResult;

export const PSI_API_KEY_STORAGE = 'aqua_psi_api_key_v1';
const PSI_HISTORY_STORAGE = 'aqua_psi_history_v1';

interface AuditHistoryEntry {
  id: string;
  url: string;
  strategy: 'mobile' | 'desktop';
  mode: 'pagespeed' | 'direct-probe';
  performanceScore: number | null;
  seoScore: number | null;
  fetchedAt: string;
  result: PageSpeedResponse;
}

function scoreCardTone(score: number | null): string {
  if (score === null) {
    return 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-300';
  }
  if (score >= 90) {
    return 'border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300';
  }
  if (score >= 50) {
    return 'border-amber-200 bg-amber-50/80 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300';
  }
  return 'border-red-200 bg-red-50/80 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function DirectProbeCard({ probe }: { probe: DirectProbeResult }) {
  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
      {probe.quotaFallbackReason && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
          {probe.quotaFallbackReason}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span className="truncate font-mono text-slate-700 dark:text-slate-300">{probe.finalUrl}</span>
        <span>
          HTTP <span className="font-mono font-semibold">{probe.statusCode}</span> · {probe.strategy}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Server TTFB</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {probe.ttfbMs} ms
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Transfer</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {probe.totalMs} ms
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">HTML Payload</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatBytes(probe.bytesTransferred)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Compression</p>
          <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
            {probe.compression}
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="mb-2 font-semibold text-slate-800 dark:text-slate-200">
            Security Headers Posture
          </p>
          <ul className="space-y-1.5">
            <li className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">HTTPS Origin</span>
              {probe.httpsEnabled ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Enabled
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-red-600 dark:text-red-400">
                  <XCircle className="h-3.5 w-3.5" /> Missing
                </span>
              )}
            </li>
            {probe.securityHeaders.map((h) => (
              <li key={h.name} className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  {h.name}
                </span>
                {h.present ? (
                  <span className="inline-flex shrink-0 items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Set
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 text-slate-400 dark:text-slate-500">
                    <XCircle className="h-3.5 w-3.5" /> Missing
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="mb-2 font-semibold text-slate-800 dark:text-slate-200">
            SEO, Document &amp; Accessibility Signals
          </p>
          <dl className="space-y-1.5">
            <div>
              <dt className="text-[11px] text-slate-500">Title</dt>
              <dd className="truncate font-medium text-slate-800 dark:text-slate-200">
                {probe.seoAndHtml.title || 'Missing <title>'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">Meta Description</dt>
              <dd className="line-clamp-2 text-slate-700 dark:text-slate-300">
                {probe.seoAndHtml.description || 'Missing <meta name="description">'}
              </dd>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
              <span>H1: {probe.seoAndHtml.h1Count}</span>
              <span>
                Images: {probe.seoAndHtml.imgCount} ({probe.seoAndHtml.imgMissingAlt} missing alt)
              </span>
              <span>Scripts: {probe.seoAndHtml.scriptCount}</span>
              <span>JSON-LD: {probe.seoAndHtml.hasJsonLd ? 'Yes' : 'No'}</span>
            </div>
          </dl>
        </div>
      </div>

      {probe.recommendations.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Actionable Engineering Checks
          </p>
          <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
            {probe.recommendations.map((rec) => (
              <li
                key={rec}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-[#0d1420]"
              >
                {rec}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function PageSpeedAnalyzer({
  initialUrl = '',
  showHistory = true,
}: {
  initialUrl?: string;
  showHistory?: boolean;
}) {
  const { firebaseUser, loginWithGoogle } = useAuth();
  const [url, setUrl] = useState(initialUrl);
  const [strategy, setStrategy] = useState<'mobile' | 'desktop'>('mobile');
  const [apiKey, setApiKey] = useState(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem(PSI_API_KEY_STORAGE) || '' : '',
  );
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [authNeeded, setAuthNeeded] = useState(false);
  const [result, setResult] = useState<PageSpeedResponse | null>(null);
  const [history, setHistory] = useState<AuditHistoryEntry[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(PSI_HISTORY_STORAGE);
      return raw ? (JSON.parse(raw) as AuditHistoryEntry[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (initialUrl) setUrl(initialUrl);
  }, [initialUrl]);

  const handleSaveApiKey = (next: string) => {
    setApiKey(next);
    if (typeof window !== 'undefined') {
      if (next.trim()) {
        window.localStorage.setItem(PSI_API_KEY_STORAGE, next.trim());
      } else {
        window.localStorage.removeItem(PSI_API_KEY_STORAGE);
      }
    }
  };

  const runAudit = async (forceRefresh = false, overrideUrl?: string) => {
    const target = (overrideUrl ?? url).trim();
    if (!target) return;
    setLoading(true);
    setError('');
    setAuthNeeded(false);

    try {
      const data = await apiFetch<PageSpeedResponse>('/api/dev-tools/pagespeed', {
        method: 'POST',
        body: JSON.stringify({
          url: target,
          strategy,
          forceRefresh,
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        }),
      });
      setResult(data);

      const entry: AuditHistoryEntry = {
        id: `psi_${Date.now().toString(36)}`,
        url: data.finalUrl || target,
        strategy: data.strategy,
        mode: data.mode === 'direct-probe' ? 'direct-probe' : 'pagespeed',
        performanceScore: data.mode === 'direct-probe' ? null : data.scores.performance,
        seoScore: data.mode === 'direct-probe' ? null : data.scores.seo,
        fetchedAt: new Date().toISOString(),
        result: data,
      };
      setHistory((prev) => {
        const next = [entry, ...prev.filter((item) => !(item.url === entry.url && item.strategy === entry.strategy))].slice(0, 8);
        try {
          window.localStorage.setItem(PSI_HISTORY_STORAGE, JSON.stringify(next));
        } catch {
          // ignore storage quota
        }
        return next;
      });
    } catch (err: any) {
      if (err?.status === 401) {
        setAuthNeeded(true);
      }
      setError(err?.message || 'Unable to run Google PageSpeed Insights audit.');
    } finally {
      setLoading(false);
    }
  };

  const handleAuditCurrentSite = () => {
    if (typeof window === 'undefined') return;
    const currentSiteUrl = window.location.origin + (import.meta.env.BASE_URL || '/');
    setUrl(currentSiteUrl);
  };

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runAudit(false);
        }}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]"
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
          </div>

          <div className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#070b12]">
            <button
              type="button"
              onClick={() => setStrategy('mobile')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                strategy === 'mobile'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Mobile
            </button>
            <button
              type="button"
              onClick={() => setStrategy('desktop')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                strategy === 'desktop'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              Desktop
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap dark:bg-sky-500"
          >
            <Gauge className="h-4 w-4" />
            {loading ? 'Auditing...' : 'Run PageSpeed'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleAuditCurrentSite}
              className="font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              Fill current site URL
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setShowKeyInput((v) => !v)}
              className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {apiKey.trim() ? 'PageSpeed API key set' : 'Optional PageSpeed API key'}
            </button>
          </div>
          <a
            href="https://developers.google.com/speed/docs/insights/v5/get-started"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-sky-600 dark:hover:text-sky-400"
          >
            Get free API key
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        {showKeyInput && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Google PageSpeed Insights API Key (stored only in your browser)
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={apiKey}
                onChange={(e) => handleSaveApiKey(e.target.value)}
                placeholder="AIza..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
              {apiKey && (
                <button
                  type="button"
                  onClick={() => handleSaveApiKey('')}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-300"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}
      </form>

      {error && (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <p>{error}</p>
          {authNeeded && !firebaseUser && (
            <div>
              <GoogleSignInButton onClick={loginWithGoogle} />
            </div>
          )}
        </div>
      )}

      {result && result.mode === 'direct-probe' && <DirectProbeCard probe={result} />}

      {result && result.mode !== 'direct-probe' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
          {(result.quotaFallbackReason || result.cached) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
              <span>
                {result.quotaFallbackReason ||
                  `Serving cached PageSpeed report (${
                    result.cachedAt ? new Date(result.cachedAt).toLocaleString() : 'recent'
                  }).`}
              </span>
              <button
                type="button"
                onClick={() => void runAudit(true)}
                disabled={loading}
                className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline dark:text-sky-300"
              >
                <RefreshCw className="h-3 w-3" /> Refresh Live
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate font-mono text-slate-800 dark:text-slate-200">
              {result.finalUrl}
            </span>
            <span>
              Lighthouse {result.lighthouseVersion || 'v12'} · {result.strategy}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Performance', result.scores.performance],
              ['Accessibility', result.scores.accessibility],
              ['Best Practices', result.scores.bestPractices],
              ['SEO', result.scores.seo],
            ].map(([label, score]) => (
              <div
                key={String(label)}
                className={`rounded-xl border p-4 text-center ${scoreCardTone(score as number | null)}`}
              >
                <p className="font-mono text-3xl font-bold tabular-nums">
                  {score !== null ? score : '—'}
                </p>
                <p className="mt-1 text-xs font-medium">{label}</p>
              </div>
            ))}
          </div>

          {result.vitals.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Core Web Vitals &amp; Lab Metrics
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {result.vitals.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{v.label}</p>
                    <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {v.displayValue}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.opportunities.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Top Optimization Opportunities
              </h3>
              <ul className="space-y-1.5 text-xs">
                {result.opportunities.map((opp) => (
                  <li
                    key={opp.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {opp.title}
                    </span>
                    {opp.displayValue && (
                      <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                        {opp.displayValue}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {showHistory && history.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <History className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              Recent Live Audits ({history.length})
            </h3>
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                window.localStorage.removeItem(PSI_HISTORY_STORAGE);
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-600 dark:text-slate-400"
            >
              <Trash2 className="h-3 w-3" /> Clear
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      setUrl(item.url);
                      setStrategy(item.strategy);
                      setResult(item.result);
                      setError('');
                    }}
                    className="block max-w-full truncate font-mono font-medium text-slate-800 hover:text-sky-600 dark:text-slate-200 dark:hover:text-sky-400"
                  >
                    {item.url}
                  </button>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {item.strategy} · {item.mode === 'direct-probe' ? 'Direct Probe' : 'Lighthouse v5'} · {timeAgo(item.fetchedAt)}
                  </p>
                </div>
                {item.performanceScore !== null && (
                  <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    <span>Perf {item.performanceScore}</span>
                    {item.seoScore !== null && <span>SEO {item.seoScore}</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
