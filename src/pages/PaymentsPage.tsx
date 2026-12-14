import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Download,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Settings2,
  Smartphone,
  Star,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { QuickAddPaymentMethod } from '../components/payments/QuickAddPaymentMethod';
import { SeoHead } from '../components/seo/SeoHead';
import { EmptyState } from '../components/ui/EmptyState';
import { GoogleWalletStudioPanel } from '../components/wallet/GoogleWalletStudioPanel';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatExpiryInput, parseExpiryInput } from '../lib/cardUtils';
import { formatDate } from '../lib/format';
import { buildUpiPaymentUri } from '../lib/googlePay';
import {
  AD_CAMPAIGN_PLANS,
  POST_PUBLISH_PLANS,
  formatCurrencyCents,
  formatUsdCents,
} from '../shared/pricing';
import { UPI_VPA_REGEX } from '../shared/validators';
import type {
  CreatorEarningsSummary,
  GooglePayEnvironment,
  GooglePayGateway,
  GooglePayMerchantConfig,
  MangaCurrency,
  PaymentMethodRecord,
  PaymentTransactionPurpose,
  PaymentTransactionRecord,
  WalletPassRecord,
} from '../shared/types';

export type PaymentsHubTab = 'methods' | 'ledger' | 'earnings' | 'gateway' | 'wallet';

const ALL_TABS: PaymentsHubTab[] = ['methods', 'ledger', 'earnings', 'gateway', 'wallet'];

function cardBrandSurfaceClass(brand: string): string {
  const b = brand.toLowerCase();
  if (b.includes('visa')) return 'from-slate-900 via-slate-900 to-sky-950';
  if (b.includes('master')) return 'from-slate-900 via-zinc-900 to-amber-950';
  if (b.includes('amex') || b.includes('american')) return 'from-slate-900 via-slate-800 to-cyan-950';
  if (b.includes('rupay')) return 'from-slate-900 via-indigo-950 to-slate-900';
  return 'from-slate-900 via-slate-900 to-slate-800';
}

function purposeLabel(purpose: PaymentTransactionPurpose): string {
  if (purpose === 'sponsored_ad') return 'Sponsored Ad';
  if (purpose === 'manga_series_unlock') return 'Manga Unlock';
  return 'Post Fee';
}

