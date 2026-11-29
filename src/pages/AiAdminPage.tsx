import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import type {
  AiAdminAssistResult,
  AiAdminAuditResult,
  AiAdminFlaggedItem,
  Community,
  Post,
  ReportItem,
} from '../shared/types';
import { EmptyState } from '../components/ui/EmptyState';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';

const QUICK_PROMPTS = [
  'Draft a warm welcome message explaining posting etiquette and flair usage.',
  'Suggest a clear rule to prevent unmarked spoilers and keep discussions constructive.',
  'Recommend 5 concise post flairs tailored to this community.',
];

export function AiAdminPage() {
  const { profile, loginWithGoogle } = useAuth();
  const [tab, setTab] = useState<'audit' | 'copilot'>('audit');

  const [managedCommunities, setManagedCommunities] = useState<Community[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('__public__');
  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [pendingPosts, setPendingPosts] = useState<Post[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loadingContext, setLoadingContext] = useState(true);
  const [contextError, setContextError] = useState('');

  // AI Audit state
  const [auditing, setAuditing] = useState(false);
  const [auditResult, setAuditResult] = useState<AiAdminAuditResult | null>(null);
  const [auditError, setAuditError] = useState('');
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState('');

  // AI Copilot state
  const [instruction, setInstruction] = useState('');
  const [assisting, setAssisting] = useState(false);
  const [assistResult, setAssistResult] = useState<AiAdminAssistResult | null>(null);
  const [assistError, setAssistError] = useState('');
  const [savingSuggestion, setSavingSuggestion] = useState(false);

  const loadManagedCommunities = useCallback(async () => {
    if (!profile) {
      setLoadingContext(false);
      return;
    }
    try {
      const data = await apiFetch<{ communities: Community[] }>('/api/communities?sort=members');
      const mine = (data.communities || []).filter(
        (c) =>
          c.ownerUid === profile.uid ||
          (c.membershipStatus === 'active' &&
            (c.membershipRole === 'owner' || c.membershipRole === 'moderator')),
      );
      setManagedCommunities(mine);
      if (mine.length > 0 && selectedSlug === '__public__') {
        setSelectedSlug(mine[0].slug);
      }
    } catch {
      // Keep public scope available even if community list fails
    }
  }, [profile, selectedSlug]);

  const loadScopeData = useCallback(async () => {
    if (!profile) {
      setLoadingContext(false);
      return;
    }
    setLoadingContext(true);
    setContextError('');
    setAuditResult(null);
    setAuditError('');
    setActionFeedback('');

    try {
      if (selectedSlug === '__public__') {
        const feedData = await apiFetch<{ posts: Post[] }>('/api/feed?sort=new');
        setSelectedCommunity(null);
        setPosts((feedData.posts || []).slice(0, 35));
        setPendingPosts([]);
        setReports([]);
      } else {
        const manageData = await apiFetch<{
          community: Community;
          pendingPosts: Post[];
          allPosts?: Post[];
          reports: ReportItem[];
        }>(`/api/communities/${encodeURIComponent(selectedSlug)}/manage`);
        setSelectedCommunity(manageData.community);
        setPendingPosts(manageData.pendingPosts || []);
        setPosts((manageData.allPosts || manageData.pendingPosts || []).slice(0, 35));
        setReports((manageData.reports || []).filter((r) => r.status === 'open'));
      }
    } catch (err: any) {
      setContextError(err?.message || 'Unable to load moderation scope.');
    } finally {
      setLoadingContext(false);
    }
  }, [profile, selectedSlug]);

  useEffect(() => {
    void loadManagedCommunities();
  }, [loadManagedCommunities]);

  useEffect(() => {
    void loadScopeData();
  }, [loadScopeData]);

  const scopeLabel = useMemo(
    () => (selectedCommunity ? `c/${selectedCommunity.slug} (${selectedCommunity.name})` : 'Public Aqua Feed'),
    [selectedCommunity],
  );

  const runAudit = async () => {
    setAuditing(true);
    setAuditError('');
    setActionFeedback('');
    try {
      const res = await apiFetch<AiAdminAuditResult>('/api/ai/admin-audit', {
        method: 'POST',
        body: JSON.stringify({
          scopeName: scopeLabel,
          posts: posts.map((p) => ({
            id: p.id,
            title: p.title,
            body: p.body.slice(0, 800),
            authorUsername: p.authorUsername,
            approvalStatus: p.approvalStatus,
            isSpoiler: p.isSpoiler,
            isLocked: p.isLocked,
            score: p.score,
            commentCount: p.commentCount,
          })),
          reports: reports.map((r) => ({
            id: r.id,
            targetType: r.targetType,
            targetId: r.targetId,
            reason: r.reason,
            details: r.details,
            status: r.status,
          })),
        }),
      });
      setAuditResult(res);
    } catch (err: any) {
      setAuditError(err?.message || 'AI Admin audit failed.');
    } finally {
      setAuditing(false);
    }
  };

  const applyFlaggedAction = async (
    item: AiAdminFlaggedItem,
    action: 'approve' | 'remove' | 'lock' | 'resolve' | 'dismiss',
  ) => {
    if (!selectedCommunity) return;
    setApplyingId(item.targetId);
    setActionFeedback('');
    setAuditError('');
    try {
      if (item.targetType === 'post' && (action === 'approve' || action === 'remove' || action === 'lock')) {
        await apiFetch(`/api/communities/${selectedCommunity.slug}/mod/posts/${item.targetId}`, {
          method: 'POST',
          body: JSON.stringify({ action }),
        });
        setActionFeedback(`Applied "${action}" to post "${item.title}".`);
      } else if (item.targetType === 'report' && (action === 'resolve' || action === 'dismiss')) {
        await apiFetch(`/api/communities/${selectedCommunity.slug}/reports/${item.targetId}`, {
          method: 'POST',
          body: JSON.stringify({ status: action === 'resolve' ? 'resolved' : 'dismissed' }),
        });
        setActionFeedback(`Marked report as ${action === 'resolve' ? 'resolved' : 'dismissed'}.`);
      }
      await loadScopeData();
    } catch (err: any) {
      setAuditError(err?.message || 'Unable to apply moderation action.');
    } finally {
      setApplyingId(null);
    }
  };

  const runAssist = async (promptText?: string) => {
    const text = (promptText ?? instruction).trim();
    if (text.length < 3) return;
    if (promptText) setInstruction(promptText);
    setAssisting(true);
    setAssistError('');
    setActionFeedback('');
    try {
      const res = await apiFetch<AiAdminAssistResult>('/api/ai/admin-assist', {
        method: 'POST',
        body: JSON.stringify({
          instruction: text,
          community: selectedCommunity
            ? {
                name: selectedCommunity.name,
                division: selectedCommunity.division,
                category: selectedCommunity.category,
                description: selectedCommunity.description,
                welcomeMessage: selectedCommunity.welcomeMessage || '',
                flairs: selectedCommunity.flairs || [],
                rules: selectedCommunity.rules || [],
              }
            : undefined,
        }),
      });
      setAssistResult(res);
    } catch (err: any) {
      setAssistError(err?.message || 'AI Admin copilot request failed.');
    } finally {
      setAssisting(false);
    }
  };

  const applyCommunityUpdate = async (patch: Record<string, unknown>, label: string) => {
    if (!selectedCommunity) return;
    setSavingSuggestion(true);
    setAssistError('');
    setActionFeedback('');
    try {
      await apiFetch(`/api/communities/${selectedCommunity.slug}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setActionFeedback(`${label} applied to c/${selectedCommunity.slug}.`);
      await loadScopeData();
    } catch (err: any) {
      setAssistError(err?.message || 'Failed to update community settings.');
    } finally {
      setSavingSuggestion(false);
    }
  };

  if (!profile) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <Bot className="mx-auto h-10 w-10 text-sky-600 dark:text-sky-400" />
        <h1 className="mt-3 text-xl font-bold text-slate-900 dark:text-slate-100">
          AI Admin Workspace
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Sign in with Google to audit community posts, review moderation queues, and draft policies with Gemini AI.
        </p>
        <div className="mt-5 flex justify-center">
          <GoogleSignInButton onClick={loginWithGoogle} />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
            <Bot className="h-6 w-6 text-sky-600 dark:text-sky-400" />
            AI Admin
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Automated safety auditing, moderation triage, and community policy drafting powered by Gemini.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedSlug}
            onChange={(e) => setSelectedSlug(e.target.value)}
            aria-label="Select moderation scope"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {managedCommunities.map((c) => (
              <option key={c.slug} value={c.slug}>
                c/{c.slug} ({c.membershipRole || 'owner'})
              </option>
            ))}
            <option value="__public__">Public Aqua Feed</option>
          </select>

          <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'audit'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Safety Audit
            </button>
            <button
              type="button"
              onClick={() => setTab('copilot')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'copilot'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Policy Copilot
            </button>
          </div>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Scope</p>
          <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            {scopeLabel}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Posts in Scope</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {posts.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pending Queue</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {pendingPosts.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Open Reports</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {reports.length}
          </p>
        </div>
      </div>

      {contextError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {contextError}
        </div>
      )}

      {actionFeedback && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <span>{actionFeedback}</span>
          {selectedCommunity && (
            <Link
              to={`/c/${selectedCommunity.slug}/manage`}
              className="text-xs font-semibold underline"
            >
              Open Full Manage View
            </Link>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Run Automated Content &amp; Report Triage
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Inspects real recent posts, pending queue items, and open reports to detect spam, unmarked spoilers, or policy issues.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void runAudit()}
              disabled={auditing || loadingContext}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              <RefreshCw className={`h-4 w-4 ${auditing ? 'animate-spin' : ''}`} />
              {auditing ? 'Auditing...' : 'Run AI Admin Audit'}
            </button>
          </div>

          {auditError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
              {auditError}
            </div>
          )}

          {!auditResult && !auditing && !auditError && (
            <EmptyState
              title="Ready for AI Admin review"
              description="Click Run AI Admin Audit above to analyze current posts and reports with Gemini."
            />
          )}

          {auditResult && (
            <div className="space-y-5">
              {/* Health Summary */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {auditResult.healthStatus === 'healthy' ? (
                      <ShieldCheck className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                    ) : auditResult.healthStatus === 'attention' ? (
                      <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400" />
                    )}
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Status:{' '}
                      {auditResult.healthStatus === 'healthy'
                        ? 'Healthy'
                        : auditResult.healthStatus === 'attention'
                        ? 'Needs Attention'
                        : 'Critical Review'}
                    </h3>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {auditResult.analyzedPosts} posts · {auditResult.analyzedReports} reports checked
                  </span>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {auditResult.executiveSummary}
                </p>

                {auditResult.policySuggestions.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Recommended Policy Actions
                    </p>
                    <ul className="mt-2 space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                      {auditResult.policySuggestions.map((tip, i) => (
                        <li key={i}>• {tip}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Flagged Items */}
              {auditResult.flaggedItems.length === 0 ? (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>No posts or reports required moderation action in this scan.</span>
                </div>
              ) : (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Flagged Items ({auditResult.flaggedItems.length})
                  </h3>
                  {auditResult.flaggedItems.map((item) => (
                    <div
                      key={`${item.targetType}-${item.targetId}`}
                      className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="capitalize">{item.targetType}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold capitalize ${
                              item.riskLevel === 'high'
                                ? 'text-red-600 dark:text-red-400'
                                : item.riskLevel === 'medium'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-sky-600 dark:text-sky-400'
                            }`}
                          >
                            {item.riskLevel} risk
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Suggested: {item.recommendedAction}</span>
                        </div>
                        <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                          {item.reason}
                        </p>
                      </div>

                      {selectedCommunity && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {item.targetType === 'post' ? (
                            <>
                              <button
                                type="button"
                                disabled={applyingId === item.targetId}
                                onClick={() => void applyFlaggedAction(item, 'approve')}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={applyingId === item.targetId}
                                onClick={() => void applyFlaggedAction(item, 'lock')}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <Lock className="h-3.5 w-3.5 text-amber-600" />
                                Lock
                              </button>
                              <button
                                type="button"
                                disabled={applyingId === item.targetId}
                                onClick={() => void applyFlaggedAction(item, 'remove')}
                                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Remove
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={applyingId === item.targetId}
                                onClick={() => void applyFlaggedAction(item, 'resolve')}
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                Resolve
                              </button>
                              <button
                                type="button"
                                disabled={applyingId === item.targetId}
                                onClick={() => void applyFlaggedAction(item, 'dismiss')}
                                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
                              >
                                Dismiss
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'copilot' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              AI Community Policy &amp; Setup Copilot
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Ask AI Admin to draft rules, welcome banners, or flair systems tailored to {scopeLabel}.
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => void runAssist(qp)}
                  disabled={assisting}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-sky-400 hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                >
                  {qp}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAssist();
              }}
              className="mt-4 flex flex-col gap-3 sm:flex-row"
            >
              <input
                type="text"
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="Ask AI Admin to draft a rule, moderation reply, welcome banner, or flairs..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={assisting || instruction.trim().length < 3}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                <Sparkles className="h-4 w-4" />
                {assisting ? 'Drafting...' : 'Ask AI Admin'}
              </button>
            </form>
          </div>

          {assistError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
              {assistError}
            </div>
          )}

          {assistResult && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {assistResult.reply}
              </p>

              {assistResult.suggestedWelcomeMessage && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Suggested Welcome Banner
                    </p>
                    {selectedCommunity && (
                      <button
                        type="button"
                        disabled={savingSuggestion}
                        onClick={() =>
                          void applyCommunityUpdate(
                            { welcomeMessage: assistResult.suggestedWelcomeMessage },
                            'Welcome message',
                          )
                        }
                        className="rounded-md bg-sky-600 px-3 py-1 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                      >
                        Apply to c/{selectedCommunity.slug}
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-sm text-slate-800 dark:text-slate-200">
                    {assistResult.suggestedWelcomeMessage}
                  </p>
                </div>
              )}

              {assistResult.suggestedRule && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Suggested Rule
                    </p>
                    {selectedCommunity && (
                      <button
                        type="button"
                        disabled={savingSuggestion}
                        onClick={() =>
                          void applyCommunityUpdate(
                            {
                              rules: [
                                ...selectedCommunity.rules,
                                assistResult.suggestedRule!,
                              ].slice(0, 15),
                            },
                            'New rule',
                          )
                        }
                        className="rounded-md bg-sky-600 px-3 py-1 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                      >
                        Add Rule to c/{selectedCommunity.slug}
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {assistResult.suggestedRule.title}
                  </p>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {assistResult.suggestedRule.description}
                  </p>
                </div>
              )}

              {assistResult.suggestedFlairs.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Suggested Post Flairs
                    </p>
                    {selectedCommunity && (
                      <button
                        type="button"
                        disabled={savingSuggestion}
                        onClick={() =>
                          void applyCommunityUpdate(
                            {
                              flairs: Array.from(
                                new Set([
                                  ...(selectedCommunity.flairs || []),
                                  ...assistResult.suggestedFlairs,
                                ]),
                              ).slice(0, 15),
                            },
                            'Flairs',
                          )
                        }
                        className="rounded-md bg-sky-600 px-3 py-1 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                      >
                        Add Flairs to c/{selectedCommunity.slug}
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-sm text-slate-800 dark:text-slate-200">
                    {assistResult.suggestedFlairs.join(' · ')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
