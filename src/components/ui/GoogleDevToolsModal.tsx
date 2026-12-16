import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Code2,
  ExternalLink,
  Gauge,
  Globe,
  Lock,
  Monitor,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Wrench,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { PSI_API_KEY_STORAGE } from '../dev/PageSpeedAnalyzer';
import { isSafeHttpUrl } from '../../shared/validators';
import { GoogleSignInButton } from './GoogleSignInButton';
import { MarkdownRenderer } from './MarkdownRenderer';
import { Modal } from './Modal';
import { Select } from './AnimatedSelect';

export type GoogleDevToolTab =
  | 'pagespeed'
  | 'headers'
  | 'endpoint'
  | 'osv'
  | 'docs'
  | 'utilities';

interface GoogleDevToolsModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: GoogleDevToolTab;
  initialUrl?: string;
  initialProjectTitle?: string;
}

interface LighthousePageSpeedResult {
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

interface DirectProbeResult {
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

type PageSpeedResponse = LighthousePageSpeedResult | DirectProbeResult;

interface EndpointTestResult {
  method: 'GET' | 'HEAD' | 'OPTIONS';
  finalUrl: string;
  status: number;
  statusText: string;
  ttfbMs: number;
  totalMs: number;
  bytes: number;
  isJson: boolean;
  headers: Array<{ key: string; value: string }>;
  bodyPreview: string;
  testedAt: string;
}

interface OsvResult {
  ecosystem: string;
  packageName: string;
  version: string | null;
  totalFound: number;
  vulnerabilities: Array<{
    id: string;
    aliases: string[];
    summary: string;
    severity: string;
    published: string;
    modified: string;
    fixedVersions: string[];
    advisoryUrl: string;
  }>;
  checkedAt: string;
}

interface DocsSearchResult {
  answer: string;
  sources: Array<{ title: string; uri: string }>;
  searchQueries: string[];
  generatedAt: string;
}

const ECOSYSTEMS = [
  'npm',
  'PyPI',
  'Go',
  'crates.io',
  'Maven',
  'RubyGems',
  'NuGet',
  'Packagist',
] as const;

function scoreBadgeTone(score: number | null): string {
  if (score === null) {
    return 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
  }
  if (score >= 90) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300';
  }
  if (score >= 50) {
    return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300';
  }
  return 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function decodeBase64Url(segment: string): string {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=');
  return decodeURIComponent(
    Array.from(atob(padded))
      .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
      .join(''),
  );
}

function DirectProbeSummary({ probe }: { probe: DirectProbeResult }) {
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
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Server TTFB</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {probe.ttfbMs} ms
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Transfer</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {probe.totalMs} ms
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">HTML Payload</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatBytes(probe.bytesTransferred)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Compression</p>
          <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
            {probe.compression}
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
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
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700 shrink-0 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Set
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-400 shrink-0 dark:text-slate-500">
                    <XCircle className="h-3.5 w-3.5" /> Missing
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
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
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-400">
              <span>H1: {probe.seoAndHtml.h1Count}</span>
              <span>
                Images: {probe.seoAndHtml.imgCount} ({probe.seoAndHtml.imgMissingAlt} missing alt)
              </span>
              <span>Scripts: {probe.seoAndHtml.scriptCount}</span>
              <span>JSON-LD: {probe.seoAndHtml.hasJsonLd ? 'Yes' : 'No'}</span>
            </div>
            {probe.seoAndHtml.canonical && (
              <p className="truncate font-mono text-[11px] text-sky-700 dark:text-sky-400">
                Canonical: {probe.seoAndHtml.canonical}
              </p>
            )}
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
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900"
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

export function GoogleDevToolsModal({
  open,
  onClose,
  initialTab = 'pagespeed',
  initialUrl = '',
  initialProjectTitle = '',
}: GoogleDevToolsModalProps) {
  const { firebaseUser, loginWithGoogle } = useAuth();
  const [activeTab, setActiveTab] = useState<GoogleDevToolTab>(initialTab);

  // PageSpeed Insights State
  const [psiUrl, setPsiUrl] = useState(initialUrl);
  const [psiStrategy, setPsiStrategy] = useState<'mobile' | 'desktop'>('mobile');
  const [psiLoading, setPsiLoading] = useState(false);
  const [psiError, setPsiError] = useState('');
  const [psiResult, setPsiResult] = useState<PageSpeedResponse | null>(null);

  // Headers & SEO Inspector State
  const [headersUrl, setHeadersUrl] = useState(initialUrl);
  const [headersLoading, setHeadersLoading] = useState(false);
  const [headersError, setHeadersError] = useState('');
  const [headersResult, setHeadersResult] = useState<DirectProbeResult | null>(null);

  // API Endpoint Tester State
  const [epUrl, setEpUrl] = useState(initialUrl);
  const [epMethod, setEpMethod] = useState<'GET' | 'HEAD' | 'OPTIONS'>('GET');
  const [epLoading, setEpLoading] = useState(false);
  const [epError, setEpError] = useState('');
  const [epResult, setEpResult] = useState<EndpointTestResult | null>(null);

  // Google OSV Security State
  const [osvEcosystem, setOsvEcosystem] = useState<string>('npm');
  const [osvPackage, setOsvPackage] = useState('');
  const [osvVersion, setOsvVersion] = useState('');
  const [osvLoading, setOsvLoading] = useState(false);
  const [osvError, setOsvError] = useState('');
  const [osvResult, setOsvResult] = useState<OsvResult | null>(null);

  // Google Search Grounded Docs State
  const [docsQuery, setDocsQuery] = useState('');
  const [docsUrl, setDocsUrl] = useState('');
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState('');
  const [docsResult, setDocsResult] = useState<DocsSearchResult | null>(null);

  // Client-side Developer Utilities State
  const [utilTool, setUtilTool] = useState<'json' | 'jwt' | 'regex' | 'hash'>('json');
  const [jsonInput, setJsonInput] = useState('');
  const [jwtInput, setJwtInput] = useState('');
  const [regexPattern, setRegexPattern] = useState('');
  const [regexFlags, setRegexFlags] = useState('g');
  const [regexText, setRegexText] = useState('');
  const [hashInput, setHashInput] = useState('');
  const [hashDigest, setHashDigest] = useState('');

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    if (initialUrl) {
      setPsiUrl(initialUrl);
      setHeadersUrl(initialUrl);
      setEpUrl(initialUrl);
      setPsiResult(null);
      setPsiError('');
      setHeadersResult(null);
      setHeadersError('');
    }
  }, [open, initialTab, initialUrl]);