export function PaymentsPage({ defaultTab = 'methods' }: { defaultTab?: PaymentsHubTab }) {
  const { firebaseUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [methods, setMethods] = useState<PaymentMethodRecord[]>([]);
  const [transactions, setTransactions] = useState<PaymentTransactionRecord[]>([]);
  const [earnings, setEarnings] = useState<CreatorEarningsSummary | null>(null);
  const [walletPasses, setWalletPasses] = useState<WalletPassRecord[]>([]);
  const [gatewayConfig, setGatewayConfig] = useState<GooglePayMerchantConfig>({
    enabled: true,
    environment: 'TEST',
    merchantId: '',
    merchantName: 'Aqua Community',
    gateway: 'example',
    gatewayMerchantId: '',
    countryCode: 'US',
    upiEnabled: true,
    upiVpa: '',
    upiMerchantName: '',
    updatedAt: '',
  });

  const urlTab = searchParams.get('tab') as PaymentsHubTab | null;
  const resolvedInitialTab: PaymentsHubTab =
    urlTab && ALL_TABS.includes(urlTab) ? urlTab : defaultTab;

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<PaymentsHubTab>(resolvedInitialTab);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Vault UI state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showFeeSchedule, setShowFeeSchedule] = useState(false);
  const [editingMethod, setEditingMethod] = useState<PaymentMethodRecord | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editBillingName, setEditBillingName] = useState('');
  const [editUpiId, setEditUpiId] = useState('');
  const [editExpiry, setEditExpiry] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const [upiPreviewQrMap, setUpiPreviewQrMap] = useState<Record<string, string>>({});
  const [activeUpiQrMethodId, setActiveUpiQrMethodId] = useState<string | null>(null);

  // Ledger state
  const [txFilter, setTxFilter] = useState<'all' | 'paid' | 'refunded'>('all');
  const [txPurposeFilter, setTxPurposeFilter] = useState<'all' | PaymentTransactionPurpose>('all');
  const [txSearch, setTxSearch] = useState('');
  const [activeReceipt, setActiveReceipt] = useState<PaymentTransactionRecord | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);

  // Gateway config state
  const [savingGateway, setSavingGateway] = useState(false);
  const [upiTestAmountCents, setUpiTestAmountCents] = useState(10000);
  const [upiTestQr, setUpiTestQr] = useState('');
  const [upiTestUri, setUpiTestUri] = useState('');

  useEffect(() => {
    if (urlTab && ALL_TABS.includes(urlTab)) {
      setActiveTab(urlTab);
    } else {
      setActiveTab(defaultTab);
    }
  }, [urlTab, defaultTab]);

  const selectTab = (tab: PaymentsHubTab) => {
    setActiveTab(tab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, tRes, gRes, eRes, wRes] = await Promise.all([
        apiFetch<{ methods: PaymentMethodRecord[] }>('/api/payments/methods'),
        apiFetch<{ transactions: PaymentTransactionRecord[] }>('/api/payments/transactions'),
        apiFetch<{ config: GooglePayMerchantConfig }>('/api/payments/gateway-config'),
        apiFetch<{ earnings: CreatorEarningsSummary }>('/api/payments/earnings').catch(() => ({
          earnings: null,
        })),
        apiFetch<{ passes: WalletPassRecord[] }>('/api/wallet/status').catch(() => ({
          passes: [],
        })),
      ]);
      setMethods(mRes.methods || []);
      setTransactions(tRes.transactions || []);
      if (gRes.config) setGatewayConfig(gRes.config);
      if (eRes.earnings) setEarnings(eRes.earnings);
      if (wRes.passes) setWalletPasses(wRes.passes);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to load billing data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (firebaseUser) {
      void loadAll();
    } else {
      setLoading(false);
    }
  }, [firebaseUser, loadAll]);

  useEffect(() => {
    const vpa = (gatewayConfig.upiVpa || '').trim();
    if (!gatewayConfig.upiEnabled || !UPI_VPA_REGEX.test(vpa)) {
      setUpiTestQr('');
      setUpiTestUri('');
      return;
    }
    let cancelled = false;
    const uri = buildUpiPaymentUri({
      vpa,
      merchantName: gatewayConfig.upiMerchantName || gatewayConfig.merchantName || 'Aqua Studio',
      amountCents: upiTestAmountCents,
      currency: 'INR',
      transactionNote: 'Aqua Google Pay UPI Checkout',
    });
    setUpiTestUri(uri);
    QRCode.toDataURL(uri, { width: 168, margin: 1 })
      .then((url) => {
        if (!cancelled) setUpiTestQr(url);
      })
      .catch(() => {
        if (!cancelled) setUpiTestQr('');
      });
    return () => {
      cancelled = true;
    };
  }, [
    gatewayConfig.upiEnabled,
    gatewayConfig.upiVpa,
    gatewayConfig.upiMerchantName,
    gatewayConfig.merchantName,
    upiTestAmountCents,
  ]);

  const handleToggleUpiMethodQr = async (method: PaymentMethodRecord) => {
    if (activeUpiQrMethodId === method.id) {
      setActiveUpiQrMethodId(null);
      return;
    }
    setActiveUpiQrMethodId(method.id);
    if (!method.upiId || upiPreviewQrMap[method.id]) return;
    try {
      const uri = buildUpiPaymentUri({
        vpa: method.upiId,
        merchantName: method.billingName || method.label || 'Aqua Member',
        amountCents: 10000,
        currency: 'INR',
        transactionNote: 'Aqua UPI Handle Verification',
      });
      const qr = await QRCode.toDataURL(uri, { width: 120, margin: 1 });
      setUpiPreviewQrMap((prev) => ({ ...prev, [method.id]: qr }));
    } catch {
      // ignore qr generation error
    }
  };

  const handleCopy = async (key: string, value: string) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return transactions.filter((t) => {
      if (txFilter !== 'all' && t.status !== txFilter) return false;
      if (txPurposeFilter !== 'all' && t.purpose !== txPurposeFilter) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.brand.toLowerCase().includes(q) ||
        t.last4.toLowerCase().includes(q) ||
        t.paymentReference.toLowerCase().includes(q)
      );
    });
  }, [transactions, txFilter, txPurposeFilter, txSearch]);

  const spendSummaryText = useMemo(() => {
    const paid = transactions.filter((t) => t.status === 'paid');
    if (paid.length === 0) return formatUsdCents(0);
    const byCur = new Map<MangaCurrency, number>();
    for (const tx of paid) {
      const cur = (tx.currency || 'USD') as MangaCurrency;
      byCur.set(cur, (byCur.get(cur) || 0) + Number(tx.amountCents || 0));
    }
    return Array.from(byCur.entries())
      .map(([cur, cents]) => formatCurrencyCents(cents, cur))
      .join(' · ');
  }, [transactions]);

  const earningsSummaryText = useMemo(() => {
    if (!earnings || earnings.totalsByCurrency.length === 0) {
      return formatUsdCents(0);
    }
    return earnings.totalsByCurrency
      .map((item) => formatCurrencyCents(item.grossCents, item.currency))
      .join(' · ');
  }, [earnings]);

  const defaultMethod = useMemo(
    () => methods.find((m) => m.isDefault) || methods[0] || null,
    [methods],
  );

  const activePassesCount = useMemo(
    () => walletPasses.filter((p) => p.state === 'ACTIVE').length,
    [walletPasses],
  );

  const handleSetDefault = async (id: string) => {
    setErrorMessage('');
    setStatusMessage('');
    try {
      await apiFetch(`/api/payments/methods/${id}/default`, { method: 'PATCH' });
      await loadAll();
      setStatusMessage('Updated default payment method.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to update default payment method.');
    }
  };

  const handleDeleteMethod = async (id: string) => {
    setErrorMessage('');
    setStatusMessage('');
    try {
      await apiFetch(`/api/payments/methods/${id}`, { method: 'DELETE' });
      await loadAll();
      setStatusMessage('Removed payment method.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to delete payment method.');
    }
  };

  const openEditMethod = (method: PaymentMethodRecord) => {
    setEditingMethod(method);
    setEditLabel(method.label);
    setEditBillingName(method.billingName);
    setEditUpiId(method.upiId || '');
    setEditExpiry(
      method.expMonth && method.expYear
        ? `${String(method.expMonth).padStart(2, '0')}/${String(method.expYear).slice(-2)}`
        : '',
    );
    setEditError('');
  };

  const handleSaveEditMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMethod) return;
    setEditError('');
    const payload: Record<string, unknown> = {
      label: editLabel.trim(),
      billingName: editBillingName.trim(),
    };
    if (editingMethod.type === 'upi') {
      const normalized = editUpiId.trim().toLowerCase();
      if (!UPI_VPA_REGEX.test(normalized)) {
        setEditError('Enter a valid UPI ID (e.g. username@okaxis).');
        return;
      }
      payload.upiId = normalized;
    }
    if (editingMethod.type === 'card' && editExpiry.trim()) {
      const parsed = parseExpiryInput(editExpiry);
      if (!parsed.expMonth || !parsed.expYear || parsed.error) {
        setEditError(parsed.error || 'Enter expiry as MM/YY.');
        return;
      }
      payload.expMonth = parsed.expMonth;
      payload.expYear = parsed.expYear;
    }

    setSavingEdit(true);
    try {
      await apiFetch<{ method: PaymentMethodRecord }>(`/api/payments/methods/${editingMethod.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditingMethod(null);
      await loadAll();
      setStatusMessage('Updated payment method details.');
    } catch (err: any) {
      setEditError(err?.message || 'Unable to update payment method.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRefundTransaction = async (tx: PaymentTransactionRecord) => {
    setErrorMessage('');
    setStatusMessage('');
    setRefundingId(tx.id);
    try {
      const res = await apiFetch<{ transaction: PaymentTransactionRecord }>(
        `/api/payments/transactions/${tx.id}/refund`,
        { method: 'POST' },
      );
      setTransactions((prev) => prev.map((t) => (t.id === tx.id ? res.transaction : t)));
      setActiveReceipt(res.transaction);
      setStatusMessage(`Marked transaction ${tx.id} as refunded.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to process refund.');
    } finally {
      setRefundingId(null);
    }
  };

  const handleSaveGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setStatusMessage('');
    setSavingGateway(true);
    try {
      const res = await apiFetch<{ config: GooglePayMerchantConfig }>('/api/payments/gateway-config', {
        method: 'PUT',
        body: JSON.stringify(gatewayConfig),
      });
      setGatewayConfig(res.config);
      setStatusMessage('Saved Google Pay & UPI gateway configuration.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to save Google Pay & UPI gateway configuration.');
    } finally {
      setSavingGateway(false);
    }
  };

  const applyGatewayPreset = (preset: 'upi_india' | 'razorpay_india' | 'stripe_global' | 'sandbox') => {
    if (preset === 'upi_india') {
      setGatewayConfig((c) => ({
        ...c,
        enabled: true,
        gateway: 'upi_direct',
        countryCode: 'IN',
        upiEnabled: true,
      }));
    } else if (preset === 'razorpay_india') {
      setGatewayConfig((c) => ({
        ...c,
        enabled: true,
        gateway: 'razorpay',
        countryCode: 'IN',
        upiEnabled: true,
      }));
    } else if (preset === 'stripe_global') {
      setGatewayConfig((c) => ({
        ...c,
        enabled: true,
        gateway: 'stripe',
        countryCode: 'US',
      }));
    } else {
      setGatewayConfig((c) => ({
        ...c,
        enabled: true,
        environment: 'TEST',
        gateway: 'example',
        countryCode: 'US',
        upiEnabled: true,
      }));
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Transaction ID',
      'Date',
      'Purpose',
      'Tier',
      'Description',
      'Amount',
      'Currency',
      'Method',
      'Handle/Last4',
      'Status',
      'Reference',
    ];
    const rows = filteredTransactions.map((t) => [
      t.id,
      t.createdAt,
      t.purpose,
      t.tier,
      `"${(t.description || '').replace(/"/g, '""')}"`,
      (t.amountCents / 100).toFixed(2),
      t.currency || 'USD',
      t.brand || t.paymentType,
      t.last4 || '',
      t.status,
      t.paymentReference,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aqua-billing-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!firebaseUser && activeTab !== 'wallet') {
    return (
      <>
        <SeoHead
          title="Payments, UPI & Google Wallet"
          description="Manage saved cards, Google Pay UPI IDs, creator manga earnings, billing receipts, and Google Wallet Generic Passes."
        />
        <EmptyState
          title="Sign in to manage Payments, UPI & Google Wallet"
          description="Save a card, UPI ID, or bank account to pay for sponsored ads, featured posts, paid manga series, track creator earnings, and issue Google Wallet Passes."
          actionLabel="Sign In"
          actionTo="/login"
        />
      </>
    );
  }

  return (
    <div className="space-y-6">
      <SeoHead
        title="Payments, UPI & Google Wallet"
        description="Unified billing hub for Cards, Google Pay UPI, creator manga revenue, receipts ledger, and Google Wallet Generic Pass Studio."
      />

      {/* Editorial Studio Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0d1420]">
        <div>
          <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
            Billing, Creator Revenue &amp; Pass Studio
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Payments, UPI &amp; Google Wallet
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Vault cards and UPI handles, track paid manga earnings, inspect receipts, and issue Google Wallet Passes.
          </p>
        </div>

        {firebaseUser && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/ads"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Sponsored Ads
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400"
            >
              <Plus className="h-4 w-4" />
              Add Card / UPI
            </button>
          </div>
        )}
      </header>

      {/* 4-Column Financial KPI Strip */}
      {firebaseUser && (
        <section
          aria-label="Financial Overview"
          className="grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0d1420]"
        >
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Cumulative Spend</p>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {spendSummaryText}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {transactions.filter((t) => t.status === 'paid').length} paid receipts
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Creator Manga Revenue</p>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {earningsSummaryText}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {earnings?.totalUnlocks || 0} reader unlocks · {earnings?.paidSeriesCount || 0} paid series
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Saved Methods &amp; UPI</p>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {methods.length}
            </p>
            <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {defaultMethod ? `Default: ${defaultMethod.label}` : 'No default method saved'}
            </p>
          </div>

          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Google Wallet Passes</p>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {walletPasses.length}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {activePassesCount} active passes synced
            </p>
          </div>
        </section>
      )}

      {statusMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {errorMessage}
        </div>
      )}

      {/* Unified Segmented Navigation Tabs */}
      <nav
        aria-label="Payments & Wallet Sections"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0d1420]"
      >
        {[
          { id: 'methods' as const, label: `Methods & Cards (${methods.length})`, icon: CreditCard },
          { id: 'ledger' as const, label: `Ledger & Receipts (${transactions.length})`, icon: Receipt },
          { id: 'earnings' as const, label: `Creator Earnings (${earnings?.totalUnlocks || 0})`, icon: TrendingUp },
          { id: 'gateway' as const, label: 'Google Pay & UPI', icon: Settings2 },
          { id: 'wallet' as const, label: `Google Wallet (${walletPasses.length})`, icon: Wallet },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectTab(tab.id)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-sky-600 text-white dark:bg-sky-500'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#070b12] dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Active Workspace Content */}
      {activeTab === 'wallet' ? (
        <GoogleWalletStudioPanel onPassesUpdated={setWalletPasses} />
      ) : loading ? (
        <div className="h-48 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800" />
      ) : activeTab === 'methods' ? (
        <div className="space-y-5">
          {methods.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-[#0d1420]">
              <CreditCard className="mx-auto h-8 w-8 text-sky-600 dark:text-sky-400" />
              <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                No payment methods saved yet
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Save a masked card, Google Pay UPI handle, or bank account for one-click sponsored ads, featured posts, and paid manga unlocks.
              </p>
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add First Payment Method
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {methods.map((method) => {
                const isCard = method.type === 'card';
                const isUpi = method.type === 'upi';
                const Icon = isUpi
                  ? QrCode
                  : method.type === 'google_pay'
                    ? Smartphone
                    : method.type === 'bank_account'
                      ? Building2
                      : CreditCard;
                const showQrForThis = activeUpiQrMethodId === method.id;

                return (
                  <div
                    key={method.id}
                    className={`flex flex-col justify-between overflow-hidden rounded-xl border bg-white dark:bg-[#0d1420] ${
                      method.isDefault
                        ? 'border-sky-500 dark:border-sky-500'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {/* Visual Card Header / Method Showcase */}
                    {isCard ? (
                      <div
                        className={`bg-gradient-to-br ${cardBrandSurfaceClass(method.brand)} p-4 text-white`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="inline-block h-4 w-6 rounded-[3px] border border-amber-300/40 bg-amber-400/20"
                              aria-hidden="true"
                            />
                            <span className="text-xs font-semibold tracking-wide">
                              {method.brand || 'Card'}
                            </span>
                          </div>
                          {method.isDefault && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-300">
                              <Star className="h-3 w-3 fill-current" />
                              Default
                            </span>
                          )}
                        </div>
                        <p className="mt-4 font-mono text-base tracking-[0.18em] tabular-nums">
                          •••• •••• •••• {method.last4 || '••••'}
                        </p>
                        <div className="mt-3 flex items-end justify-between text-xs text-slate-300">
                          <span className="truncate font-medium text-white">
                            {method.billingName}
                          </span>
                          <span className="font-mono tabular-nums">
                            {method.expMonth && method.expYear
                              ? `${String(method.expMonth).padStart(2, '0')}/${String(method.expYear).slice(-2)}`
                              : '—'}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4 dark:border-slate-800/80">
                        <div className="flex items-start gap-3">
                          <div className="rounded-lg bg-slate-100 p-2.5 text-slate-700 dark:bg-[#070b12] dark:text-sky-400">
                            <Icon className="h-5 w-5" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {method.label}
                              </p>
                              {method.isDefault && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400">
                                  <Star className="h-3 w-3 fill-current" />
                                  Default
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                              {isUpi && method.upiId
                                ? method.upiId
                                : method.last4
                                  ? `${method.brand} ···· ${method.last4}`
                                  : method.brand}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              Holder: {method.billingName}
                            </p>
                          </div>
                        </div>

                        {isUpi && method.upiId && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleCopy(`upi_${method.id}`, method.upiId || '')}
                              className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {copiedKey === `upi_${method.id}` ? 'Copied' : 'Copy VPA'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleUpiMethodQr(method)}
                              className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-sky-600 hover:bg-slate-50 dark:border-slate-700 dark:text-sky-400 dark:hover:bg-slate-800"
                            >
                              {showQrForThis ? 'Hide QR' : 'QR'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Optional Instant UPI Handle QR */}
                    {isUpi && showQrForThis && upiPreviewQrMap[method.id] && (
                      <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-[#070b12]">
                        <img
                          src={upiPreviewQrMap[method.id]}
                          alt={`UPI QR for ${method.upiId}`}
                          className="h-16 w-16 rounded border border-slate-200 bg-white p-1"
                        />
                        <div className="text-xs">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            UPI Handle QR Ready
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {method.upiId}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Card Details & Actions Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <div className="min-w-0">
                        {isCard && (
                          <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                            {method.label}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Added {formatDate(method.createdAt)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!method.isDefault && (
                          <button
                            type="button"
                            onClick={() => handleSetDefault(method.id)}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            Make Default
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditMethod(method)}
                          aria-label={`Edit ${method.label}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMethod(method.id)}
                          aria-label="Delete payment method"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Collapsible Publishing Fee Reference */}
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]">
            <button
              type="button"
              onClick={() => setShowFeeSchedule((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left"
            >
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Publishing &amp; Promotion Fee Schedule
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Transparent rates for Sponsored Ad Campaigns and Featured Community Posts.
                </p>
              </div>
              {showFeeSchedule ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
              )}
            </button>

            {showFeeSchedule && (
              <div className="grid grid-cols-1 gap-6 border-t border-slate-200 p-5 md:grid-cols-2 md:divide-x md:divide-slate-200 dark:border-slate-800 dark:md:divide-slate-800">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Sponsored Ad Campaigns
                    </p>
                    <Link to="/ads" className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400">
                      Launch Ad →
                    </Link>
                  </div>
                  {Object.values(AD_CAMPAIGN_PLANS).map((plan) => (
                    <div key={plan.id} className="flex items-baseline justify-between gap-3 text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {plan.name}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          · {plan.summary}
                        </span>
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatUsdCents(plan.priceCents)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="space-y-2.5 md:pl-6">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Community &amp; Profile Posts
                    </p>
                    <Link to="/submit" className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400">
                      Create Post →
                    </Link>
                  </div>
                  {Object.values(POST_PUBLISH_PLANS).map((plan) => (
                    <div key={plan.id} className="flex items-baseline justify-between gap-3 text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {plan.name}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          · {plan.summary}
                        </span>
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatUsdCents(plan.priceCents)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'ledger' ? (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
          {/* Filter & Search Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Search receipt, description, ref..."
                  className="w-56 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs dark:bg-[#070b12]">
                {(['all', 'paid', 'refunded'] as const).map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setTxFilter(filter)}
                    className={`rounded-md px-2.5 py-1 font-medium capitalize whitespace-nowrap shrink-0 transition-colors ${
                      txFilter === filter
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {filter}
                  </button>
                ))}
              </div>

              <select
                value={txPurposeFilter}
                onChange={(e) => setTxPurposeFilter(e.target.value as 'all' | PaymentTransactionPurpose)}
                aria-label="Filter by transaction category"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-200"
              >
                <option value="all">All Categories</option>
                <option value="sponsored_ad">Sponsored Ads</option>
                <option value="post_publish_fee">Post Fees</option>
                <option value="manga_series_unlock">Manga Unlocks</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredTransactions.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>

          {filteredTransactions.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {transactions.length === 0
                ? 'No payment receipts recorded yet.'
                : 'No receipts match the current filters.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Receipt</th>
                    <th className="py-2.5 pr-3 font-medium">Description</th>
                    <th className="py-2.5 pr-3 font-medium">Method</th>
                    <th className="py-2.5 pr-3 font-medium">Status</th>
                    <th className="py-2.5 pr-3 text-right font-medium">Amount</th>
                    <th className="py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTransactions.map((tx) => (
                    <tr
                      key={tx.id}
                      className="transition-colors hover:bg-slate-50/70 dark:hover:bg-[#070b12]/60"
                    >
                      <td className="py-3 pr-3">
                        <p className="font-mono text-[11px] tabular-nums text-slate-800 dark:text-slate-200">
                          {tx.id}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDate(tx.createdAt)}
                        </p>
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {tx.description}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {purposeLabel(tx.purpose)} · {tx.tier}
                        </p>
                      </td>
                      <td className="py-3 pr-3 text-slate-600 dark:text-slate-300">
                        <span>{tx.brand || tx.paymentType}</span>
                        {tx.last4 ? ` · ${tx.last4}` : ''}
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex items-center gap-1 font-medium capitalize ${
                            tx.status === 'paid'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {tx.status === 'paid' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          {tx.status}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrencyCents(tx.amountCents, tx.currency || 'USD')}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setActiveReceipt(tx)}
                          className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 whitespace-nowrap shrink-0 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          View Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeTab === 'earnings' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Creator Manga Monetization &amp; Unlocks
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Real-time breakdown of paid series unlocks across cards, Google Pay, and UPI.
              </p>
            </div>
            <Link
              to="/manga"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-sky-700 dark:bg-sky-500"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Open Manga Artist Studio
            </Link>
          </div>

          {!earnings || (earnings.seriesBreakdown.length === 0 && earnings.recentUnlocks.length === 0) ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-[#0d1420]">
              <TrendingUp className="mx-auto h-8 w-8 text-sky-600 dark:text-sky-400" />
              <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                No paid manga series revenue yet
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Set any series to Paid in the Aqua Reading &amp; Manga Artist Studio to accept Card or Google Pay UPI unlocks and track earnings here.
              </p>
              <Link
                to="/manga"
                className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700"
              >
                Configure Paid Series
              </Link>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Paid Series Performance ({earnings.seriesBreakdown.length})
                </h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="py-2 pr-3 font-medium">Series</th>
                        <th className="py-2 pr-3 text-right font-medium">Price</th>
                        <th className="py-2 pr-3 text-right font-medium">Unlocks</th>
                        <th className="py-2 text-right font-medium">Gross</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {earnings.seriesBreakdown.map((item) => (
                        <tr key={item.seriesId}>
                          <td className="py-2.5 pr-3">
                            <Link
                              to={`/manga/${item.slug}`}
                              className="font-medium text-slate-900 hover:text-sky-600 dark:text-slate-100 dark:hover:text-sky-400"
                            >
                              {item.title}
                            </Link>
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {item.pricingType === 'paid'
                              ? formatCurrencyCents(item.priceCents, item.currency)
                              : 'Free'}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {item.unlocksCount}
                          </td>
                          <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {formatCurrencyCents(item.grossCents, item.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Recent Reader Unlocks ({earnings.recentUnlocks.length})
                </h3>
                {earnings.recentUnlocks.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                    Your paid series are published—reader unlock receipts will appear here as readers purchase access.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                    {earnings.recentUnlocks.map((u) => (
                      <div key={u.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-xs">
                        <div className="min-w-0">
                          <Link
                            to={`/manga/${u.seriesSlug}`}
                            className="block truncate font-medium text-slate-900 hover:text-sky-600 dark:text-slate-100"
                          >
                            {u.seriesTitle}
                          </Link>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {u.paymentMethod} · {u.paymentReference || 'verified'} · {formatDate(u.createdAt)}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                          +{formatCurrencyCents(u.amountCents, u.currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <form
            onSubmit={handleSaveGateway}
            className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Google Pay &amp; UPI Gateway Configuration
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Configure Google Pay card tokenization and Merchant UPI VPA for instant QR &amp; deep-link checkout.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={gatewayConfig.enabled}
                  onChange={(e) => setGatewayConfig((c) => ({ ...c, enabled: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600"
                />
                Enable Google Pay
              </label>
            </div>

            {/* Quick Presets */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Quick Gateway Presets</p>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'upi_india' as const, label: 'India UPI Direct' },
                  { id: 'razorpay_india' as const, label: 'Razorpay (UPI + Cards)' },
                  { id: 'stripe_global' as const, label: 'Stripe Global' },
                  { id: 'sandbox' as const, label: 'Sandbox Test' },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyGatewayPreset(preset.id)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 hover:border-sky-400 hover:bg-white hover:text-sky-700 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-200 dark:hover:border-sky-500"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Environment
                </label>
                <select
                  value={gatewayConfig.environment}
                  onChange={(e) =>
                    setGatewayConfig((c) => ({ ...c, environment: e.target.value as GooglePayEnvironment }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070b12]"
                >
                  <option value="TEST">TEST (Sandbox / Verification)</option>
                  <option value="PRODUCTION">PRODUCTION (Live Charges)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Payment Gateway Processor
                </label>
                <select
                  value={gatewayConfig.gateway}
                  onChange={(e) =>
                    setGatewayConfig((c) => ({ ...c, gateway: e.target.value as GooglePayGateway }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070b12]"
                >
                  <option value="example">Example Gateway (TEST)</option>
                  <option value="upi_direct">UPI Direct (Merchant VPA / Google Pay India)</option>
                  <option value="razorpay">Razorpay (UPI &amp; Cards)</option>
                  <option value="stripe">Stripe</option>
                  <option value="adyen">Adyen</option>
                  <option value="braintree">Braintree</option>
                  <option value="square">Square</option>
                  <option value="checkoutltd">Checkout.com</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Merchant Name
                </label>
                <input
                  type="text"
                  required
                  value={gatewayConfig.merchantName}
                  onChange={(e) => setGatewayConfig((c) => ({ ...c, merchantName: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070b12]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Google Pay Merchant ID (Production)
                </label>
                <input
                  type="text"
                  value={gatewayConfig.merchantId}
                  onChange={(e) => setGatewayConfig((c) => ({ ...c, merchantId: e.target.value }))}
                  placeholder="BCR2DN4T..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#070b12]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Gateway Merchant ID / Key
                </label>
                <input
                  type="text"
                  value={gatewayConfig.gatewayMerchantId}
                  onChange={(e) => setGatewayConfig((c) => ({ ...c, gatewayMerchantId: e.target.value }))}
                  placeholder="pk_live_... or rzp_live_..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#070b12]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Country Code
                </label>
                <input
                  type="text"
                  maxLength={2}
                  value={gatewayConfig.countryCode}
                  onChange={(e) =>
                    setGatewayConfig((c) => ({ ...c, countryCode: e.target.value.toUpperCase() }))
                  }
                  placeholder="IN or US"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase dark:border-slate-700 dark:bg-[#070b12]"
                />
              </div>
            </div>

            {/* Google Pay UPI Settings */}
            <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <QrCode className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    Google Pay UPI (VPA &amp; QR Intent)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Accept Google Pay, PhonePe, Paytm, and BHIM UPI via scannable QR and <code className="font-mono text-[11px]">upi://pay</code> links.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={Boolean(gatewayConfig.upiEnabled ?? true)}
                    onChange={(e) => setGatewayConfig((c) => ({ ...c, upiEnabled: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  Enable UPI
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Merchant UPI ID (VPA)
                  </label>
                  <input
                    type="text"
                    value={gatewayConfig.upiVpa || ''}
                    onChange={(e) =>
                      setGatewayConfig((c) => ({ ...c, upiVpa: e.target.value.trim().toLowerCase() }))
                    }
                    placeholder="studio@okaxis"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#070b12]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    UPI Payee Display Name
                  </label>
                  <input
                    type="text"
                    value={gatewayConfig.upiMerchantName || ''}
                    onChange={(e) => setGatewayConfig((c) => ({ ...c, upiMerchantName: e.target.value }))}
                    placeholder="Aqua Manga Studio"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070b12]"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
              <button
                type="submit"
                disabled={savingGateway}
                className="min-h-[38px] rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500"
              >
                {savingGateway ? 'Saving...' : 'Save Google Pay & UPI Settings'}
              </button>
            </div>
          </form>

          {/* Live Merchant UPI QR & Readiness Sidebar */}
          <aside className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Live UPI QR Tester
              </h3>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {gatewayConfig.environment}
              </span>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs dark:bg-[#070b12]">
              {[10000, 29900, 49900].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setUpiTestAmountCents(amt)}
                  className={`flex-1 rounded-md py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                    upiTestAmountCents === amt
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {formatCurrencyCents(amt, 'INR')}
                </button>
              ))}
            </div>

            {upiTestQr ? (
              <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-center dark:border-slate-800 dark:bg-[#070b12]">
                <img
                  src={upiTestQr}
                  alt="Merchant UPI QR Preview"
                  className="h-40 w-40 rounded-lg border border-slate-200 bg-white p-1.5"
                />
                <p className="mt-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {gatewayConfig.upiMerchantName || gatewayConfig.merchantName}
                </p>
                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {gatewayConfig.upiVpa}
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy('gw_vpa', gatewayConfig.upiVpa || '')}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200"
                  >
                    {copiedKey === 'gw_vpa' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    {copiedKey === 'gw_vpa' ? 'Copied VPA' : 'Copy VPA'}
                  </button>
                  {upiTestUri && (
                    <button
                      type="button"
                      onClick={() => handleCopy('gw_uri', upiTestUri)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200"
                    >
                      {copiedKey === 'gw_uri' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      {copiedKey === 'gw_uri' ? 'Copied URI' : 'Copy upi://'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Enter a valid Merchant UPI ID (such as <span className="font-mono">studio@okaxis</span>) and enable UPI to preview the scannable QR code.
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Quick Add Payment Method Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#0d1420]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Add Payment Method
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Enter your card number (or just the last 4 digits), expiry, or Google Pay UPI ID.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <QuickAddPaymentMethod
              onCancel={() => setShowAddModal(false)}
              onSaved={async (saved) => {
                await loadAll();
                setShowAddModal(false);
                setErrorMessage('');
                setStatusMessage(`Saved ${saved.label} as a billing method.`);
              }}
            />
          </div>
        </div>
      )}

      {/* Edit Payment Method Modal */}
      {editingMethod && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setEditingMethod(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-[#0d1420]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Edit Payment Method
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Update nickname, holder name, or expiration details for {editingMethod.brand}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMethod(null)}
                aria-label="Close edit modal"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEditMethod} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Label / Nickname
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Billing / Holder Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={editBillingName}
                  onChange={(e) => setEditBillingName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>

              {editingMethod.type === 'upi' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    UPI ID (VPA)
                  </label>
                  <input
                    type="text"
                    required
                    value={editUpiId}
                    onChange={(e) => setEditUpiId(e.target.value.trim())}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                </div>
              )}

              {editingMethod.type === 'card' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Expiry Date (MM/YY)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    value={editExpiry}
                    onChange={(e) => setEditExpiry((prev) => formatExpiryInput(e.target.value, prev))}
                    placeholder="12/28"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMethod(null)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transaction Receipt Detail Modal */}
      {activeReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setActiveReceipt(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0d1420]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                  Aqua Billing Receipt
                </p>
                <h2 className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100">
                  {activeReceipt.description}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveReceipt(null)}
                aria-label="Close receipt modal"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Amount</dt>
                <dd className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrencyCents(activeReceipt.amountCents, activeReceipt.currency || 'USD')}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Status</dt>
                <dd
                  className={`inline-flex items-center gap-1 font-semibold capitalize ${
                    activeReceipt.status === 'paid'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {activeReceipt.status === 'paid' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5" />
                  )}
                  {activeReceipt.status}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Receipt ID</dt>
                <dd className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {activeReceipt.id}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Payment Ref</dt>
                <dd className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {activeReceipt.paymentReference || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Category &amp; Tier</dt>
                <dd className="text-slate-800 dark:text-slate-200">
                  {purposeLabel(activeReceipt.purpose)} · {activeReceipt.tier}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Payment Method</dt>
                <dd className="text-slate-800 dark:text-slate-200">
                  {activeReceipt.brand || activeReceipt.paymentType}
                  {activeReceipt.last4 ? ` · ${activeReceipt.last4}` : ''}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Timestamp</dt>
                <dd className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {new Date(activeReceipt.createdAt).toLocaleString()}
                </dd>
              </div>
            </dl>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      `receipt_${activeReceipt.id}`,
                      `Receipt ${activeReceipt.id} | ${activeReceipt.description} | ${formatCurrencyCents(activeReceipt.amountCents, activeReceipt.currency || 'USD')} | Ref: ${activeReceipt.paymentReference}`,
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copiedKey === `receipt_${activeReceipt.id}` ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print
                </button>
              </div>

              {activeReceipt.status === 'paid' && (
                <button
                  type="button"
                  disabled={refundingId === activeReceipt.id}
                  onClick={() => handleRefundTransaction(activeReceipt)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {refundingId === activeReceipt.id ? 'Refunding...' : 'Mark Refunded'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
