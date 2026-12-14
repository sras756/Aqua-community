import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Gauge, ShieldCheck, Zap } from 'lucide-react';
import { SeoHead } from '../components/seo/SeoHead';
import { PageSpeedAnalyzer } from '../components/dev/PageSpeedAnalyzer';

export function PageSpeedPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <SeoHead
        title="PageSpeed Insights & Performance Lab"
        description="Audit live Core Web Vitals, Lighthouse Performance, Accessibility, Best Practices, and SEO scores using Google PageSpeed Insights v5."
      />

      <header className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            <Gauge className="h-4 w-4" />
            <span>Google PageSpeed Insights v5</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            PageSpeed Insights &amp; Web Vitals Lab
          </h1>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Measure real Lighthouse scores and Core Web Vitals for any public site, showcase deployment, or GitHub Pages URL. Works standalone in the browser with an optional Google PageSpeed API key.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://pagespeed.web.dev/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            pagespeed.web.dev
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Link
            to="/showcase"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Dev Showcase
          </Link>
        </div>
      </header>

      <PageSpeedAnalyzer />

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Zap className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>Core Web Vitals</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Inspect Largest Contentful Paint (LCP), First Contentful Paint (FCP), Cumulative Layout Shift (CLS), and Total Blocking Time (TBT).
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Own API Key Support</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Paste your own Google PageSpeed Insights API key if shared public quota is exhausted — stored strictly in browser local storage.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Gauge className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>Actionable Fixes</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Surface render-blocking assets, uncompressed payloads, and SEO opportunities directly from Google Lighthouse v5.
          </p>
        </div>
      </section>
    </div>
  );
}