  useEffect(() => {
    if (!hashInput) {
      setHashDigest('');
      return;
    }
    let cancelled = false;
    const compute = async () => {
      const encoded = new TextEncoder().encode(hashInput);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      if (cancelled) return;
      const bytes = Array.from(new Uint8Array(digest));
      const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
      const b64 = btoa(String.fromCharCode(...bytes));
      setHashDigest(`HEX: ${hex}\nSRI: sha256-${b64}`);
    };
    void compute();
    return () => {
      cancelled = true;
    };
  }, [hashInput]);

  const jsonFormatted = useMemo(() => {
    if (!jsonInput.trim()) return { ok: true, output: '' };
    try {
      const parsed = JSON.parse(jsonInput);
      return { ok: true, output: JSON.stringify(parsed, null, 2) };
    } catch (err: any) {
      return { ok: false, output: err?.message || 'Invalid JSON' };
    }
  }, [jsonInput]);

  const jwtDecoded = useMemo(() => {
    const trimmed = jwtInput.trim();
    if (!trimmed) return null;
    const parts = trimmed.split('.');
    if (parts.length < 2) {
      return { error: 'Enter a JWT with header.payload[.signature] segments.' };
    }
    try {
      const header = JSON.parse(decodeBase64Url(parts[0]));
      const payload = JSON.parse(decodeBase64Url(parts[1]));
      return { header, payload, hasSignature: Boolean(parts[2]) };
    } catch {
      return { error: 'Unable to Base64URL-decode JWT header or payload.' };
    }
  }, [jwtInput]);

