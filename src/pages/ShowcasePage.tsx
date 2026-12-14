import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowBigUp,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderGit2,
  FolderPlus,
  Gauge,
  GitBranch,
  Github,
  Globe,
  Lock,
  MessageSquarePlus,
  Pencil,
  Plus,
  Rocket,
  Search,
  Star,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, isStaticHostingMode } from '../lib/api';
import { getInitials, timeAgo } from '../lib/format';
import { PROJECT_STATUSES, type ProjectStatus } from '../shared/taxonomy';
import { isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../shared/validators';
import type {
  DriveAttachment,
  GitHubRepoItem,
  GitHubUserSummary,
  ShowcaseProject,
} from '../shared/types';
import { DrivePickerModal } from '../components/ui/DrivePickerModal';
import { GoogleDevToolsModal, type GoogleDevToolTab } from '../components/ui/GoogleDevToolsModal';
import { EmptyState } from '../components/ui/EmptyState';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { MarkdownRenderer } from '../components/ui/MarkdownRenderer';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { SeoHead } from '../components/seo/SeoHead';
import { SaveToCollectionModal } from '../components/collections/SaveToCollectionModal';

const SHOWCASE_CATEGORIES = [
  'Web development',
  'Vibe Coding',
  'AI-assisted programming',
  'Indie games',
  'Open-source projects',
  'Android development',
  'iOS development',
  'Software engineering',
];

export function ShowcasePage() {
  const { profile, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ShowcaseProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'github' | 'manual'>('all');
  const [sort, setSort] = useState<'top' | 'new'>('top');

  // GitHub OAuth & Repo Publishing State (token kept strictly in React state)
  const [githubSessionToken, setGithubSessionToken] = useState('');
  const [githubUser, setGithubUser] = useState<GitHubUserSummary | null>(null);
  const [githubConfigured, setGithubConfigured] = useState<boolean | null>(null);
  const [githubCallbackUrl, setGithubCallbackUrl] = useState('');
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [githubRepos, setGithubRepos] = useState<GitHubRepoItem[]>([]);
  const [repoSearch, setRepoSearch] = useState('');
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [githubError, setGithubError] = useState('');
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepoItem | null>(null);
  const [enablePages, setEnablePages] = useState(true);
  const [pagesBranch, setPagesBranch] = useState('main');
  const [pagesPath, setPagesPath] = useState<'/' | '/docs'>('/');
  const [preparingSite, setPreparingSite] = useState(false);

  // Create / Edit Project Modal State
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ShowcaseProject | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pTagline, setPTagline] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pStack, setPStack] = useState('');
  const [pCategory, setPCategory] = useState('Web development');
  const [pStatus, setPStatus] = useState<ProjectStatus>('Released');
  const [pGithub, setPGithub] = useState('');
  const [pDemo, setPDemo] = useState('');
  const [pPublishedSite, setPPublishedSite] = useState('');
  const [pRepoFullName, setPRepoFullName] = useState<string | null>(null);
  const [pSourceType, setPSourceType] = useState<'manual' | 'github'>('manual');
  const [pDrive, setPDrive] = useState<DriveAttachment | null>(null);
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);
  const [savingProject, setSavingProject] = useState(false);
  const [projectFormError, setProjectFormError] = useState('');

  // Detail & Delete Confirmation
  const [detailProject, setDetailProject] = useState<ShowcaseProject | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShowcaseProject | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Google Developer Tools Modal
  const [devToolsOpen, setDevToolsOpen] = useState(false);
  const [devToolsTab, setDevToolsTab] = useState<GoogleDevToolTab>('pagespeed');
  const [devToolsUrl, setDevToolsUrl] = useState('');
  const [devToolsProjectTitle, setDevToolsProjectTitle] = useState('');
  const [collectTarget, setCollectTarget] = useState<ShowcaseProject | null>(null);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ sort });
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());
      if (categoryFilter) qs.set('category', categoryFilter);
      if (statusFilter) qs.set('status', statusFilter);
      if (sourceFilter !== 'all') qs.set('sourceType', sourceFilter);
      const data = await apiFetch<{ projects: ShowcaseProject[] }>(
        `/api/projects?${qs.toString()}`,
      );
      setProjects(data.projects || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load developer showcase.');
    } finally {
      setLoading(false);
    }
  }, [sort, searchQuery, categoryFilter, statusFilter, sourceFilter]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const loadGitHubStatus = useCallback(async (tokenOverride?: string) => {
    const token = tokenOverride ?? githubSessionToken;
    try {
      const data = await apiFetch<{
        configured: boolean;
        connected: boolean;
        user: GitHubUserSummary | null;
        callbackUrl: string;
      }>('/api/github/status', {
        headers: token ? { 'X-GitHub-Session': token } : undefined,
      });
      setGithubConfigured(data.configured);
      setGithubCallbackUrl(data.callbackUrl || '');
      if (data.connected && data.user) {
        setGithubUser(data.user);
      } else if (!token) {
        setGithubUser(null);
      }
    } catch {
      // Ignore transient status fetch issues
    }
  }, [githubSessionToken]);

  useEffect(() => {
    if (githubModalOpen) {
      void loadGitHubStatus();
    }
  }, [githubModalOpen, loadGitHubStatus]);

  const fetchGitHubRepos = useCallback(async (token: string) => {
    if (!token) return;
    setLoadingRepos(true);
    setGithubError('');
    try {
      const data = await apiFetch<{ repos: GitHubRepoItem[]; user: GitHubUserSummary }>(
        '/api/github/repos',
        {
          headers: { 'X-GitHub-Session': token },
        },
      );
      setGithubRepos(data.repos || []);
      if (data.user) setGithubUser(data.user);
    } catch (err: any) {
      setGithubError(err?.message || 'Failed to load GitHub repositories.');
    } finally {
      setLoadingRepos(false);
    }
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }
      if (event.data?.type === 'GITHUB_OAUTH_SUCCESS' && event.data?.sessionToken) {
        const token = String(event.data.sessionToken);
        setGithubSessionToken(token);
        setGithubUser(event.data.user || null);
        setGithubError('');
        void fetchGitHubRepos(token);
      } else if (event.data?.type === 'GITHUB_OAUTH_ERROR') {
        setGithubError(String(event.data.error || 'GitHub authorization failed.'));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [fetchGitHubRepos]);

  const handleConnectGitHub = async () => {
    setGithubError('');
    try {
      const data = await apiFetch<{ url: string; callbackUrl: string }>('/api/github/auth-url');
      if (data.callbackUrl) setGithubCallbackUrl(data.callbackUrl);
      const popup = window.open(data.url, 'github_oauth_popup', 'width=640,height=740');
      if (!popup) {
        setGithubError('Popup was blocked by your browser. Allow popups to connect GitHub.');
      }
    } catch (err: any) {
      setGithubError(err?.message || 'Unable to start GitHub authentication.');
    }
  };

  const handleDisconnectGitHub = async () => {
    if (githubSessionToken) {
      await apiFetch('/api/github/disconnect', {
        method: 'POST',
        headers: { 'X-GitHub-Session': githubSessionToken },
      }).catch(() => {});
    }
    setGithubSessionToken('');
    setGithubUser(null);
    setGithubRepos([]);
    setSelectedRepo(null);
  };

  const handlePrepareGitHubSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepo || !githubSessionToken) return;
    setPreparingSite(true);
    setGithubError('');
    try {
      const res = await apiFetch<{
        draft: {
          title: string;
          tagline: string;
          description: string;
          techStack: string[];
          category: string;
          status: ProjectStatus;
          githubUrl: string;
          demoUrl: string;
          publishedSiteUrl: string;
          githubRepoFullName: string;
          sourceType: 'github';
        };
      }>('/api/github/publish-site', {
        method: 'POST',
        headers: { 'X-GitHub-Session': githubSessionToken },
        body: JSON.stringify({
          owner: selectedRepo.owner,
          repo: selectedRepo.name,
          branch: pagesBranch.trim() || selectedRepo.defaultBranch,
          path: pagesPath,
          enablePages,
        }),
      });

      setEditingProject(null);
      setPTitle(res.draft.title);
      setPTagline(res.draft.tagline);
      setPDesc(res.draft.description);
      setPStack(res.draft.techStack.join(', '));
      setPCategory(res.draft.category);
      setPStatus(res.draft.status);
      setPGithub(res.draft.githubUrl);
      setPDemo(res.draft.demoUrl);
      setPPublishedSite(res.draft.publishedSiteUrl);
      setPRepoFullName(res.draft.githubRepoFullName);
      setPSourceType('github');
      setPDrive(null);
      setProjectFormError('');
      setGithubModalOpen(false);
      setProjectModalOpen(true);
    } catch (err: any) {
      setGithubError(err?.message || 'Unable to publish site from repository.');
    } finally {
      setPreparingSite(false);
    }
  };

  const openManualModal = (existing?: ShowcaseProject) => {
    setProjectFormError('');
    if (existing) {
      setEditingProject(existing);
      setPTitle(existing.title);
      setPTagline(existing.tagline);
      setPDesc(existing.description);
      setPStack(existing.techStack.join(', '));
      setPCategory(existing.category);
      setPStatus(existing.status);
      setPGithub(existing.githubUrl);
      setPDemo(existing.demoUrl);
      setPPublishedSite(existing.publishedSiteUrl || '');
      setPRepoFullName(existing.githubRepoFullName || null);
      setPSourceType(existing.sourceType || 'manual');
      setPDrive(existing.driveAttachment || null);
    } else {
      setEditingProject(null);
      setPTitle('');
      setPTagline('');
      setPDesc('');
      setPStack('');
      setPCategory('Web development');
      setPStatus('In Progress');
      setPGithub('');
      setPDemo('');
      setPPublishedSite('');
      setPRepoFullName(null);
      setPSourceType('manual');
      setPDrive(null);
    }
    setProjectModalOpen(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProject(true);
    setProjectFormError('');
    try {
      const techStack = pStack
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (techStack.length === 0) {
        throw new Error('Provide at least one technology or language.');
      }

      const payload = {
        title: pTitle.trim(),
        tagline: pTagline.trim(),
        description: pDesc.trim(),
        techStack,
        category: pCategory,
        status: pStatus,
        githubUrl: pGithub.trim(),
        demoUrl: pDemo.trim() || pPublishedSite.trim(),
        publishedSiteUrl: pPublishedSite.trim() || pDemo.trim(),
        githubRepoFullName: pRepoFullName,
        sourceType: pSourceType,
        driveAttachment: pDrive,
      };

      if (editingProject) {
        await apiFetch(`/api/projects/${editingProject.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/projects', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setProjectModalOpen(false);
      await loadProjects();
    } catch (err: any) {
      setProjectFormError(err?.message || 'Unable to save showcase project.');
    } finally {
      setSavingProject(false);
    }
  };

  const handleVote = async (project: ShowcaseProject) => {
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    const nextVal = project.userVote === 1 ? 0 : 1;
    await apiFetch('/api/votes', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'project', targetId: project.id, value: nextVal }),
    });
    await loadProjects();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/projects/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadProjects();
    } finally {
      setDeleting(false);
    }
  };

  const filteredRepos = githubRepos.filter((r) => {
    if (!repoSearch.trim()) return true;
    const q = repoSearch.trim().toLowerCase();
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.language.toLowerCase().includes(q)
    );
  });

  const showcaseTitle = categoryFilter
    ? `${categoryFilter} — Developer Showcase`
    : 'Developer Showcase — Published Sites & Apps';

  return (
    <div className="space-y-6">
      <SeoHead
        title={showcaseTitle}
        description="Discover live websites published via GitHub Pages, open-source developer tools, vibe-coded apps, and indie games built by Aqua Community creators."
      />
      {/* Editorial Header Banner */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="relative overflow-hidden bg-slate-900 p-5 sm:p-7">
          <div className="absolute inset-0 bg-gradient-to-br from-sky-900 via-slate-900 to-cyan-950" />
          <img
            src={`${import.meta.env.BASE_URL}src/assets/images/showcase_hero_banner_1797266523898.jpg`}
            alt="Aqua Developer Showcase"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
                <FolderGit2 className="h-4 w-4" />
                <span>Aqua Developer Showcase</span>
                <span aria-hidden="true">·</span>
                <span>GitHub Pages &amp; Builds</span>
              </div>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Published Websites &amp; Builder Projects
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                Publish live websites straight from your GitHub repositories with GitHub Pages or showcase open-source apps, tools, and indie games.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDevToolsTab('pagespeed');
                  setDevToolsUrl('');
                  setDevToolsProjectTitle('');
                  setDevToolsOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-slate-900/75 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-xs transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Wrench className="h-3.5 w-3.5 text-sky-300" />
                Dev Toolkit &amp; Audits
              </button>
              {profile ? (
                <>
                  <button
                    type="button"
                    onClick={() => setGithubModalOpen(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-600 whitespace-nowrap shrink-0"
                  >
                    <Github className="h-3.5 w-3.5" />
                    Publish via GitHub
                  </button>
                  <button
                    type="button"
                    onClick={() => openManualModal()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-slate-900/75 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-xs transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Project
                  </button>
                </>
              ) : (
                <GoogleSignInButton onClick={loginWithGoogle} />
              )}
            </div>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="grid gap-3 border-t border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(0,1fr))] dark:border-slate-800">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search sites, tech stack, creators..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as any)}
            aria-label="Filter by source"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">All Sources</option>
            <option value="github">GitHub Published Sites</option>
            <option value="manual">Manual Showcases</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="">All Categories</option>
            {SHOWCASE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="">All Statuses</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'top' | 'new')}
            aria-label="Sort showcases"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="top">Top Voted</option>
            <option value="new">Newest</option>
          </select>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Projects Grid */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          title="No showcase projects match your filters"
          description="Connect GitHub to publish a live repository website or submit a project showcase."
          actionLabel={profile ? 'Publish Site via GitHub' : undefined}
          onAction={profile ? () => setGithubModalOpen(true) : undefined}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((proj) => {
            const liveUrl = proj.publishedSiteUrl || proj.demoUrl;
            const canManage =
              profile && (profile.uid === proj.ownerUid || profile.role === 'admin');
            return (
              <article
                key={proj.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-sky-300 dark:border-slate-800 dark:bg-[#0d1420] dark:hover:border-sky-800"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      {proj.sourceType === 'github' && (
                        <>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                            <Github className="h-3 w-3" />
                            GitHub Site
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span className="font-semibold text-sky-700 dark:text-sky-400">
                        {proj.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{proj.category}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleVote(proj)}
                      aria-label={`Upvote ${proj.title}`}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs font-medium tabular-nums transition-colors ${
                        proj.userVote === 1
                          ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <ArrowBigUp className="h-4 w-4" />
                      {proj.score}
                    </button>
                  </div>

                  <h2 className="mt-2.5 text-base font-bold text-slate-900 dark:text-slate-100">
                    <button
                      type="button"
                      onClick={() => setDetailProject(proj)}
                      className="text-left hover:text-sky-600 dark:hover:text-sky-400"
                    >
                      {proj.title}
                    </button>
                  </h2>
                  <p className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-300">
                    {proj.tagline}
                  </p>
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {proj.description}
                  </p>

                  {proj.techStack.length > 0 && (
                    <p className="mt-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {proj.techStack.slice(0, 4).join(' · ')}
                    </p>
                  )}

                  {proj.driveAttachment && isSafeHttpUrl(proj.driveAttachment.webViewLink) && (
                    <a
                      href={proj.driveAttachment.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-sky-600 hover:underline dark:text-sky-400"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {proj.driveAttachment.name}
                    </a>
                  )}
                </div>

                <div className="mt-4 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <Link
                      to={`/u/${proj.ownerUsername}`}
                      className="flex items-center gap-2 font-medium text-slate-700 hover:underline dark:text-slate-300"
                    >
                      {proj.ownerAvatarUrl && isSafeAssetOrHttpUrl(proj.ownerAvatarUrl) ? (
                        <img
                          src={proj.ownerAvatarUrl}
                          alt={proj.ownerDisplayName}
                          referrerPolicy="no-referrer"
                          className="h-5 w-5 rounded-full object-cover"
                        />
                      ) : (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-[10px] font-semibold text-white">
                          {getInitials(proj.ownerDisplayName)}
                        </span>
                      )}
                      <span>@{proj.ownerUsername}</span>
                    </Link>
                    <span className="text-slate-400">{timeAgo(proj.createdAt)}</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setDetailProject(proj)}
                        className="font-medium text-slate-700 hover:text-sky-600 hover:underline dark:text-slate-300 dark:hover:text-sky-400"
                      >
                        Details
                      </button>
                      {liveUrl && isSafeHttpUrl(liveUrl) && (
                        <>
                          <a
                            href={liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-sky-600 hover:underline dark:text-sky-400"
                          >
                            <Globe className="h-3.5 w-3.5" />
                            Visit Site
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              setDevToolsUrl(liveUrl);
                              setDevToolsProjectTitle(proj.title);
                              setDevToolsOpen(true);
                            }}
                            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-sky-600 hover:underline dark:text-slate-300 dark:hover:text-sky-400"
                          >
                            <Gauge className="h-3.5 w-3.5" />
                            PageSpeed
                          </button>
                        </>
                      )}
                      {proj.githubUrl && isSafeHttpUrl(proj.githubUrl) && (
                        <a
                          href={proj.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:text-white"
                        >
                          <Github className="h-3.5 w-3.5" />
                          Repository
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setCollectTarget(proj)}
                        className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-sky-600 dark:text-slate-300 dark:hover:text-sky-400"
                      >
                        <FolderPlus className="h-3.5 w-3.5" />
                        Collect
                      </button>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1">
                        {profile?.uid === proj.ownerUid && (
                          <button
                            type="button"
                            onClick={() => openManualModal(proj)}
                            aria-label={`Edit ${proj.title}`}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(proj)}
                          aria-label={`Delete ${proj.title}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* GitHub Site Publishing Modal */}
      <Modal
        open={githubModalOpen}
        onClose={() => {
          setGithubModalOpen(false);
          setSelectedRepo(null);
        }}
        title="Publish Website from GitHub"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          {githubError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {githubError}
            </div>
          )}

          {githubConfigured === false && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              {isStaticHostingMode() ? (
                <div className="space-y-2">
                  <p className="font-semibold">Automated GitHub OAuth Unavailable on Static Hosting</p>
                  <p>
                    Serverless static hosting does not run the GitHub OAuth secret exchange. You can still showcase any live website URL immediately using the manual form.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setGithubModalOpen(false);
                      openManualModal();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Project Manually
                  </button>
                </div>
              ) : (
                <>
                  <p className="font-semibold">GitHub OAuth Setup Needed</p>
                  <p className="mt-1">
                    Configure <code className="font-mono">GITHUB_CLIENT_ID</code> and{' '}
                    <code className="font-mono">GITHUB_CLIENT_SECRET</code> in Settings &gt; Secrets, and add this Authorization Callback URL to your GitHub OAuth App:
                  </p>
                  {githubCallbackUrl && (
                    <p className="mt-2 break-all rounded border border-amber-300 bg-white/80 px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-100">
                      {githubCallbackUrl}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {!githubUser ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
              <Github className="mx-auto h-8 w-8 text-slate-700 dark:text-slate-200" />
              <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
                Connect your GitHub Account
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Authorize Aqua Community to read your repositories and configure GitHub Pages so you can publish live websites to the Developer Showcase.
              </p>
              <button
                type="button"
                onClick={handleConnectGitHub}
                disabled={githubConfigured === false}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-700"
              >
                <Github className="h-4 w-4" />
                Connect GitHub
              </button>
            </div>
          ) : selectedRepo ? (
            <form onSubmit={handlePrepareGitHubSite} className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                <div>
                  <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {selectedRepo.fullName}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {selectedRepo.description || 'No repository description'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRepo(null)}
                  className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  Change repo
                </button>
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                <input
                  type="checkbox"
                  checked={enablePages}
                  onChange={(e) => setEnablePages(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {selectedRepo.hasPages
                      ? 'Use existing GitHub Pages site'
                      : 'Enable GitHub Pages automatically'}
                  </span>
                  <span className="mt-0.5 block text-slate-500 dark:text-slate-400">
                    Publishes static site files from your selected branch to{' '}
                    <span className="font-mono">*.github.io</span>.
                  </span>
                </span>
              </label>

              {enablePages && !selectedRepo.hasPages && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Source Branch
                    </label>
                    <input
                      type="text"
                      required
                      value={pagesBranch}
                      onChange={(e) => setPagesBranch(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Source Folder
                    </label>
                    <select
                      value={pagesPath}
                      onChange={(e) => setPagesPath(e.target.value as '/' | '/docs')}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="/">/ (root)</option>
                      <option value="/docs">/docs</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedRepo(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={preparingSite}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  <Rocket className="h-3.5 w-3.5" />
                  {preparingSite ? 'Preparing Site...' : 'Continue to Showcase Details'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="flex items-center gap-2.5">
                  {githubUser.avatarUrl && (
                    <img
                      src={githubUser.avatarUrl}
                      alt={githubUser.login}
                      referrerPolicy="no-referrer"
                      className="h-7 w-7 rounded-full object-cover"
                    />
                  )}
                  <div className="text-xs">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {githubUser.name}
                    </p>
                    <p className="font-mono text-slate-500">@{githubUser.login}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDisconnectGitHub}
                  className="text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                >
                  Disconnect
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={repoSearch}
                  onChange={(e) => setRepoSearch(e.target.value)}
                  placeholder="Filter your repositories..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              {loadingRepos ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-16 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
                    />
                  ))}
                </div>
              ) : filteredRepos.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No matching GitHub repositories found.
                </p>
              ) : (
                <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {filteredRepos.map((repo) => (
                    <div
                      key={repo.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {repo.fullName}
                          </span>
                          {repo.isPrivate && (
                            <span className="inline-flex items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500 dark:border-slate-700">
                              <Lock className="h-2.5 w-2.5" /> Private
                            </span>
                          )}
                          {repo.hasPages && (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                              <CheckCircle2 className="h-2.5 w-2.5" /> Pages Live
                            </span>
                          )}
                        </div>
                        {repo.description && (
                          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                            {repo.description}
                          </p>
                        )}
                        <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400">
                          {repo.language && <span>{repo.language}</span>}
                          <span className="inline-flex items-center gap-1">
                            <GitBranch className="h-3 w-3" /> {repo.defaultBranch}
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Star className="h-3 w-3" /> {repo.stars}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRepo(repo);
                          setPagesBranch(repo.defaultBranch || 'main');
                          setEnablePages(!repo.isPrivate);
                        }}
                        className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0"
                      >
                        Select Repo
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Create / Edit Showcase Project Modal */}
      <Modal
        open={projectModalOpen}
        onClose={() => setProjectModalOpen(false)}
        title={editingProject ? 'Edit Showcase Project' : 'Publish to Developer Showcase'}
      >
        <form onSubmit={handleSaveProject} className="space-y-3">
          {projectFormError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {projectFormError}
            </div>
          )}

          <input
            type="text"
            required
            maxLength={80}
            placeholder="Project Title"
            value={pTitle}
            onChange={(e) => setPTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <input
            type="text"
            required
            maxLength={140}
            placeholder="One-line Tagline"
            value={pTagline}
            onChange={(e) => setPTagline(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <textarea
            rows={3}
            required
            maxLength={4000}
            placeholder="Describe architecture, features, or how your site works..."
            value={pDesc}
            onChange={(e) => setPDesc(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <input
            type="text"
            required
            placeholder="Tech stack (comma-separated: React, TypeScript, Godot...)"
            value={pStack}
            onChange={(e) => setPStack(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={pCategory}
              onChange={(e) => setPCategory(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {SHOWCASE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              value={pStatus}
              onChange={(e) => setPStatus(e.target.value as ProjectStatus)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="url"
              placeholder="GitHub Repo URL (https://...)"
              value={pGithub}
              onChange={(e) => setPGithub(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <input
              type="url"
              placeholder="Published Site / Live URL (https://...)"
              value={pPublishedSite}
              onChange={(e) => {
                setPPublishedSite(e.target.value);
                setPDemo(e.target.value);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => setDrivePickerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileText className="h-3.5 w-3.5 text-sky-600" />
              {pDrive ? `Drive: ${pDrive.name}` : 'Attach Drive Spec'}
            </button>

            <button
              type="submit"
              disabled={savingProject}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {savingProject
                ? 'Saving...'
                : editingProject
                ? 'Save Changes'
                : 'Publish Showcase'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Project Detail Modal */}
      {(() => {
        const currentDetail = detailProject
          ? projects.find((p) => p.id === detailProject.id) || detailProject
          : null;
        const detailLiveUrl = currentDetail?.publishedSiteUrl || currentDetail?.demoUrl || '';
        return (
          <Modal
            open={Boolean(currentDetail)}
            onClose={() => setDetailProject(null)}
            title={currentDetail?.title || 'Project Details'}
            maxWidth="max-w-2xl"
          >
            {currentDetail && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-sky-700 dark:text-sky-400">
                      {currentDetail.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{currentDetail.category}</span>
                    <span aria-hidden="true">·</span>
                    <Link
                      to={`/u/${currentDetail.ownerUsername}`}
                      onClick={() => setDetailProject(null)}
                      className="font-mono hover:underline"
                    >
                      @{currentDetail.ownerUsername}
                    </Link>
                    <span aria-hidden="true">·</span>
                    <span>{timeAgo(currentDetail.createdAt)}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleVote(currentDetail)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs font-medium tabular-nums ${
                      currentDetail.userVote === 1
                        ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <ArrowBigUp className="h-4 w-4" />
                    {currentDetail.score}
                  </button>
                </div>

                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {currentDetail.tagline}
                </p>

                <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                  <MarkdownRenderer content={currentDetail.description} />
                </div>

                {currentDetail.techStack.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Tech Stack
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {currentDetail.techStack.map((tech) => (
                        <span
                          key={tech}
                          className="rounded border border-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:text-slate-300"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {currentDetail.driveAttachment && isSafeHttpUrl(currentDetail.driveAttachment.webViewLink) && (
                  <a
                    href={currentDetail.driveAttachment.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {currentDetail.driveAttachment.name}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {detailLiveUrl && isSafeHttpUrl(detailLiveUrl) && (
                      <>
                        <a
                          href={detailLiveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
                        >
                          <Globe className="h-3.5 w-3.5" />
                          Visit Site
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setDevToolsUrl(detailLiveUrl);
                            setDevToolsProjectTitle(currentDetail.title);
                            setDevToolsOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Gauge className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                          Audit with PageSpeed
                        </button>
                      </>
                    )}
                    {currentDetail.githubUrl && isSafeHttpUrl(currentDetail.githubUrl) && (
                      <a
                        href={currentDetail.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Github className="h-3.5 w-3.5" />
                        Repository
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const isIndieGame = currentDetail.category === 'Indie games';
                      const prefillBody = [
                        `**${currentDetail.tagline}**`,
                        '',
                        currentDetail.description,
                        '',
                        currentDetail.techStack.length > 0
                          ? `Tech Stack: ${currentDetail.techStack.join(', ')}`
                          : '',
                        detailLiveUrl ? `Live Site: ${detailLiveUrl}` : '',
                        currentDetail.githubUrl ? `Repository: ${currentDetail.githubUrl}` : '',
                      ]
                        .filter(Boolean)
                        .join('\n');
                      setDetailProject(null);
                      navigate('/submit', {
                        state: {
                          prefill: {
                            postType: isIndieGame ? 'devlog' : 'showcase',
                            division: 'technology',
                            category: currentDetail.category,
                            title: `${currentDetail.title} — Showcase & Feedback`,
                            flair: currentDetail.status,
                            body: prefillBody,
                            ...(isIndieGame
                              ? {
                                  devlogMilestone: currentDetail.status,
                                  devlogPlayableUrl: detailLiveUrl,
                                }
                              : {}),
                          },
                        },
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-950"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    Discuss in Feed
                  </button>
                </div>
              </div>
            )}
          </Modal>
        );
      })()}

      <DrivePickerModal
        open={drivePickerOpen}
        onClose={() => setDrivePickerOpen(false)}
        onSelect={(att) => setPDrive(att)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete showcase project?"
        description={`Remove "${deleteTarget?.title || ''}" from the Aqua Developer Showcase? This cannot be undone.`}
        confirmLabel="Delete Project"
        danger
        loading={deleting}
      />

      <GoogleDevToolsModal
        open={devToolsOpen}
        onClose={() => setDevToolsOpen(false)}
        initialTab={devToolsTab}
        initialUrl={devToolsUrl}
        initialProjectTitle={devToolsProjectTitle}
      />

      <SaveToCollectionModal
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        item={
          collectTarget
            ? {
                itemType: 'project',
                targetId: collectTarget.id,
                title: collectTarget.title,
                subtitle: `${collectTarget.status} · ${collectTarget.category} · @${collectTarget.ownerUsername}`,
                url: collectTarget.publishedSiteUrl || collectTarget.demoUrl || collectTarget.githubUrl || '/showcase',
              }
            : null
        }
      />
    </div>
  );
}
