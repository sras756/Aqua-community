import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  History,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { apiFetch, isStaticHostingMode } from '../../lib/api';
import { getFreshIdToken } from '../../lib/firebase';
import { timeAgo } from '../../lib/format';

interface ApiKeyMetadata {
  id: string;
  name: string;
  description: string;
  keyPrefix: string;
  scope: 'read-only' | 'read-write';
  authorUid: string;
  rateLimitPerMinute: number;
  allowedIps: string[];
  expiresAt: string | null;
  requestCount: number;
  rotatedFromId: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface ApiAuditLogEntry {
  id: string;
  apiKeyId: string | null;
  apiKeyName: string;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  method: string;
  path: string;
  changes: Record<string, unknown>;
  ipAddress: string;
  createdAt: string;
}

interface ApiKeyOverviewStats {
  totalKeys: number;
  activeKeys: number;
  revokedKeys: number;
  expiredKeys: number;
  totalRequests: number;
  writeActionsLast24h: number;
}

type SectionTab = 'keys' | 'claude' | 'console' | 'audit';
type KeyFilterTab = 'all' | 'active' | 'expired' | 'revoked';
type KeyPresetId = 'claude' | 'reader' | 'custom';

function getKeyStatus(k: ApiKeyMetadata): 'active' | 'expired' | 'revoked' {
  if (k.revokedAt) return 'revoked';
  if (k.expiresAt && Date.parse(k.expiresAt) <= Date.now()) return 'expired';
  return 'active';
}

export function AdminApiKeysSection() {
  const [activeTab, setActiveTab] = useState<SectionTab>('keys');
  const [keys, setKeys] = useState<ApiKeyMetadata[]>([]);
  const [auditLogs, setAuditLogs] = useState<ApiAuditLogEntry[]>([]);
  const [stats, setStats] = useState<ApiKeyOverviewStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Quick-create key form state
  const [selectedPreset, setSelectedPreset] = useState<KeyPresetId>('claude');
  const [newName, setNewName] = useState('Claude Assistant');
  const [newScope, setNewScope] = useState<'read-only' | 'read-write'>('read-write');
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [newDescription, setNewDescription] = useState('Read & publish Aqua Community content via Claude MCP');
  const [newRateLimit, setNewRateLimit] = useState('120');
  const [newExpiresInDays, setNewExpiresInDays] = useState<string>('never');
  const [newAllowedIps, setNewAllowedIps] = useState('');
  const [creating, setCreating] = useState(false);

  // One-time secret reveal
  const [revealedRawKey, setRevealedRawKey] = useState('');
  const [revealedLabel, setRevealedLabel] = useState('');
  const [copiedType, setCopiedType] = useState<'key' | 'curl' | 'claude' | 'cli' | null>(null);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);
  const [purgingInactive, setPurgingInactive] = useState(false);

  // Filter / search / edit state
  const [keyTab, setKeyTab] = useState<KeyFilterTab>('all');
  const [keySearch, setKeySearch] = useState('');
  const [editingKeyId, setEditingKeyId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editScope, setEditScope] = useState<'read-only' | 'read-write'>('read-only');
  const [editRateLimit, setEditRateLimit] = useState('120');
  const [editAllowedIps, setEditAllowedIps] = useState('');
  const [editExpiresAction, setEditExpiresAction] = useState<'keep' | 'never' | '30' | '90' | '365'>('keep');

  // Claude MCP plugin download state
  const [downloadingPlugin, setDownloadingPlugin] = useState(false);

  // Audit log search & details
  const [auditSearch, setAuditSearch] = useState('');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  // Live Read/Write API Console
  const [testerMethod, setTesterMethod] = useState<'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'>('GET');
  const [testerPath, setTesterPath] = useState('/api/v1/whoami');
  const [testerKey, setTesterKey] = useState('');
  const [testerBody, setTesterBody] = useState(
    JSON.stringify(
      {
        title: 'Sample Article from API Console',
        body: 'Published using Aqua Community Read/Write API v1.',
        tags: ['api', 'guide'],
      },
      null,
      2,
    ),
  );
  const [testerRunning, setTesterRunning] = useState(false);
  const [testerResult, setTesterResult] = useState<{
    status: number;
    durationMs: number;
    payload: string;
  } | null>(null);

