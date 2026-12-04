import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Gauge,
  Globe,
  Monitor,
  Search,
  ShieldCheck,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { isSafeHttpUrl } from '../../shared/validators';
import { GoogleSignInButton } from './GoogleSignInButton';
import { MarkdownRenderer } from './MarkdownRenderer';
import { Modal } from './Modal';

export type GoogleDevToolTab = 'pagespeed' | 'osv' | 'docs';

interface GoogleDevToolsModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: GoogleDevToolTab;
  initialUrl?: string;
  initialProjectTitle?: string;
}

interface PageSpeedResult {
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
  const [psiResult, setPsiResult] = useState<PageSpeedResult | null>(null);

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

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    if (initialUrl) {
      setPsiUrl(initialUrl);
      setPsiResult(null);
      setPsiError('');
    }
  }, [open, initialTab, initialUrl]);

  const handleRunPageSpeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!psiUrl.trim()) return;
    setPsiLoading(true);
    setPsiError('');
    setPsiResult(null);
    try {
      const data = await apiFetch<PageSpeedResult>('/api/dev-tools/pagespeed', {
        method: 'POST',
        body: JSON.stringify({
          url: psiUrl.trim(),
          strategy: psiStrategy,
        }),
      });
      setPsiResult(data);
    } catch (err: any) {
      setPsiError(err?.message || 'Unable to run Google PageSpeed Insights audit.');
    } finally {
      setPsiLoading(false);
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        initialProjectTitle
          ? `Google Developer Tools — ${initialProjectTitle}`
          : 'Google Developer Tools'
      }
      maxWidth="max-w-3xl"
    >
      {!firebaseUser ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
          <Wrench className="mx-auto h-8 w-8 text-sky-600 dark:text-sky-400" />
          <p className="mt-2 text-sm font-medium text-slate-900 dark:text-slate-100">
            Sign in to run live Google Developer audits &amp; lookups
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Audit live apps with Google PageSpeed Insights, scan dependencies with Google OSV, and search official docs with Google Search grounding.
          </p>
          <div className="mt-4 flex justify-center">
            <GoogleSignInButton onClick={loginWithGoogle} />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('pagespeed')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'pagespeed'
                  ? 'bg-sky-600 text-white dark:bg-sky-500'
                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Gauge className="h-3.5 w-3.5" />
              PageSpeed / Lighthouse
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('osv')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'osv'
                  ? 'bg-sky-600 text-white dark:bg-sky-500'
                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Google OSV Security
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('docs')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'docs'
                  ? 'bg-sky-600 text-white dark:bg-sky-500'
                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Google Dev Docs Search
            </button>
          </div>

          {/* Tab 1: Google PageSpeed Insights */}
          {activeTab === 'pagespeed' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Run a real Lighthouse &amp; Core Web Vitals audit via the{' '}
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Google PageSpeed Insights API v5
                </span>{' '}
                on any public website or Showcase deployment.
              </p>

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

              {psiResult && (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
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

          {/* Tab 2: Google OSV Security Scanner */}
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
                <select
                  value={osvEcosystem}
                  onChange={(e) => setOsvEcosystem(e.target.value)}
                  aria-label="Package ecosystem"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {ECOSYSTEMS.map((eco) => (
                    <option key={eco} value={eco}>
                      {eco}
                    </option>
                  ))}
                </select>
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

          {/* Tab 3: Google Search Grounded Dev Docs */}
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
        </div>
      )}
    </Modal>
  );
}
