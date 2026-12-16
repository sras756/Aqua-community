import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Plus, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { DIVISION_META, type DivisionId } from '../shared/taxonomy';
import type { Community } from '../shared/types';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { SeoHead } from '../components/seo/SeoHead';
import { Select } from '../components/ui/AnimatedSelect';

export function CommunitiesPage() {
  const { profile, isAnonymous, loginWithGoogle, upgradeWithGoogle } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [communities, setCommunities] = useState<Community[]>([]);
  const [query, setQuery] = useState('');
  const [division, setDivision] = useState<'all' | DivisionId>('all');
  const [sort, setSort] = useState<'members' | 'activity' | 'new'>('members');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(searchParams.get('create') === '1');
  const [formDivision, setFormDivision] = useState<DivisionId>('technology');
  const [formCategory, setFormCategory] = useState<string>(DIVISION_META.technology.categories[0]);
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formVisibility, setFormVisibility] = useState<'public' | 'restricted' | 'private'>('public');
  const [formJoinPolicy, setFormJoinPolicy] = useState<'open' | 'approval_required'>('open');
  const [formPostApproval, setFormPostApproval] = useState(false);
  const [acceptedGuidelines, setAcceptedGuidelines] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCommunities = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ sort });
      if (division !== 'all') qs.set('division', division);
      if (query.trim()) qs.set('q', query.trim());
      const data = await apiFetch<{ communities: Community[] }>(`/api/communities?${qs.toString()}`);
      setCommunities(data.communities || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load communities right now.');
    } finally {
      setLoading(false);
    }
  }, [sort, division, query]);

  useEffect(() => {
    loadCommunities();
  }, [loadCommunities]);

  const handleOpenCreate = async () => {
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const data = await apiFetch<{ community: Community }>('/api/communities', {
        method: 'POST',
        body: JSON.stringify({
          slug: formSlug.trim().toLowerCase(),
          name: formName.trim(),
          division: formDivision,
          category: formCategory,
          description: formDesc.trim(),
          visibility: formVisibility,
          joinPolicy: formJoinPolicy,
          postApprovalRequired: formPostApproval,
          acceptedGuidelines,
        }),
      });
      setCreateOpen(false);
      navigate(`/c/${data.community.slug}`);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to create community');
    } finally {
      setSubmitting(false);
    }
  };

  const directoryTitle =
    division === 'all'
      ? 'Communities Directory — Entertainment & Tech Spaces'
      : `${DIVISION_META[division].label} Communities Directory`;

  return (
    <div className="space-y-6">
      <SeoHead
        title={directoryTitle}
        description="Browse active Aqua Community spaces across anime, manga, global dramas, vibe coding, software engineering, and indie game development."
      />
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0d1420]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Spaces Directory
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Communities Directory
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Browse Entertainment and Technology spaces or launch a new community.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
        >
          <Plus className="h-4 w-4" />
          Create Community
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter communities by name, slug, or topic..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-[#070b12]">
            {(['all', 'entertainment', 'technology'] as const).map((div) => (
              <button
                key={div}
                type="button"
                onClick={() => setDivision(div)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize whitespace-nowrap shrink-0 ${
                  division === div
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {div}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-[#070b12]">
            {(['members', 'activity', 'new'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSort(s)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize whitespace-nowrap shrink-0 ${
                  sort === s
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Directory Grid */}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={loadCommunities}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-[#0d1420] dark:text-red-300"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]" />
          ))}
        </div>
      ) : communities.length === 0 && !error ? (
        <EmptyState
          title="No communities found"
          description="Create the first community in Entertainment or Technology to get started."
          actionLabel="Create Community"
          onAction={handleOpenCreate}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {communities.map((com) => {
            const accent = com.accentColor && /^#[0-9a-fA-F]{6}$/.test(com.accentColor) ? com.accentColor : '#0284c7';
            const memberUnit = com.memberLabel?.trim() || 'members';
            return (
              <Link
                key={com.id}
                to={`/c/${com.slug}`}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420]"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span
                      className="inline-block h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: accent }}
                      aria-hidden="true"
                    />
                    <span className="capitalize">{com.division}</span>
                    <span aria-hidden="true">·</span>
                    <span>{com.category}</span>
                  </div>
                  <h2 className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {com.name}
                  </h2>
                  <p className="font-mono text-xs text-slate-500 dark:text-slate-400">c/{com.slug}</p>
                  <p className="mt-2 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">
                    {com.description}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums dark:border-slate-800 dark:text-slate-400">
                  <span>{com.memberCount} {memberUnit} · {com.postCount} posts</span>
                  {com.membershipStatus === 'active' && (
                    <span className="font-medium" style={{ color: accent }}>Joined</span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Create Community Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a Community"
        maxWidth="max-w-lg"
      >
        {isAnonymous ? (
          <div className="space-y-4 py-3 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Launching and moderating a community requires a verified Google account. Link Google now to upgrade your guest session without losing your saved activity.
            </p>
            <div className="flex justify-center">
              <GoogleSignInButton label="Link Google Account" onClick={upgradeWithGoogle} />
            </div>
          </div>
        ) : (
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Division
              </label>
              <Select
                value={formDivision}
                onChange={(e) => {
                  const nextDiv = e.target.value as DivisionId;
                  setFormDivision(nextDiv);
                  setFormCategory(DIVISION_META[nextDiv].categories[0]);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              >
                <option value="entertainment">Entertainment</option>
                <option value="technology">Technology</option>
              </Select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Category
              </label>
              <Select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              >
                {DIVISION_META[formDivision].categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Community Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={formName}
                onChange={(e) => {
                  const val = e.target.value;
                  setFormName(val);
                  if (!formSlug || formSlug === formName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')) {
                    setFormSlug(val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32));
                  }
                }}
                placeholder="Vibe Coders Guild"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Slug (c/slug)
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={32}
                pattern="^[a-z0-9-]+$"
                value={formSlug}
                onChange={(e) => setFormSlug(e.target.value.toLowerCase())}
                placeholder="vibe-coders"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Description
            </label>
            <textarea
              rows={3}
              required
              minLength={10}
              maxLength={500}
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="What is this community about?"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Visibility
              </label>
              <Select
                value={formVisibility}
                onChange={(e) => setFormVisibility(e.target.value as any)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              >
                <option value="public">Public (anyone can view)</option>
                <option value="restricted">Restricted (members post)</option>
                <option value="private">Private (members only)</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Join Policy
              </label>
              <Select
                value={formJoinPolicy}
                onChange={(e) => setFormJoinPolicy(e.target.value as any)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              >
                <option value="open">Open (instant join)</option>
                <option value="approval_required">Approval Required</option>
              </Select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={formPostApproval}
              onChange={(e) => setFormPostApproval(e.target.checked)}
              className="rounded border-slate-300"
            />
            Require moderator approval before new posts appear
          </label>

          <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              required
              checked={acceptedGuidelines}
              onChange={(e) => setAcceptedGuidelines(e.target.checked)}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              I accept the{' '}
              <Link to="/guidelines" className="text-sky-600 hover:underline dark:text-sky-400">
                Aqua Community Guidelines
              </Link>{' '}
              and agree to moderate this space responsibly.
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500"
            >
              {submitting ? 'Creating...' : 'Create Community'}
            </button>
          </div>
        </form>
        )}
      </Modal>
    </div>
  );
}