  const [staticModeNotice, setStaticModeNotice] = useState(false);

  const loadData = useCallback(async () => {
    if (isStaticHostingMode()) {
      setStaticModeNotice(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{
        keys: ApiKeyMetadata[];
        auditLogs: ApiAuditLogEntry[];
        stats?: ApiKeyOverviewStats;
        staticMode?: boolean;
      }>('/api/admin/api-keys?logLimit=80');
      setStaticModeNotice(Boolean(data.staticMode));
      setKeys(data.keys || []);
      setAuditLogs(data.auditLogs || []);
      setStats(data.stats || null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load API keys.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const applyPreset = (preset: KeyPresetId) => {
    setSelectedPreset(preset);
    if (preset === 'claude') {
      setNewName('Claude Assistant');
      setNewScope('read-write');
      setNewDescription('Read & publish Aqua Community content via Claude MCP');
      setNewRateLimit('120');
      setNewExpiresInDays('never');
    } else if (preset === 'reader') {
      setNewName('Read-Only Reader');
      setNewScope('read-only');
      setNewDescription('Read articles, comments, communities, and public profiles');
      setNewRateLimit('120');
      setNewExpiresInDays('90');
    } else {
      setNewName('');
      setNewScope('read-only');
      setNewDescription('');
      setNewRateLimit('120');
      setNewExpiresInDays('never');
      setShowMoreOptions(true);
    }
  };

  const copyText = async (text: string, type: 'key' | 'curl' | 'claude' | 'cli') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError('');
    setNotice('');
    try {
      const parsedLimit = Number.parseInt(newRateLimit, 10);
      const parsedDays =
        newExpiresInDays === 'never' ? null : Number.parseInt(newExpiresInDays, 10);

      const res = await apiFetch<{ apiKey: ApiKeyMetadata; rawKey: string }>('/api/admin/api-keys', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          description: newDescription.trim(),
          scope: newScope,
          rateLimitPerMinute:
            Number.isFinite(parsedLimit) && parsedLimit >= 1 ? parsedLimit : undefined,
          expiresInDays: parsedDays && Number.isFinite(parsedDays) ? parsedDays : null,
          allowedIps: newAllowedIps.trim() || undefined,
        }),
      });
      setRevealedRawKey(res.rawKey);
      setRevealedLabel(`New key "${res.apiKey.name}" (${res.apiKey.scope})`);
      setCopiedType(null);
      setNewName('');
      setNewDescription('');
      setNewAllowedIps('');
      setSelectedPreset('custom');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to create API key.');
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (k: ApiKeyMetadata) => {
    setEditingKeyId(k.id);
    setEditName(k.name);
    setEditDesc(k.description || '');
    setEditScope(k.scope);
    setEditRateLimit(String(k.rateLimitPerMinute));
    setEditAllowedIps(k.allowedIps.join(', '));
    setEditExpiresAction('keep');
  };

  const handleSaveEdit = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    setBusyKeyId(id);
    setError('');
    setNotice('');
    try {
      const payload: Record<string, unknown> = {
        name: editName.trim(),
        description: editDesc.trim(),
        scope: editScope,
        rateLimitPerMinute: Math.max(1, Math.min(10000, Number.parseInt(editRateLimit, 10) || 120)),
        allowedIps: editAllowedIps.trim(),
      };
      if (editExpiresAction === 'never') {
        payload.expiresAt = null;
      } else if (editExpiresAction !== 'keep') {
        payload.expiresInDays = Number.parseInt(editExpiresAction, 10);
      }

      await apiFetch(`/api/admin/api-keys/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditingKeyId(null);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to update API key.');
    } finally {
      setBusyKeyId(null);
    }
  };

  const handleRotate = async (id: string, name: string) => {
    setBusyKeyId(id);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ apiKey: ApiKeyMetadata; rawKey: string }>(
        `/api/admin/api-keys/${encodeURIComponent(id)}/rotate`,
        { method: 'POST' },
      );
      setRevealedRawKey(res.rawKey);
      setRevealedLabel(`Rotated key for "${name}" (${res.apiKey.scope})`);
      setCopiedType(null);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to rotate API key.');
    } finally {
      setBusyKeyId(null);
    }
  };

  const handleRevoke = async (id: string) => {
    setBusyKeyId(id);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/admin/api-keys/${encodeURIComponent(id)}/revoke`, {
        method: 'POST',
      });
      if (editingKeyId === id) setEditingKeyId(null);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to revoke API key.');
    } finally {
      setBusyKeyId(null);
    }
  };

  const handlePurgeInactive = async () => {
    setPurgingInactive(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ deletedCount: number }>('/api/admin/api-keys/inactive', {
        method: 'DELETE',
      });
      setNotice(
        res.deletedCount > 0
          ? `Removed ${res.deletedCount} expired/revoked key${res.deletedCount === 1 ? '' : 's'}.`
          : 'No expired or revoked keys to remove.',
      );
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to clean up inactive API keys.');
    } finally {
      setPurgingInactive(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const claudeConfigJson = useMemo(() => {
    return JSON.stringify(
      {
        mcpServers: {
          'aqua-community': {
            command: 'node',
            args: ['./aqua-claude-mcp.mjs'],
            env: {
              AQUA_BASE_URL: origin,
              AQUA_API_KEY: revealedRawKey || 'aq_live_paste_your_api_key_here',
            },
          },
        },
      },
      null,
      2,
    );
  }, [origin, revealedRawKey]);

  const claudeCliSnippet = useMemo(() => {
    const keyVal = revealedRawKey || 'aq_live_paste_your_api_key_here';
    return `claude mcp add aqua-community -e AQUA_BASE_URL="${origin}" -e AQUA_API_KEY="${keyVal}" -- node ./aqua-claude-mcp.mjs`;
  }, [origin, revealedRawKey]);

  const curlWhoamiSnippet = useMemo(() => {
    const keyVal = revealedRawKey || 'aq_live_paste_your_api_key_here';
    return `curl -s "${origin}/api/v1/whoami" -H "Authorization: Bearer ${keyVal}"`;
  }, [origin, revealedRawKey]);

  const handleDownloadClaudePlugin = async () => {
    setDownloadingPlugin(true);
    setError('');
    try {
      const token = await getFreshIdToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/admin/api-keys/claude-plugin', { headers });
      if (!res.ok) {
        throw new Error(`Failed to download plugin (${res.status})`);
      }
      const scriptText = await res.text();
      const blob = new Blob([scriptText], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'aqua-claude-mcp.mjs';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.message || 'Unable to download Claude plugin.');
    } finally {
      setDownloadingPlugin(false);
    }
  };

  const filteredKeys = useMemo(() => {
    const q = keySearch.trim().toLowerCase();
    return keys.filter((k) => {
      const st = getKeyStatus(k);
      if (keyTab !== 'all' && st !== keyTab) return false;
      if (!q) return true;
      return (
        k.name.toLowerCase().includes(q) ||
        k.description.toLowerCase().includes(q) ||
        k.id.toLowerCase().includes(q) ||
        k.keyPrefix.toLowerCase().includes(q)
      );
    });
  }, [keys, keyTab, keySearch]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (log) =>
        log.apiKeyName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.targetType.toLowerCase().includes(q) ||
        log.targetId.toLowerCase().includes(q),
    );
  }, [auditLogs, auditSearch]);

  const inactiveCount = useMemo(() => {
    if (stats) return stats.expiredKeys + stats.revokedKeys;
    return keys.filter((k) => getKeyStatus(k) !== 'active').length;
  }, [keys, stats]);

  const handleExportAuditJson = () => {
    const blob = new Blob([JSON.stringify(filteredAuditLogs, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aqua-api-audit-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunApiTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawBearer = (testerKey || revealedRawKey).trim();
    const normalizedPath = testerPath.trim();
    if (!normalizedPath.startsWith('/api/v1')) {
      setTesterResult({
        status: 400,
        durationMs: 0,
        payload: JSON.stringify({ error: 'Path must start with /api/v1' }, null, 2),
      });
      return;
    }

    setTesterRunning(true);
    const started = performance.now();
    try {
      const headers: Record<string, string> = {};
      if (rawBearer) headers.Authorization = `Bearer ${rawBearer}`;
      let bodyToSend: string | undefined;
      if (testerMethod === 'POST' || testerMethod === 'PATCH' || testerMethod === 'PUT') {
        headers['Content-Type'] = 'application/json';
        bodyToSend = testerBody;
      }

      const res = await fetch(normalizedPath, {
        method: testerMethod,
        headers,
        body: bodyToSend,
      });
      const text = await res.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // leave plain text
      }
      setTesterResult({
        status: res.status,
        durationMs: Math.round(performance.now() - started),
        payload: formatted,
      });
      if (testerMethod !== 'GET' && res.ok) {
        void loadData();
      }
    } catch (err: any) {
      setTesterResult({
        status: 0,
        durationMs: Math.round(performance.now() - started),
        payload: String(err?.message || 'Request failed'),
      });
    } finally {
      setTesterRunning(false);
    }
  };

  if (staticModeNotice) {
    return (
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          <KeyRound className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <span>REST API Keys (AI Assistant Access)</span>
        </h2>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          This static site deployment is running without a connected Node.js backend server. Deploy the Aqua server (e.g. Cloud Run) and set{' '}
          <code className="font-mono text-[11px]">VITE_API_BASE_URL</code> in your build environment to manage <code className="font-mono text-[11px]">/api/v1</code> Bearer keys, Swagger docs, and the Claude MCP plugin.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <KeyRound className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>REST API Keys (AI Assistant Access)</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Create scoped Bearer keys, inspect permissions via <code className="font-mono">/api/v1/whoami</code>, or connect Claude in one step.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/docs"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <span>Swagger Docs</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Live Overview KPI Strip */}
      {stats && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Active Keys</p>
            <p className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {stats.activeKeys}
              <span className="ml-1 text-xs font-normal text-slate-400">/ {stats.totalKeys}</span>
            </p>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Expired / Revoked</p>
            <p className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {stats.expiredKeys + stats.revokedKeys}
            </p>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Total API Calls</p>
            <p className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {stats.totalRequests.toLocaleString()}
            </p>
          </div>
          <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Writes (24h)</p>
            <p className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {stats.writeActionsLast24h}
            </p>
          </div>
        </div>
      )}

      {/* Alerts */}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/35 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* One-Time Key Reveal Banner */}
      {revealedRawKey && (
        <div className="space-y-2.5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs dark:border-amber-800 dark:bg-amber-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{revealedLabel} — Copy this key now (shown once)</span>
            </p>
            <button
              type="button"
              onClick={() => setRevealedRawKey('')}
              className="text-amber-800 underline dark:text-amber-300"
            >
              Dismiss
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto rounded border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-amber-900 dark:bg-slate-950 dark:text-slate-100">
              {revealedRawKey}
            </code>
            <button
              type="button"
              onClick={() => void copyText(revealedRawKey, 'key')}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-sky-500"
            >
              {copiedType === 'key' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedType === 'key' ? 'Copied Key' : 'Copy Key'}</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => void copyText(curlWhoamiSnippet, 'curl')}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100/60 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
            >
              {copiedType === 'curl' ? <Check className="h-3 w-3" /> : <Terminal className="h-3 w-3" />}
              <span>{copiedType === 'curl' ? 'Copied curl test' : 'Copy curl /whoami'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('claude')}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100/60 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
            >
              <Bot className="h-3 w-3" />
              <span>Open Claude Setup</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTesterMethod('GET');
                setTesterPath('/api/v1/whoami');
                setActiveTab('console');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100/60 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
            >
              <Play className="h-3 w-3" />
              <span>Test in Console</span>
            </button>
          </div>
        </div>
      )}

      {/* Clean Top Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 dark:border-slate-800">
        {(
          [
            { id: 'keys', label: `Keys (${keys.length})`, icon: KeyRound },
            { id: 'claude', label: 'Claude Setup', icon: Bot },
            { id: 'console', label: 'API Console', icon: Terminal },
            { id: 'audit', label: `Audit Log (${auditLogs.length})`, icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-slate-900 text-white dark:bg-sky-500'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: KEYS */}
      {activeTab === 'keys' && (
        <div className="space-y-4">
          {/* Quick-Create Form with 1-Click Presets */}
          <form
            onSubmit={handleCreate}
            className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-slate-950/30"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Quick Presets
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'claude', label: 'Claude Assistant (Read/Write)' },
                    { id: 'reader', label: 'Read-Only Reader' },
                    { id: 'custom', label: 'Custom' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      selectedPreset === preset.id
                        ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-[1fr_150px_auto]">
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Key label (e.g. Claude Content Assistant)"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <select
                value={newScope}
                onChange={(e) => setNewScope(e.target.value as 'read-only' | 'read-write')}
                aria-label="API key scope"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="read-only">read-only</option>
                <option value="read-write">read-write</option>
              </select>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-sky-500"
              >
                <Plus className="h-4 w-4" />
                <span>{creating ? 'Creating...' : 'Create Key'}</span>
              </button>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowMoreOptions((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400"
              >
                {showMoreOptions ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                <span>More options (expiry, rate limit, IP allowlist, notes)</span>
              </button>

              {showMoreOptions && (
                <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    maxLength={240}
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Notes (e.g. Claude Desktop editorial workflow)"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={newRateLimit}
                      onChange={(e) => setNewRateLimit(e.target.value)}
                      aria-label="Rate limit per minute"
                      placeholder="120 / min"
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <select
                      value={newExpiresInDays}
                      onChange={(e) => setNewExpiresInDays(e.target.value)}
                      aria-label="Key expiration"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="never">Never expires</option>
                      <option value="7">Expires in 7 days</option>
                      <option value="30">Expires in 30 days</option>
                      <option value="90">Expires in 90 days</option>
                      <option value="365">Expires in 1 year</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={newAllowedIps}
                    onChange={(e) => setNewAllowedIps(e.target.value)}
                    placeholder="Optional allowed IPs/CIDRs (comma-separated, blank = any IP)"
                    className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              )}
            </div>
          </form>

          {/* Filter, Search & Clean Up Inactive */}
          {keys.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 text-xs">
                {(['all', 'active', 'expired', 'revoked'] as KeyFilterTab[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setKeyTab(tab)}
                    className={`rounded-lg px-2.5 py-1 capitalize transition-colors ${
                      keyTab === tab
                        ? 'bg-slate-900 text-white dark:bg-sky-500'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {inactiveCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handlePurgeInactive()}
                    disabled={purgingInactive}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>
                      {purgingInactive ? 'Cleaning...' : `Clean Up Inactive (${inactiveCount})`}
                    </span>
                  </button>
                )}
                <div className="relative min-w-44">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={keySearch}
                    onChange={(e) => setKeySearch(e.target.value)}
                    placeholder="Filter keys..."
                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Keys List */}
          {keys.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
              No API keys created yet. Pick a preset above and click <strong>Create Key</strong>, or run{' '}
              <code className="font-mono">
                npm run api-keys -- create --name &quot;Claude Assistant&quot; --scope read-write
              </code>
              .
            </p>
          ) : filteredKeys.length === 0 ? (
            <p className="rounded-lg border border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              No API keys match the current filter.
            </p>
          ) : (
            <div className="space-y-2">
              {filteredKeys.map((k) => {
                const status = getKeyStatus(k);
                const isEditing = editingKeyId === k.id;
                return (
                  <div
                    key={k.id}
                    className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {k.name}
                          </span>
                          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {k.keyPrefix}...
                          </code>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                              k.scope === 'read-write'
                                ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {k.scope}
                          </span>
                          {status === 'revoked' && (
                            <span className="rounded bg-red-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                              revoked
                            </span>
                          )}
                          {status === 'expired' && (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                              expired
                            </span>
                          )}
                        </div>

                        {k.description && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">{k.description}</p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>
                            ID: <code className="font-mono">{k.id}</code>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Activity className="h-3 w-3" />
                            {k.requestCount.toLocaleString()} calls ({k.rateLimitPerMinute}/min)
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {k.expiresAt
                              ? `Expires ${new Date(k.expiresAt).toLocaleDateString()}`
                              : 'No expiry'}
                          </span>
                          {k.allowedIps.length > 0 && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                              {k.allowedIps.length} IP rule(s)
                            </span>
                          )}
                          <span>
                            {k.lastUsedAt ? `Used ${timeAgo(k.lastUsedAt)}` : `Created ${timeAgo(k.createdAt)}`}
                          </span>
                        </div>
                      </div>

                      {status !== 'revoked' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyKeyId === k.id}
                            onClick={() => (isEditing ? setEditingKeyId(null) : startEdit(k))}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="h-3 w-3" />
                            {isEditing ? 'Cancel' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            disabled={busyKeyId === k.id}
                            onClick={() => void handleRotate(k.id, k.name)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <RotateCw className="h-3 w-3" />
                            Rotate
                          </button>
                          <button
                            type="button"
                            disabled={busyKeyId === k.id}
                            onClick={() => void handleRevoke(k.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                            Revoke
                          </button>
                        </div>
                      )}
                    </div>

                    {isEditing && (
                      <form
                        onSubmit={(e) => handleSaveEdit(e, k.id)}
                        className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2 dark:border-slate-800"
                      >
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={80}
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Key name"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={editScope}
                            onChange={(e) => setEditScope(e.target.value as 'read-only' | 'read-write')}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                          >
                            <option value="read-only">read-only</option>
                            <option value="read-write">read-write</option>
                          </select>
                          <input
                            type="number"
                            min={1}
                            max={10000}
                            value={editRateLimit}
                            onChange={(e) => setEditRateLimit(e.target.value)}
                            placeholder="Limit/min"
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                          />
                        </div>
                        <input
                          type="text"
                          maxLength={240}
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          placeholder="Description / workflow notes"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                        <select
                          value={editExpiresAction}
                          onChange={(e) => setEditExpiresAction(e.target.value as any)}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                        >
                          <option value="keep">Keep existing expiry</option>
                          <option value="never">Clear expiry (never expires)</option>
                          <option value="30">Reset to 30 days from now</option>
                          <option value="90">Reset to 90 days from now</option>
                          <option value="365">Reset to 1 year from now</option>
                        </select>
                        <input
                          type="text"
                          value={editAllowedIps}
                          onChange={(e) => setEditAllowedIps(e.target.value)}
                          placeholder="Allowed IPs/CIDRs (comma-separated, blank = any)"
                          className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                        <div className="sm:col-span-2 flex justify-end gap-2">
                          <button
                            type="submit"
                            disabled={busyKeyId === k.id}
                            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500"
                          >
                            Save Changes
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CLAUDE SETUP */}
      {activeTab === 'claude' && (
        <div className="space-y-3 rounded-lg border border-sky-200 bg-sky-50/40 p-4 text-xs dark:border-sky-900/60 dark:bg-sky-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Connect Claude Desktop or Claude Code in 3 Steps
              </p>
              <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                Includes <code className="font-mono">aqua_whoami</code> plus full Read/Write tools for articles, comments, communities, announcements, and projects.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadClaudePlugin}
                disabled={downloadingPlugin}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloadingPlugin ? 'Downloading...' : '1. Download aqua-claude-mcp.mjs'}</span>
              </button>
              <button
                type="button"
                onClick={() => void copyText(claudeConfigJson, 'claude')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {copiedType === 'claude' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedType === 'claude' ? 'Copied JSON' : '2. Copy MCP Config'}</span>
              </button>
            </div>
          </div>

          <ol className="list-inside list-decimal space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            <li>Download <code className="font-mono">aqua-claude-mcp.mjs</code> (requires Node.js 18+).</li>
            <li>
              Paste the JSON below into <code className="font-mono">claude_desktop_config.json</code> (or <code className="font-mono">.mcp.json</code>).
            </li>
            <li>Restart Claude Desktop or run the Claude Code command below.</li>
          </ol>

          <pre className="overflow-x-auto rounded border border-slate-200 bg-white p-3 font-mono text-[11px] text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
            {claudeConfigJson}
          </pre>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
            <code className="min-w-0 flex-1 overflow-x-auto font-mono text-[11px] text-slate-700 dark:text-slate-300">
              {claudeCliSnippet}
            </code>
            <button
              type="button"
              onClick={() => void copyText(claudeCliSnippet, 'cli')}
              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedType === 'cli' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{copiedType === 'cli' ? 'Copied CLI' : 'Copy CLI'}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: API CONSOLE */}
      {activeTab === 'console' && (
        <form
          onSubmit={handleRunApiTest}
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/40"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Live Read/Write API Console (<code className="font-mono">/api/v1</code>)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'GET WhoAmI', method: 'GET' as const, path: '/api/v1/whoami' },
                { label: 'GET Articles', method: 'GET' as const, path: '/api/v1/articles?limit=5' },
                { label: 'GET Communities', method: 'GET' as const, path: '/api/v1/communities' },
                { label: 'GET Announcements', method: 'GET' as const, path: '/api/v1/announcements' },
                { label: 'GET Projects', method: 'GET' as const, path: '/api/v1/projects' },
                { label: 'GET Users', method: 'GET' as const, path: '/api/v1/users' },
                { label: 'POST Article', method: 'POST' as const, path: '/api/v1/articles' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setTesterMethod(preset.method);
                    setTesterPath(preset.path);
                  }}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-[110px_1fr_auto]">
            <select
              value={testerMethod}
              onChange={(e) => setTesterMethod(e.target.value as any)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PATCH">PATCH</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
            </select>
            <input
              type="text"
              value={testerPath}
              onChange={(e) => setTesterPath(e.target.value)}
              placeholder="/api/v1/whoami"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="submit"
              disabled={testerRunning}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{testerRunning ? 'Sending...' : 'Send'}</span>
            </button>
          </div>

          <input
            type="password"
            value={testerKey}
            onChange={(e) => setTesterKey(e.target.value)}
            placeholder={
              revealedRawKey
                ? 'Using newly revealed Bearer key automatically (or paste another aq_live_...)'
                : 'Paste Bearer API key (aq_live_...)'
            }
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
          />

          {(testerMethod === 'POST' || testerMethod === 'PATCH' || testerMethod === 'PUT') && (
            <textarea
              rows={5}
              value={testerBody}
              onChange={(e) => setTesterBody(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
            />
          )}

          {testerResult && (
            <div className="space-y-1">
              <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                Status:{' '}
                <span
                  className={
                    testerResult.status >= 200 && testerResult.status < 300
                      ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                      : 'font-semibold text-red-600 dark:text-red-400'
                  }
                >
                  {testerResult.status}
                </span>{' '}
                · {testerResult.durationMs}ms
              </p>
              <pre className="max-h-56 overflow-auto rounded border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                {testerResult.payload}
              </pre>
            </div>
          )}
        </form>
      )}

      {/* TAB 4: AUDIT LOG */}
      {activeTab === 'audit' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Write Audit Log ({filteredAuditLogs.length})
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search logs..."
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleExportAuditJson}
                disabled={filteredAuditLogs.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3 w-3" />
                Export JSON
              </button>
            </div>
          </div>

          {filteredAuditLogs.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
              No write audit events recorded yet.
            </p>
          ) : (
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-[11px]">
              {filteredAuditLogs.slice(0, 40).map((log) => {
                const isExpanded = expandedLogId === log.id;
                return (
                  <div
                    key={log.id}
                    className="rounded border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                    >
                      <span className="font-mono text-slate-700 dark:text-slate-300">
                        [{log.apiKeyName}] {log.action} → {log.targetType}:{log.targetId}
                      </span>
                      <span className="text-slate-400">
                        {log.ipAddress ? `${log.ipAddress} · ` : ''}
                        {timeAgo(log.createdAt)}
                      </span>
                    </button>
                    {isExpanded && (
                      <pre className="mt-1.5 overflow-x-auto rounded border border-slate-200 bg-white p-2 font-mono text-[10px] text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                        {JSON.stringify(log.changes || {}, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
