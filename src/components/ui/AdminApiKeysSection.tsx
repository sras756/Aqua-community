import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { timeAgo } from '../../lib/format';

interface ApiKeyMetadata {
  id: string;
  name: string;
  keyPrefix: string;
  scope: 'read-only' | 'read-write';
  authorUid: string;
  rateLimitPerMinute: number;
  rotatedFromId: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface ApiAuditLogEntry {
  id: string;
  apiKeyName: string;
  action: string;
  targetType: string;
  targetId: string;
  method: string;
  path: string;
  createdAt: string;
}

export function AdminApiKeysSection() {
  const [keys, setKeys] = useState<ApiKeyMetadata[]>([]);
  const [auditLogs, setAuditLogs] = useState<ApiAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [newName, setNewName] = useState('');
  const [newScope, setNewScope] = useState<'read-only' | 'read-write'>('read-only');
  const [creating, setCreating] = useState(false);

  const [revealedRawKey, setRevealedRawKey] = useState('');
  const [revealedLabel, setRevealedLabel] = useState('');
  const [copied, setCopied] = useState(false);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{
        keys: ApiKeyMetadata[];
        auditLogs: ApiAuditLogEntry[];
      }>('/api/admin/api-keys');
      setKeys(data.keys || []);
      setAuditLogs(data.auditLogs || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load API keys.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError('');
    try {
      const res = await apiFetch<{ apiKey: ApiKeyMetadata; rawKey: string }>('/api/admin/api-keys', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          scope: newScope,
        }),
      });
      setRevealedRawKey(res.rawKey);
      setRevealedLabel(`New key "${res.apiKey.name}" (${res.apiKey.scope})`);
      setCopied(false);
      setNewName('');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to create API key.');
    } finally {
      setCreating(false);
    }
  };

  const handleRotate = async (id: string, name: string) => {
    setBusyKeyId(id);
    setError('');
    try {
      const res = await apiFetch<{ apiKey: ApiKeyMetadata; rawKey: string }>(
        `/api/admin/api-keys/${encodeURIComponent(id)}/rotate`,
        { method: 'POST' },
      );
      setRevealedRawKey(res.rawKey);
      setRevealedLabel(`Rotated key for "${name}" (${res.apiKey.scope})`);
      setCopied(false);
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
    try {
      await apiFetch(`/api/admin/api-keys/${encodeURIComponent(id)}/revoke`, {
        method: 'POST',
      });
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to revoke API key.');
    } finally {
      setBusyKeyId(null);
    }
  };

  const copyRawKey = async () => {
    if (!revealedRawKey) return;
    try {
      await navigator.clipboard.writeText(revealedRawKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <KeyRound className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>REST API Keys (AI Assistant Access)</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Create scoped Bearer keys for <code className="font-mono">/api/v1</code>. Keys are hashed with SHA-256 and shown once on creation or rotation.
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

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/35 dark:text-red-300">
          {error}
        </div>
      )}

      {revealedRawKey && (
        <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs dark:border-amber-800 dark:bg-amber-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{revealedLabel} — Copy this key now (it will never be shown again)</span>
            </p>
            <button
              type="button"
              onClick={() => setRevealedRawKey('')}
              className="text-amber-800 underline dark:text-amber-300"
            >
              Dismiss
            </button>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-amber-900 dark:bg-slate-950 dark:text-slate-100">
              {revealedRawKey}
            </code>
            <button
              type="button"
              onClick={copyRawKey}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-sky-500"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleCreate} className="grid gap-2.5 sm:grid-cols-[1fr_160px_auto]">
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
      </form>

      {keys.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400">
          No API keys created yet. Create a key above or run <code className="font-mono">npm run api-keys -- create --name &quot;Assistant&quot; --scope read-write</code>.
        </p>
      ) : (
        <div className="space-y-2">
          {keys.map((k) => {
            const isRevoked = Boolean(k.revokedAt);
            return (
              <div
                key={k.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
              >
                <div className="space-y-0.5">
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
                    {isRevoked && (
                      <span className="rounded bg-red-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                        revoked
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    ID: <code className="font-mono">{k.id}</code> · Created {timeAgo(k.createdAt)} ·{' '}
                    {k.lastUsedAt ? `Last used ${timeAgo(k.lastUsedAt)}` : 'Never used'}
                  </p>
                </div>

                {!isRevoked && (
                  <div className="flex items-center gap-2">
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
            );
          })}
        </div>
      )}

      {auditLogs.length > 0 && (
        <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
          <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Recent Write Audit Log
          </p>
          <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1 text-[11px]">
            {auditLogs.slice(0, 15).map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950/40"
              >
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  [{log.apiKeyName}] {log.action} → {log.targetType}:{log.targetId}
                </span>
                <span className="text-slate-400">{timeAgo(log.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