  const regexMatches = useMemo(() => {
    if (!regexPattern) return { error: '', matches: [] as string[] };
    try {
      const safeFlags = regexFlags.includes('g') ? regexFlags : `${regexFlags}g`;
      const rx = new RegExp(regexPattern, safeFlags);
      const found: string[] = [];
      let m: RegExpExecArray | null;
      let guard = 0;
      while ((m = rx.exec(regexText)) !== null && guard < 100) {
        found.push(m[0] === '' ? '(empty match)' : m[0]);
        if (m[0] === '') rx.lastIndex += 1;
        guard += 1;
      }
      return { error: '', matches: found };
    } catch (err: any) {
      return { error: err?.message || 'Invalid regular expression', matches: [] };
    }
  }, [regexPattern, regexFlags, regexText]);

  const runPageSpeedAudit = async (forceRefresh = false) => {
    if (!psiUrl.trim()) return;
    setPsiLoading(true);
    setPsiError('');
    setPsiResult(null);
    try {
      const savedPsiKey =
        typeof window !== 'undefined' ? window.localStorage.getItem(PSI_API_KEY_STORAGE) || '' : '';
      const data = await apiFetch<PageSpeedResponse>('/api/dev-tools/pagespeed', {
        method: 'POST',
        body: JSON.stringify({
          url: psiUrl.trim(),
          strategy: psiStrategy,
          forceRefresh,
          ...(savedPsiKey.trim() ? { apiKey: savedPsiKey.trim() } : {}),
        }),
      });
      setPsiResult(data);
    } catch (err: any) {
      setPsiError(err?.message || 'Unable to run Google PageSpeed Insights audit.');
    } finally {
      setPsiLoading(false);
    }
  };

  const handleRunPageSpeed = async (e: React.FormEvent) => {
    e.preventDefault();
    await runPageSpeedAudit(false);
  };

