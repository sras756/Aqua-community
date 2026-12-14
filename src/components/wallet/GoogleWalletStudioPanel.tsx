import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Info,
  KeyRound,
  Loader2,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { connectGoogleWallet, hasWalletAccessToken } from '../../lib/firebase';
import { timeAgo } from '../../lib/format';
import { isSafeHttpUrl } from '../../shared/validators';
import type {
  WalletConfigStatus,
  WalletIssuerProfile,
  WalletPassCategory,
  WalletPassRecord,
  WalletVerifyResult,
} from '../../shared/types';
import { GoogleSignInButton } from '../ui/GoogleSignInButton';

const WALLET_ISSUER_STORAGE = 'aqua_wallet_issuer_id_v1';

const ACCENT_PRESETS = [
  { label: 'Aqua Blue', hex: '#0284c7' },
  { label: 'Obsidian', hex: '#0f172a' },
  { label: 'Emerald', hex: '#059669' },
  { label: 'Indigo', hex: '#4f46e5' },
  { label: 'Crimson', hex: '#be123c' },
] as const;

interface PassTemplatePreset {
  id: string;
  label: string;
  passType: WalletPassCategory;
  cardTitle: string;
  subheader: string;
  hexBackgroundColor: string;
}

const PASS_TEMPLATES: PassTemplatePreset[] = [
  {
    id: 'manga_fan_club',
    label: 'Manga Fan Club Card',
    passType: 'creator',
    cardTitle: 'Manga Fan Club Card',
    subheader: 'Official Reader & Creator Supporter',
    hexBackgroundColor: '#0284c7',
  },
  {
    id: 'launch_event',
    label: 'Launch Event Pass',
    passType: 'event',
    cardTitle: 'Manga Launch Event Pass',
    subheader: 'VIP Premiere & Live Q&A Entry',
    hexBackgroundColor: '#4f46e5',
  },
  {
    id: 'verified_publisher',
    label: 'Verified Publisher Badge',
    passType: 'member',
    cardTitle: 'Verified Publisher Credential',
    subheader: 'Aqua Serialization Partner',
    hexBackgroundColor: '#059669',
  },
  {
    id: 'vip_loyalty',
    label: 'VIP Reader Loyalty',
    passType: 'member',
    cardTitle: 'VIP Reader Loyalty Card',
    subheader: 'Early Chapter Access Member',
    hexBackgroundColor: '#be123c',
  },
];

const PUBLISHING_PITCH_PRESETS = [
  {
    label: 'Creator Loyalty Cards',
    text: 'I plan to offer digital creator loyalty cards and supporter passes for readers of our manga and community studio.',
  },
  {
    label: 'Event & Launch Tickets',
    text: 'I plan to issue QR-verified community event tickets and premiere passes for our online manga and developer showcases.',
  },
  {
    label: 'Member Credentials',
    text: 'I plan to issue verified member and publisher credentials for contributors in our Aqua creator community.',
  },
] as const;

const PASS_STATES: Array<{ value: 'ACTIVE' | 'COMPLETED' | 'EXPIRED'; label: string }> = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'EXPIRED', label: 'Expired' },
];

interface GoogleWalletStudioPanelProps {
  onPassesUpdated?: (passes: WalletPassRecord[]) => void;
}