  const handleRunHeadersSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!headersUrl.trim()) return;
    setHeadersLoading(true);
    setHeadersError('');
    setHeadersResult(null);
    try {
      const data = await apiFetch<DirectProbeResult>('/api/dev-tools/headers-seo', {
        method: 'POST',
        body: JSON.stringify({ url: headersUrl.trim() }),
      });
      setHeadersResult(data);
    } catch (err: any) {
      setHeadersError(err?.message || 'Unable to inspect HTTP headers & SEO metadata.');
    } finally {
      setHeadersLoading(false);
    }
  };

  const handleRunEndpointTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!epUrl.trim()) return;
    setEpLoading(true);
    setEpError('');
    setEpResult(null);
    try {
      const data = await apiFetch<EndpointTestResult>('/api/dev-tools/endpoint-tester', {
        method: 'POST',
        body: JSON.stringify({ url: epUrl.trim(), method: epMethod }),
      });
      setEpResult(data);
    } catch (err: any) {
      setEpError(err?.message || 'Endpoint request failed.');
    } finally {
      setEpLoading(false);
    }
  };

  const handleRunOsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!osvPackage.trim()) return;
    setOsvLoading(true);
    setOsvError('');
    setOsvResult(null);
    try {
      const data = await apiFetch<OsvResult>('/api/dev-tools/osv', {
        method: 'POST',
        body: JSON.stringify({
          ecosystem: osvEcosystem,
          packageName: osvPackage.trim(),
          version: osvVersion.trim(),
        }),
      });
      setOsvResult(data);
    } catch (err: any) {
      setOsvError(err?.message || 'Unable to query Google OSV vulnerability database.');
    } finally {
      setOsvLoading(false);
    }
  };

  const handleRunDocsSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docsQuery.trim()) return;
    setDocsLoading(true);
    setDocsError('');
    setDocsResult(null);
    try {
      const data = await apiFetch<DocsSearchResult>('/api/dev-tools/docs-search', {
        method: 'POST',
        body: JSON.stringify({
          query: docsQuery.trim(),
          docUrl: docsUrl.trim(),
        }),
      });
      setDocsResult(data);
    } catch (err: any) {
      setDocsError(err?.message || 'Unable to complete Google Search-grounded docs lookup.');
    } finally {
      setDocsLoading(false);
    }
  };

  const tabs: Array<{ id: GoogleDevToolTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'pagespeed', label: 'PageSpeed & Perf', icon: Gauge },
    { id: 'headers', label: 'Headers & SEO', icon: Lock },
    { id: 'endpoint', label: 'API Probe', icon: Activity },
    { id: 'osv', label: 'OSV Security', icon: ShieldCheck },
    { id: 'docs', label: 'Dev Docs Search', icon: BookOpen },
    { id: 'utilities', label: 'Dev Utilities', icon: Code2 },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        initialProjectTitle
          ? `Developer Toolkit — ${initialProjectTitle}`
          : 'Developer Toolkit & Google Services'
      }
      maxWidth="max-w-4xl"
    >
      {!firebaseUser && activeTab !== 'utilities' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            {tabs.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    activeTab === t.id
                      ? 'bg-sky-600 text-white dark:bg-sky-500'
                      : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
            <Wrench className="mx-auto h-8 w-8 text-sky-600 dark:text-sky-400" />
            <p className="mt-2 text-sm font-medium text-slate-900 dark:text-slate-100">
              Sign in to run live network audits &amp; lookups
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Run PageSpeed &amp; Direct HTTP probes, inspect security headers, probe REST endpoints, scan OSV packages, and search docs — or use Dev Utilities offline above.
            </p>
            <div className="mt-4 flex justify-center">
              <GoogleSignInButton onClick={loginWithGoogle} />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            {tabs.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    activeTab === t.id
                      ? 'bg-sky-600 text-white dark:bg-sky-500'
                      : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Tab 1: PageSpeed & Direct Probe */}
          {activeTab === 'pagespeed' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <p>
                  Audits public websites with{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Google PageSpeed Insights v5
                  </span>{' '}
                  (6h cached) with optional API key support on the full PageSpeed page.
                </p>
                <Link
                  to="/pagespeed"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline shrink-0 dark:text-sky-400"
                >
                  Open PageSpeed Lab
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>

              <form onSubmit={handleRunPageSpeed} className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Globe className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="url"
                      required
                      value={psiUrl}
                      onChange={(e) => setPsiUrl(e.target.value)}
                      placeholder="https://example.github.io/my-project"
                      className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setPsiStrategy('mobile')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                        psiStrategy === 'mobile'
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      Mobile
                    </button>
                    <button
                      type="button"
                      onClick={() => setPsiStrategy('desktop')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                        psiStrategy === 'desktop'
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
                    disabled={psiLoading}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap shrink-0 dark:bg-sky-500"
                  >
                    <Gauge className="h-4 w-4" />
                    {psiLoading ? 'Auditing...' : 'Run Audit'}
                  </button>
                </div>
              </form>

              {psiError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {psiError}
                </div>
              )}

              {psiResult && psiResult.mode === 'direct-probe' && (
                <DirectProbeSummary probe={psiResult} />
              )}

              {psiResult && psiResult.mode !== 'direct-probe' && (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                  {(psiResult.quotaFallbackReason || psiResult.cached) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
                      <span>
                        {psiResult.quotaFallbackReason ||
                          `Serving cached PageSpeed report (${psiResult.cachedAt ? new Date(psiResult.cachedAt).toLocaleString() : 'recent'}).`}
                      </span>
                      <button
                        type="button"
                        onClick={() => void runPageSpeedAudit(true)}
                        disabled={psiLoading}
                        className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline dark:text-sky-300"
                      >
                        <RefreshCw className="h-3 w-3" /> Refresh Live
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="truncate font-mono text-slate-700 dark:text-slate-300">
                      {psiResult.finalUrl}
                    </span>
                    <span>
                      Lighthouse {psiResult.lighthouseVersion || 'v12'} · {psiResult.strategy}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      ['Performance', psiResult.scores.performance],
                      ['Accessibility', psiResult.scores.accessibility],
                      ['Best Practices', psiResult.scores.bestPractices],
                      ['SEO', psiResult.scores.seo],
                    ].map(([label, score]) => (
                      <div
                        key={String(label)}
                        className={`rounded-lg border p-3 text-center ${scoreBadgeTone(
                          score as number | null,
                        )}`}
                      >
                        <p className="font-mono text-2xl font-bold tabular-nums">
                          {score !== null ? score : '—'}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium">{label}</p>
                      </div>
                    ))}
                  </div>

                  {psiResult.vitals.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Core Web Vitals &amp; Lab Metrics
                      </p>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {psiResult.vitals.map((v) => (
                          <div
                            key={v.id}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
                          >
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {v.label}
                            </p>
                            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                              {v.displayValue}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {psiResult.opportunities.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Top Optimization Opportunities
                      </p>
                      <ul className="space-y-1.5 text-xs">
                        {psiResult.opportunities.map((opp) => (
                          <li
                            key={opp.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900"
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
            </div>
          )}

          {/* Tab 2: Live HTTP Headers, Security & SEO Inspector */}
          {activeTab === 'headers' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Inspect live HTTP response timing, security headers (HSTS, CSP, X-Frame-Options), compression, OpenGraph metadata, and accessibility signals with zero third-party rate limits.
              </p>

              <form onSubmit={handleRunHeadersSeo} className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Globe className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="url"
                    required
                    value={headersUrl}
                    onChange={(e) => setHeadersUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  disabled={headersLoading}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap shrink-0 dark:bg-sky-500"
                >
                  <Lock className="h-4 w-4" />
                  {headersLoading ? 'Inspecting...' : 'Inspect Site'}
                </button>
              </form>

              {headersError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {headersError}
                </div>
              )}

              {headersResult && <DirectProbeSummary probe={headersResult} />}
            </div>
          )}

          {/* Tab 3: Live API Endpoint Probe */}
          {activeTab === 'endpoint' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Test public REST or JSON endpoints with safe <code className="font-mono">GET</code>, <code className="font-mono">HEAD</code>, or <code className="font-mono">OPTIONS</code> requests to inspect latency, status codes, CORS headers, and formatted JSON payloads.
              </p>

              <form onSubmit={handleRunEndpointTest} className="flex flex-col gap-2 sm:flex-row">
                <Select
                  value={epMethod}
                  onChange={(e) => setEpMethod(e.target.value as any)}
                  aria-label="HTTP Method"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="GET">GET</option>
                  <option value="HEAD">HEAD</option>
                  <option value="OPTIONS">OPTIONS</option>
                </Select>
                <input
                  type="url"
                  required
                  value={epUrl}
                  onChange={(e) => setEpUrl(e.target.value)}
                  placeholder="https://api.github.com/zen"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={epLoading}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap shrink-0 dark:bg-sky-500"
                >
                  <Activity className="h-4 w-4" />
                  {epLoading ? 'Probing...' : 'Send Probe'}
                </button>
              </form>

              {epError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {epError}
                </div>
              )}

              {epResult && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3 font-mono">
                      <span
                        className={`font-bold ${
                          epResult.status >= 200 && epResult.status < 300
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {epResult.method} {epResult.status} {epResult.statusText}
                      </span>
                      <span className="text-slate-500 tabular-nums">TTFB {epResult.ttfbMs} ms</span>
                      <span className="text-slate-500 tabular-nums">Total {epResult.totalMs} ms</span>
                      <span className="text-slate-500 tabular-nums">{formatBytes(epResult.bytes)}</span>
                    </div>
                  </div>

                  {epResult.headers.length > 0 && (
                    <details className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                      <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-300">
                        Response Headers ({epResult.headers.length})
                      </summary>
                      <div className="mt-2 max-h-40 space-y-1 overflow-y-auto font-mono text-[11px]">
                        {epResult.headers.map((h, i) => (
                          <div key={`${h.key}-${i}`} className="flex gap-2">
                            <span className="font-semibold text-slate-600 dark:text-slate-400">
                              {h.key}:
                            </span>
                            <span className="break-all text-slate-800 dark:text-slate-200">{h.value}</span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  {epResult.bodyPreview && (
                    <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] text-slate-100 dark:border-slate-800">
                      {epResult.bodyPreview}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Google OSV Security Scanner */}
          {activeTab === 'osv' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Check open-source dependencies for known CVEs and security advisories using{' '}
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Google OSV (osv.dev)
                </span>
                .
              </p>

              <form onSubmit={handleRunOsv} className="grid gap-2 sm:grid-cols-[140px_1fr_140px_auto]">
                <Select
                  value={osvEcosystem}
                  onChange={(e) => setOsvEcosystem(e.target.value)}
                  aria-label="Package ecosystem"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {ECOSYSTEMS.map((eco) => (
                    <option key={eco} value={eco}>
                      {eco}
                    </option>
                  ))}
                </Select>
                <input
                  type="text"
                  required
                  value={osvPackage}
                  onChange={(e) => setOsvPackage(e.target.value)}
                  placeholder="Package name (e.g. express, django)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={osvVersion}
                  onChange={(e) => setOsvVersion(e.target.value)}
                  placeholder="Version (optional)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={osvLoading}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap shrink-0 dark:bg-sky-500"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {osvLoading ? 'Scanning...' : 'Scan'}
                </button>
              </form>

              {osvError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {osvError}
                </div>
              )}

              {osvResult && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {osvResult.totalFound === 0 ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      )}
                      <span>
                        {osvResult.ecosystem}: {osvResult.packageName}
                        {osvResult.version ? `@${osvResult.version}` : ''}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                      {osvResult.totalFound} {osvResult.totalFound === 1 ? 'advisory' : 'advisories'} found
                    </span>
                  </div>

                  {osvResult.totalFound === 0 ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-300">
                      No known vulnerabilities reported in Google OSV for this query.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {osvResult.vulnerabilities.map((v) => (
                        <div
                          key={v.id}
                          className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-red-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
                                {v.id}
                              </span>
                              {v.aliases.slice(0, 2).map((al) => (
                                <span
                                  key={al}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                >
                                  {al}
                                </span>
                              ))}
                              {v.severity && (
                                <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                  {v.severity}
                                </span>
                              )}
                            </div>
                            <a
                              href={v.advisoryUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                            >
                              OSV Details
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                          <p className="mt-1.5 text-slate-700 dark:text-slate-300">{v.summary}</p>
                          {v.fixedVersions.length > 0 && (
                            <p className="mt-1.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                              Fixed in: {v.fixedVersions.join(', ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tab 5: Google Search Grounded Dev Docs */}
          {activeTab === 'docs' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Look up current SDK APIs, framework releases, and documentation powered by{' '}
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Gemini with Google Search Grounding
                </span>
                .
              </p>

              <form onSubmit={handleRunDocsSearch} className="space-y-2.5">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={docsQuery}
                      onChange={(e) => setDocsQuery(e.target.value)}
                      placeholder="e.g. Firebase Firestore composite index query rules"
                      className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={docsLoading}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap shrink-0 dark:bg-sky-500"
                  >
                    <BookOpen className="h-4 w-4" />
                    {docsLoading ? 'Searching...' : 'Search Docs'}
                  </button>
                </div>
                <input
                  type="url"
                  value={docsUrl}
                  onChange={(e) => setDocsUrl(e.target.value)}
                  placeholder="Optional official documentation URL to inspect (https://...)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </form>

              {docsError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {docsError}
                </div>
              )}

              {docsResult && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                  <div className="max-h-72 overflow-y-auto pr-1 text-sm text-slate-800 dark:text-slate-200">
                    <MarkdownRenderer content={docsResult.answer} />
                  </div>

                  {docsResult.sources.length > 0 && (
                    <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Grounded Google Search Sources
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {docsResult.sources.map((src) =>
                          isSafeHttpUrl(src.uri) ? (
                            <a
                              key={src.uri}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
                            >
                              <span className="truncate">{src.title}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          ) : null,
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tab 6: Client-side Developer Utilities */}
          {activeTab === 'utilities' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'json', label: 'JSON Formatter' },
                  { id: 'jwt', label: 'JWT Inspector' },
                  { id: 'regex', label: 'Regex Tester' },
                  { id: 'hash', label: 'SHA-256 / SRI Hash' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setUtilTool(item.id as any)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      utilTool === item.id
                        ? 'bg-slate-900 text-white dark:bg-sky-600'
                        : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {utilTool === 'json' && (
                <div className="grid gap-3 md:grid-cols-2">
                  <textarea
                    rows={8}
                    value={jsonInput}
                    onChange={(e) => setJsonInput(e.target.value)}
                    placeholder="Paste raw JSON payload to format and validate..."
                    className="w-full rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <pre
                    className={`max-h-56 overflow-auto rounded-lg border p-3 font-mono text-xs ${
                      jsonFormatted.ok
                        ? 'border-slate-200 bg-slate-950 text-slate-100 dark:border-slate-800'
                        : 'border-red-300 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
                    }`}
                  >
                    {jsonFormatted.output || 'Formatted output appears here...'}
                  </pre>
                </div>
              )}

              {utilTool === 'jwt' && (
                <div className="space-y-3">
                  <textarea
                    rows={3}
                    value={jwtInput}
                    onChange={(e) => setJwtInput(e.target.value)}
                    placeholder="Paste a JWT token (header.payload.signature) to decode locally in your browser..."
                    className="w-full rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  {jwtDecoded && 'error' in jwtDecoded ? (
                    <p className="text-xs text-red-600 dark:text-red-400">{jwtDecoded.error}</p>
                  ) : jwtDecoded ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      <div>
                        <p className="mb-1 text-[11px] font-semibold text-slate-500">Header</p>
                        <pre className="max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-sky-300">
                          {JSON.stringify(jwtDecoded.header, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <p className="mb-1 text-[11px] font-semibold text-slate-500">Payload</p>
                        <pre className="max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                          {JSON.stringify(jwtDecoded.payload, null, 2)}
                        </pre>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}

              {utilTool === 'regex' && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={regexPattern}
                      onChange={(e) => setRegexPattern(e.target.value)}
                      placeholder="Regular expression pattern (e.g. \b[A-Z0-9_]{3,}\b)"
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={regexFlags}
                      onChange={(e) => setRegexFlags(e.target.value)}
                      placeholder="Flags"
                      className="w-20 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <textarea
                    rows={4}
                    value={regexText}
                    onChange={(e) => setRegexText(e.target.value)}
                    placeholder="Test string..."
                    className="w-full rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  {regexMatches.error ? (
                    <p className="text-xs text-red-600 dark:text-red-400">{regexMatches.error}</p>
                  ) : (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/40">
                      <p className="font-semibold text-slate-700 dark:text-slate-300">
                        Matches ({regexMatches.matches.length})
                      </p>
                      {regexMatches.matches.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px]">
                          {regexMatches.matches.map((m, idx) => (
                            <span
                              key={`${m}-${idx}`}
                              className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {utilTool === 'hash' && (
                <div className="space-y-3">
                  <textarea
                    rows={4}
                    value={hashInput}
                    onChange={(e) => setHashInput(e.target.value)}
                    placeholder="Enter text or asset snippet to compute SHA-256 hex digest and Subresource Integrity (SRI) hash..."
                    className="w-full rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  {hashDigest && (
                    <pre className="overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-slate-100">
                      {hashDigest}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