export function GoogleWalletStudioPanel({ onPassesUpdated }: GoogleWalletStudioPanelProps) {
  const { profile, firebaseUser, loginWithGoogle } = useAuth();

  const [status, setStatus] = useState<WalletConfigStatus | null>(null);
  const [passes, setPasses] = useState<WalletPassRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [walletConnected, setWalletConnected] = useState(() => hasWalletAccessToken());
  const [connectingWallet, setConnectingWallet] = useState(false);

  const [issuerId, setIssuerId] = useState(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem(WALLET_ISSUER_STORAGE) || '' : '',
  );
  const [organizationName, setOrganizationName] = useState('Aqua Creator Studio');
  const [defaultPassType, setDefaultPassType] = useState<WalletPassCategory>('creator');
  const [defaultAccentColor, setDefaultAccentColor] = useState('#0284c7');
  const [savingConfig, setSavingConfig] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<WalletVerifyResult | null>(null);
  const [showConsoleGuide, setShowConsoleGuide] = useState(false);
  const [publishingPitch, setPublishingPitch] = useState<string>(PUBLISHING_PITCH_PRESETS[0].text);

  const [passType, setPassType] = useState<WalletPassCategory>('creator');
  const [cardTitle, setCardTitle] = useState('Aqua Creator Pass');
  const [header, setHeader] = useState('');
  const [subheader, setSubheader] = useState('');
  const [barcodeValue, setBarcodeValue] = useState('');
  const [heroImageUrl, setHeroImageUrl] = useState('');
  const [heroLoadError, setHeroLoadError] = useState(false);
  const [hexBackgroundColor, setHexBackgroundColor] = useState('#0284c7');
  const [previewQrDataUrl, setPreviewQrDataUrl] = useState('');

  const [passSearch, setPassSearch] = useState('');
  const [passStateFilter, setPassStateFilter] = useState<'ALL' | 'ACTIVE' | 'COMPLETED' | 'EXPIRED'>('ALL');

  const [submitting, setSubmitting] = useState(false);
  const [updatingPassId, setUpdatingPassId] = useState<string | null>(null);
  const [sharePass, setSharePass] = useState<WalletPassRecord | null>(null);
  const [shareQrDataUrl, setShareQrDataUrl] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const syncPasses = useCallback(
    (next: WalletPassRecord[]) => {
      setPasses(next);
      onPassesUpdated?.(next);
    },
    [onPassesUpdated],
  );

  const loadWalletState = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ status: WalletConfigStatus; passes: WalletPassRecord[] }>(
        '/api/wallet/status',
      );
      setStatus(data.status);
      syncPasses(data.passes || []);

      const cfg = data.status?.userConfig;
      if (cfg) {
        setIssuerId(cfg.issuerId);
        setOrganizationName(cfg.organizationName || 'Aqua Creator Studio');
        setDefaultPassType(cfg.defaultPassType || 'creator');
        setDefaultAccentColor(cfg.defaultAccentColor || '#0284c7');
        setPassType(cfg.defaultPassType || 'creator');
        setHexBackgroundColor(cfg.defaultAccentColor || '#0284c7');
        if (typeof window !== 'undefined' && cfg.issuerId) {
          window.localStorage.setItem(WALLET_ISSUER_STORAGE, cfg.issuerId);
        }
      } else if (data.status?.issuerId) {
        setIssuerId((prev) => prev || data.status.issuerId);
      }
    } catch {
      syncPasses([]);
    } finally {
      setLoading(false);
    }
  }, [syncPasses]);

  useEffect(() => {
    void loadWalletState();
  }, [loadWalletState, firebaseUser?.uid]);

  useEffect(() => {
    if (!profile) return;
    setHeader((prev) => prev || profile.displayName);
    if (profile.username) {
      setSubheader((prev) => prev || `@${profile.username} · Aqua Community`);
    }
    if (typeof window !== 'undefined') {
      const path = profile.username ? `/u/${profile.username}` : '/';
      setBarcodeValue((prev) => prev || `${window.location.origin}${path}`);
    }
  }, [profile]);

  useEffect(() => {
    setHeroLoadError(false);
  }, [heroImageUrl]);

  useEffect(() => {
    let cancelled = false;
    const value = barcodeValue.trim() || 'https://aqua.community';
    QRCode.toDataURL(value, { width: 120, margin: 1 })
      .then((url) => {
        if (!cancelled) setPreviewQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [barcodeValue]);

  useEffect(() => {
    if (!sharePass) {
      setShareQrDataUrl('');
      return;
    }
    let cancelled = false;
    const target = sharePass.saveUrl || sharePass.barcodeValue;
    QRCode.toDataURL(target, { width: 260, margin: 2 })
      .then((url) => {
        if (!cancelled) setShareQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setShareQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [sharePass]);

  const filteredPasses = useMemo(() => {
    const q = passSearch.trim().toLowerCase();
    return passes.filter((p) => {
      if (passStateFilter !== 'ALL' && p.state !== passStateFilter) return false;
      if (!q) return true;
      return (
        p.cardTitle.toLowerCase().includes(q) ||
        p.header.toLowerCase().includes(q) ||
        p.subheader.toLowerCase().includes(q) ||
        p.objectId.toLowerCase().includes(q)
      );
    });
  }, [passes, passSearch, passStateFilter]);

  const handleIssuerChange = (next: string) => {
    const digitsOnly = next.replace(/[^0-9]/g, '');
    setIssuerId(digitsOnly);
    if (typeof window !== 'undefined') {
      if (digitsOnly) {
        window.localStorage.setItem(WALLET_ISSUER_STORAGE, digitsOnly);
      } else {
        window.localStorage.removeItem(WALLET_ISSUER_STORAGE);
      }
    }
  };

  const handleSaveIssuerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!/^[0-9]{6,30}$/.test(issuerId.trim())) {
      setError('Enter your numeric 6–30 digit Issuer ID from Google Pay & Wallet Console.');
      return;
    }

    setSavingConfig(true);
    try {
      const data = await apiFetch<{ userConfig: WalletIssuerProfile }>('/api/wallet/config', {
        method: 'PUT',
        body: JSON.stringify({
          issuerId: issuerId.trim(),
          organizationName: organizationName.trim() || 'Aqua Creator Studio',
          defaultAccentColor,
          defaultPassType,
        }),
      });
      setStatus((prev) =>
        prev
          ? { ...prev, issuerId: data.userConfig.issuerId, userConfig: data.userConfig }
          : prev,
      );
      setPassType(data.userConfig.defaultPassType);
      setHexBackgroundColor(data.userConfig.defaultAccentColor);
      setNotice('Wallet Issuer Profile saved to your account.');
    } catch (err: any) {
      setError(err?.message || 'Unable to save Wallet Issuer Profile.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleConnectGoogleWallet = async () => {
    setError('');
    setNotice('');
    setConnectingWallet(true);
    try {
      const result = await connectGoogleWallet();
      if (result?.walletAccessToken) {
        setWalletConnected(true);
        setNotice(
          'Google Wallet issuer scope authorized (wallet_object.issuer). Click "Verify Connection" in Step 3.',
        );
      } else if (result) {
        setError('Google did not return a Wallet OAuth access token. Retry authorization.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to authorize Google Wallet.');
    } finally {
      setConnectingWallet(false);
    }
  };

  const handleVerifyConnection = async () => {
    setError('');
    setNotice('');
    setVerifying(true);
    try {
      const data = await apiFetch<{ verification: WalletVerifyResult }>('/api/wallet/verify', {
        method: 'POST',
        includeWalletToken: true,
        body: JSON.stringify({ issuerId: issuerId.trim() }),
      });
      setVerifyResult(data.verification);
      if (data.verification.ok) {
        setNotice(data.verification.message);
      } else {
        setError(data.verification.message);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to verify Google Wallet connection.');
    } finally {
      setVerifying(false);
    }
  };

  const applyTemplate = (tpl: PassTemplatePreset) => {
    setPassType(tpl.passType);
    setCardTitle(tpl.cardTitle);
    setSubheader(
      profile?.username ? `@${profile.username} · ${tpl.subheader}` : tpl.subheader,
    );
    setHexBackgroundColor(tpl.hexBackgroundColor);
    if (profile && !header) {
      setHeader(profile.displayName);
    }
    if (typeof window !== 'undefined') {
      const path = profile?.username ? `/u/${profile.username}` : '/';
      setBarcodeValue(`${window.location.origin}${path}?pass=${tpl.id}`);
    }
    setNotice(`Loaded "${tpl.label}" template. Customize details and issue your pass.`);
  };

  const handleIssuePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!walletConnected && !status?.hasServiceAccount) {
      setError(
        'Authorize Google Wallet in Step 2 first (or configure a server Service Account).',
      );
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<{ pass: WalletPassRecord }>('/api/wallet/passes', {
        method: 'POST',
        includeWalletToken: true,
        body: JSON.stringify({
          issuerId: issuerId.trim(),
          passType,
          cardTitle: cardTitle.trim(),
          header: header.trim(),
          subheader: subheader.trim(),
          barcodeValue: barcodeValue.trim(),
          heroImageUrl: heroImageUrl.trim(),
          hexBackgroundColor,
        }),
      });
      syncPasses([data.pass, ...passes]);
      setNotice(`Issued live pass "${data.pass.objectId}" via Google Wallet API.`);
    } catch (err: any) {
      setError(err?.message || 'Failed to issue Google Wallet pass.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdatePassState = async (
    passId: string,
    nextState: 'ACTIVE' | 'COMPLETED' | 'EXPIRED',
  ) => {
    setError('');
    setUpdatingPassId(passId);
    try {
      const data = await apiFetch<{ pass: WalletPassRecord }>(`/api/wallet/passes/${passId}`, {
        method: 'PATCH',
        includeWalletToken: true,
        body: JSON.stringify({ state: nextState }),
      });
      syncPasses(passes.map((p) => (p.id === passId ? data.pass : p)));
      setSharePass((prev) => (prev && prev.id === passId ? data.pass : prev));
      setNotice(`Updated pass state to ${nextState}.`);
    } catch (err: any) {
      setError(err?.message || 'Unable to update pass state.');
    } finally {
      setUpdatingPassId(null);
    }
  };

  const handleDeletePass = async (passId: string) => {
    setError('');
    try {
      await apiFetch(`/api/wallet/passes/${passId}`, { method: 'DELETE' });
      syncPasses(passes.filter((p) => p.id !== passId));
      if (sharePass?.id === passId) setSharePass(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to remove pass record.');
    }
  };

  const handleCopyText = async (key: string, text: string) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const step1Done = Boolean(status?.userConfig?.issuerId && /^[0-9]{6,30}$/.test(status.userConfig.issuerId));
  const step2Done = Boolean(walletConnected || status?.hasServiceAccount);
  const step3Done = Boolean(verifyResult?.ok || passes.length > 0);
  const completedSteps = [step1Done, step2Done, step3Done].filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Guided Setup & Issuer Readiness */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 p-5 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
              <Wallet className="h-4 w-4" />
              <span>Google Wallet Objects API v1</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {completedSteps}/3 steps ready
              </span>
            </div>
            <h2 className="mt-1 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Google Wallet Pass Studio
            </h2>
            <p className="mt-0.5 max-w-2xl text-xs text-slate-600 dark:text-slate-400">
              Save your Issuer Profile once, authorize issuer access, verify your connection, and issue live Generic Passes with scannable QR sharing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://pay.google.com/business/console"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Wallet Console
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={handleConnectGoogleWallet}
              disabled={connectingWallet}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${
                walletConnected
                  ? 'bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500'
                  : 'bg-sky-600 hover:bg-sky-700 dark:bg-sky-500'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              {connectingWallet
                ? 'Authorizing...'
                : walletConnected
                  ? 'Wallet Scope Authorized'
                  : 'Authorize Google Wallet'}
            </button>
          </div>
        </div>

        {/* 3-Step Hairline Pipeline (No Cards-Inside-Cards) */}
        <div className="grid divide-y divide-slate-200 md:grid-cols-3 md:divide-x md:divide-y-0 dark:divide-slate-800">
          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                01. Save Issuer Profile
              </span>
              {step1Done ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Saved
                </span>
              ) : (
                <span className="font-mono text-[11px] text-slate-400">Required</span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              {step1Done
                ? `ID ${status?.userConfig?.issuerId} · ${status?.userConfig?.organizationName}`
                : 'Paste your numeric Google Wallet Issuer ID below and save.'}
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                02. Authorize Access
              </span>
              {step2Done ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                </span>
              ) : (
                <span className="font-mono text-[11px] text-slate-400">OAuth / SA</span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              {status?.hasServiceAccount
                ? 'Server Service Account configured (Save links active).'
                : walletConnected
                  ? 'Google Wallet OAuth scope authorized for this session.'
                  : 'Grant wallet_object.issuer access to publish live passes.'}
            </p>
            {!step2Done && profile && (
              <button
                type="button"
                onClick={handleConnectGoogleWallet}
                disabled={connectingWallet}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
              >
                Authorize Now →
              </button>
            )}
          </div>

          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                03. Verify Connection
              </span>
              {step3Done ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                </span>
              ) : (
                <span className="font-mono text-[11px] text-slate-400">1-Click Check</span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              {verifyResult?.ok
                ? 'Verified against Google Wallet API v1.'
                : 'Run a preflight check before issuing passes.'}
            </p>
            {profile && (
              <div className="mt-2.5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleVerifyConnection}
                  disabled={verifying}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {verifying ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShieldCheck className="h-3 w-3" />}
                  {verifying ? 'Verifying...' : 'Verify Connection'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowConsoleGuide((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  <Info className="h-3.5 w-3.5" />
                  Publishing Access Helper
                  {showConsoleGuide ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              </div>
            )}
          </div>
        </div>

        {verifyResult && (
          <div
            className={`mx-5 mb-4 rounded-lg border px-4 py-3 text-xs ${
              verifyResult.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200'
            }`}
          >
            <p className="font-semibold">{verifyResult.message}</p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 opacity-90">
              {verifyResult.details.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        {profile && (
          <form
            onSubmit={handleSaveIssuerProfile}
            className="grid gap-3 border-t border-slate-200 p-5 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.2fr_0.9fr_0.9fr_auto] dark:border-slate-800"
          >
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Saved Numeric Issuer ID *
              </label>
              <input
                type="text"
                required
                inputMode="numeric"
                value={issuerId}
                onChange={(e) => handleIssuerChange(e.target.value)}
                placeholder="3388000000022XXXXXX"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Studio / Brand Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                placeholder="Aqua Creator Studio"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Default Category
              </label>
              <select
                value={defaultPassType}
                onChange={(e) => setDefaultPassType(e.target.value as WalletPassCategory)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              >
                <option value="creator">Creator Membership</option>
                <option value="member">Member Credential</option>
                <option value="event">Community Event</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Default Color
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(defaultAccentColor) ? defaultAccentColor : '#0284c7'}
                  onChange={(e) => setDefaultAccentColor(e.target.value)}
                  aria-label="Default accent color picker"
                  className="h-8 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#070b12]"
                />
                <input
                  type="text"
                  value={defaultAccentColor}
                  onChange={(e) => setDefaultAccentColor(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingConfig}
                className="w-full rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-slate-800 disabled:opacity-60 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                {savingConfig ? 'Saving...' : 'Save Issuer Profile'}
              </button>
            </div>
          </form>
        )}

        {/* Publishing Access & Console Guide Drawer */}
        {showConsoleGuide && (
          <div className="space-y-4 border-t border-slate-200 bg-slate-50/70 p-5 text-xs dark:border-slate-800 dark:bg-[#070b12]/60">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                  Google Wallet Publishing Access Application Helper (Max 200 characters)
                </h4>
                <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                  Prepare and copy your concise Passes use-case summary for the Google Pay &amp; Wallet Console publishing review (up to 3 business days).
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PUBLISHING_PITCH_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setPublishingPitch(preset.text)}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-300"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <textarea
                rows={2}
                maxLength={200}
                value={publishingPitch}
                onChange={(e) => setPublishingPitch(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    publishingPitch.length > 200
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {publishingPitch.length}/200 characters
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyText('publishing_pitch', publishingPitch)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200"
                >
                  {copiedId === 'publishing_pitch' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied Pitch
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Application Text
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid gap-4 border-t border-slate-200 pt-4 md:grid-cols-2 dark:border-slate-800">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    1. Enable Wallet API &amp; OAuth Consent
                  </span>
                  <a
                    href="https://console.cloud.google.com/apis/library/walletobjects.googleapis.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    Cloud Console <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Enable <code className="font-mono text-[11px]">walletobjects.googleapis.com</code> and add test Gmail accounts if your OAuth Consent screen is in Testing mode.
                </p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    2. Service Account Save Links (Optional)
                  </span>
                  <a
                    href="https://pay.google.com/business/console"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    Wallet Console <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <p className="text-slate-600 dark:text-slate-400">
                  Invite a Service Account in Wallet Console and set <code className="font-mono text-[11px]">GOOGLE_WALLET_SERVICE_ACCOUNT_JSON</code> to generate signed <code className="font-mono text-[11px]">pay.google.com/gp/v/save/...</code> links.
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {!profile ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0d1420]">
          <Wallet className="mx-auto h-9 w-9 text-sky-600 dark:text-sky-400" />
          <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            Sign in to issue Google Wallet Passes
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Authenticate with Google to save your Issuer Profile and bind Generic Passes to your Aqua account.
          </p>
          <div className="mt-4 flex justify-center">
            <GoogleSignInButton onClick={loginWithGoogle} />
          </div>
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <form
            onSubmit={handleIssuePass}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Create &amp; Issue Generic Pass
              </h3>
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                Issuer: {issuerId || 'Unset'}
              </span>
            </div>

            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                1-Click Pass Templates
              </p>
              <div className="flex flex-wrap gap-2">
                {PASS_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:border-sky-400 hover:bg-white hover:text-sky-700 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-200 dark:hover:border-sky-500 dark:hover:text-sky-300"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Google Wallet Issuer ID *
                </label>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  value={issuerId}
                  onChange={(e) => handleIssuerChange(e.target.value)}
                  placeholder="3388000000022XXXXXX"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Pass Category
                </label>
                <select
                  value={passType}
                  onChange={(e) => {
                    const next = e.target.value as WalletPassCategory;
                    setPassType(next);
                    if (next === 'creator') setCardTitle('Aqua Creator Pass');
                    else if (next === 'member') setCardTitle('Aqua Member Card');
                    else setCardTitle('Aqua Community Event');
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                >
                  <option value="creator">Creator Membership</option>
                  <option value="member">Member Credential</option>
                  <option value="event">Community Event Pass</option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Card Title *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={cardTitle}
                  onChange={(e) => setCardTitle(e.target.value)}
                  placeholder="Aqua Creator Pass"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Primary Header (Holder Name) *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={header}
                  onChange={(e) => setHeader(e.target.value)}
                  placeholder="Display name or event title"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Subheader / Role
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={subheader}
                  onChange={(e) => setSubheader(e.target.value)}
                  placeholder="@handle · Verified Creator"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  QR / Barcode Value *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={300}
                  value={barcodeValue}
                  onChange={(e) => setBarcodeValue(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Hero Banner Image URL (optional HTTPS)
                </label>
                <input
                  type="url"
                  value={heroImageUrl}
                  onChange={(e) => setHeroImageUrl(e.target.value)}
                  placeholder="https://example.com/banner.jpg"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Card Accent Color
                </label>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => setHexBackgroundColor(preset.hex)}
                      title={preset.label}
                      aria-label={preset.label}
                      className={`h-7 w-7 rounded-full border-2 transition-transform ${
                        hexBackgroundColor.toLowerCase() === preset.hex.toLowerCase()
                          ? 'scale-110 border-slate-900 dark:border-white'
                          : 'border-white dark:border-slate-800'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    />
                  ))}
                  <input
                    type="text"
                    value={hexBackgroundColor}
                    onChange={(e) => setHexBackgroundColor(e.target.value)}
                    aria-label="Custom hex background color"
                    className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-sky-600 px-5 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 hover:bg-sky-700 disabled:opacity-60 dark:bg-sky-500 dark:hover:bg-sky-400"
              >
                <Wallet className="h-4 w-4" />
                {submitting ? 'Syncing with Google Wallet...' : 'Issue Google Wallet Pass'}
              </button>
            </div>
          </form>

          {/* Live Pass Preview */}
          <aside className="space-y-3 lg:sticky lg:top-20">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Live Pass Preview
              </p>
              <span className="font-mono text-[11px] text-slate-400">Generic Pass</span>
            </div>
            <div
              className="overflow-hidden rounded-2xl border border-black/10 p-5 text-white shadow-sm"
              style={{
                backgroundColor: /^#[0-9a-fA-F]{6}$/.test(hexBackgroundColor)
                  ? hexBackgroundColor
                  : '#0284c7',
              }}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium opacity-90">
                <span className="truncate">{cardTitle || 'Aqua Creator Pass'}</span>
                <span className="font-mono text-[11px] uppercase tracking-wider">{passType}</span>
              </div>

              <div className="mt-5">
                <p className="text-xl font-bold leading-tight">
                  {header || profile.displayName}
                </p>
                {subheader && <p className="mt-1 text-xs opacity-90">{subheader}</p>}
              </div>

              {heroImageUrl && isSafeHttpUrl(heroImageUrl) && !heroLoadError && (
                <div className="mt-4 overflow-hidden rounded-lg bg-black/15">
                  <img
                    src={heroImageUrl}
                    alt="Pass cover"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroLoadError(true)}
                    className="h-28 w-full object-cover"
                  />
                </div>
              )}

              <div className="mt-5 flex items-center justify-between gap-3 rounded-xl bg-white p-3 text-slate-900">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold tracking-wider text-slate-500">
                    Scan Credential QR
                  </p>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-slate-800">
                    {barcodeValue || '—'}
                  </p>
                </div>
                {previewQrDataUrl ? (
                  <img
                    src={previewQrDataUrl}
                    alt="Live credential QR code"
                    className="h-14 w-14 shrink-0 rounded"
                  />
                ) : (
                  <QrCode className="h-10 w-10 shrink-0 text-slate-900" />
                )}
              </div>

              <div className="mt-4 flex items-center justify-between text-[11px] opacity-85">
                <span className="font-mono tabular-nums">Issuer: {issuerId || 'Unset'}</span>
                <span className="truncate">{organizationName || 'Google Wallet'}</span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Issued Passes Directory */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            Issued Passes ({passes.length})
          </h3>

          {passes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={passSearch}
                  onChange={(e) => setPassSearch(e.target.value)}
                  placeholder="Search passes..."
                  className="w-44 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#070b12]">
                {(['ALL', 'ACTIVE', 'COMPLETED', 'EXPIRED'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPassStateFilter(st)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      passStateFilter === st
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {st === 'ALL' ? 'All' : st.charAt(0) + st.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {loading ? (
          <div className="h-24 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
        ) : filteredPasses.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {passes.length === 0
              ? 'No Google Wallet passes issued yet. Save your Issuer Profile, authorize access, and issue your first live Generic Pass.'
              : 'No issued passes match the current filter.'}
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredPasses.map((pass) => (
              <div
                key={pass.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-[#070b12]/70"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: pass.hexBackgroundColor || '#0284c7' }}
                        aria-hidden="true"
                      />
                      <span>Synced</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{pass.state}</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {timeAgo(pass.createdAt)}
                    </span>
                  </div>
                  <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {pass.cardTitle} — {pass.header}
                  </p>
                  {pass.subheader && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">{pass.subheader}</p>
                  )}
                  <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Object: {pass.objectId}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="mr-1 text-slate-500 dark:text-slate-400">Status:</span>
                  {PASS_STATES.map((st) => (
                    <button
                      key={st.value}
                      type="button"
                      disabled={updatingPassId === pass.id || pass.state === st.value}
                      onClick={() => handleUpdatePassState(pass.id, st.value)}
                      className={`rounded-md border px-2 py-0.5 font-medium whitespace-nowrap shrink-0 transition-colors ${
                        pass.state === st.value
                          ? 'border-sky-600 bg-sky-600 text-white dark:border-sky-500 dark:bg-sky-500'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {pass.saveUrl ? (
                      <a
                        href={pass.saveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Add to Wallet
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <a
                        href={`https://pay.google.com/business/console/passes/BCR2DN/${encodeURIComponent(pass.issuerId)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                      >
                        Console
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => setSharePass(pass)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Share QR
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyText(pass.id, pass.saveUrl || pass.barcodeValue)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {copiedId === pass.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Link
                        </>
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeletePass(pass.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-300 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {sharePass && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Share Google Wallet Pass QR"
          onClick={() => setSharePass(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0d1420]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {sharePass.cardTitle}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {sharePass.header} · {sharePass.state}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSharePass(null)}
                aria-label="Close QR share modal"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700">
              {shareQrDataUrl ? (
                <img
                  src={shareQrDataUrl}
                  alt={`QR Code for ${sharePass.cardTitle}`}
                  className="h-56 w-56 rounded"
                />
              ) : (
                <div className="flex h-56 w-56 items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
                </div>
              )}
              <p className="mt-2 max-w-full truncate font-mono text-[11px] text-slate-600">
                {sharePass.saveUrl || sharePass.barcodeValue}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  handleCopyText(`modal_${sharePass.id}`, sharePass.saveUrl || sharePass.barcodeValue)
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-200"
              >
                {copiedId === `modal_${sharePass.id}` ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied to Clipboard
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy {sharePass.saveUrl ? 'Save URL' : 'QR Value'}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setSharePass(null)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
