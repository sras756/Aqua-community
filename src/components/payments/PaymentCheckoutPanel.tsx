import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Plus,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { QuickAddPaymentMethod } from './QuickAddPaymentMethod';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import {
  buildUpiPaymentUri,
  isGooglePayReady,
  requestGooglePayPayment,
  type GooglePayCheckoutReceipt,
} from '../../lib/googlePay';
import { formatCurrencyCents } from '../../shared/pricing';
import { UPI_VPA_REGEX } from '../../shared/validators';
import type {
  GooglePayMerchantConfig,
  MangaCurrency,
  PaymentMethodRecord,
} from '../../shared/types';

export interface CheckoutSelectionState {
  paymentMethodId?: string;
  googlePayReceipt?: {
    paymentNetwork: string;
    paymentLast4: string;
    paymentReference: string;
  };
  readyToPay: boolean;
  label: string;
}

interface PaymentCheckoutPanelProps {
  amountCents: number;
  currency?: MangaCurrency;
  purposeLabel: string;
  onChange: (selection: CheckoutSelectionState) => void;
}

export function PaymentCheckoutPanel({
  amountCents,
  currency = 'USD',
  purposeLabel,
  onChange,
}: PaymentCheckoutPanelProps) {
  const { firebaseUser } = useAuth();
  const [methods, setMethods] = useState<PaymentMethodRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [gatewayConfig, setGatewayConfig] = useState<GooglePayMerchantConfig | null>(null);
  const [gpaySdkReady, setGpaySdkReady] = useState(false);
  const [gpayReceipt, setGpayReceipt] = useState<GooglePayCheckoutReceipt | null>(null);
  const [gpayLoading, setGpayLoading] = useState(false);

  // Google Pay UPI QR / Deep Link state
  const [showUpiQrPanel, setShowUpiQrPanel] = useState(false);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('');
  const [upiUri, setUpiUri] = useState('');
  const [upiRefInput, setUpiRefInput] = useState('');
  const [copiedVpa, setCopiedVpa] = useState(false);

  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!firebaseUser) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      apiFetch<{ methods: PaymentMethodRecord[] }>('/api/payments/methods'),
      apiFetch<{ config: GooglePayMerchantConfig }>('/api/payments/gateway-config').catch(() => ({
        config: null,
      })),
    ])
      .then(([mRes, gRes]) => {
        if (cancelled) return;
        const list = mRes.methods || [];
        setMethods(list);
        const def = list.find((m) => m.isDefault) || list[0];
        if (def) setSelectedId(def.id);
        if (gRes.config) {
          setGatewayConfig(gRes.config);
          isGooglePayReady(gRes.config).then((ready) => {
            if (!cancelled) setGpaySdkReady(ready);
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  useEffect(() => {
    if (!showUpiQrPanel || !gatewayConfig?.upiVpa || !UPI_VPA_REGEX.test(gatewayConfig.upiVpa)) {
      setUpiQrDataUrl('');
      setUpiUri('');
      return;
    }
    let cancelled = false;
    const uri = buildUpiPaymentUri({
      vpa: gatewayConfig.upiVpa,
      merchantName: gatewayConfig.upiMerchantName || gatewayConfig.merchantName || 'Aqua Studio',
      amountCents,
      currency,
      transactionNote: purposeLabel,
    });
    setUpiUri(uri);
    QRCode.toDataURL(uri, { width: 160, margin: 1 })
      .then((url) => {
        if (!cancelled) setUpiQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setUpiQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [showUpiQrPanel, gatewayConfig, amountCents, currency, purposeLabel]);

  useEffect(() => {
    if (gpayReceipt && !gpayReceipt.canceled && gpayReceipt.paymentReference) {
      onChange({
        googlePayReceipt: {
          paymentNetwork: gpayReceipt.paymentNetwork,
          paymentLast4: gpayReceipt.paymentLast4,
          paymentReference: gpayReceipt.paymentReference,
        },
        readyToPay: true,
        label:
          gpayReceipt.paymentMethod === 'upi'
            ? `Google Pay UPI (${gpayReceipt.paymentLast4 || 'Verified'})`
            : `Google Pay${gpayReceipt.paymentLast4 ? ` ···· ${gpayReceipt.paymentLast4}` : ''}`,
      });
      return;
    }

    const active = methods.find((m) => m.id === selectedId);
    if (active) {
      const displaySuffix = active.upiId || active.last4;
      onChange({
        paymentMethodId: active.id,
        readyToPay: true,
        label: displaySuffix ? `${active.brand || active.label} · ${displaySuffix}` : active.label,
      });
    } else {
      onChange({
        readyToPay: false,
        label: 'No payment method selected',
      });
    }
  }, [methods, selectedId, gpayReceipt, onChange]);

  const handleGooglePayCheckout = async () => {
    if (!gatewayConfig) return;
    setError('');
    setGpayLoading(true);
    try {
      const receipt = await requestGooglePayPayment(gatewayConfig, {
        totalCents: amountCents,
        currency,
        label: purposeLabel,
      });
      if (!receipt.canceled && receipt.paymentReference) {
        setGpayReceipt(receipt);
      }
    } catch (err: any) {
      setError(err?.message || 'Google Pay checkout failed.');
    } finally {
      setGpayLoading(false);
    }
  };

  const handleConfirmUpiQr = () => {
    setError('');
    const ref = upiRefInput.trim();
    if (ref.length < 6) {
      setError('Enter your 6+ character UPI Reference / UTR ID after completing Google Pay UPI payment.');
      return;
    }
    setGpayReceipt({
      paymentMethod: 'upi',
      paymentNetwork: 'Google Pay UPI',
      paymentLast4: gatewayConfig?.upiVpa || 'UPI',
      paymentEnvironment: gatewayConfig?.environment || 'TEST',
      paymentReference: `upi_${ref}`,
    });
    setShowUpiQrPanel(false);
    setUpiRefInput('');
  };

  const canUseUpiQr = Boolean(gatewayConfig?.upiEnabled && gatewayConfig?.upiVpa && UPI_VPA_REGEX.test(gatewayConfig.upiVpa));

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-[#070b12]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Payment Method &amp; Checkout
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {purposeLabel} · Cards, Google Pay UPI &amp; Bank Accounts
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Due
          </p>
          <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatCurrencyCents(amountCents, currency)}
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {gpayReceipt && !gpayReceipt.canceled && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <span className="flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {gpayReceipt.paymentMethod === 'upi'
              ? `Google Pay UPI verified (${gpayReceipt.paymentReference})`
              : `Google Pay authorized (${gpayReceipt.paymentNetwork || 'CARD'}${gpayReceipt.paymentLast4 ? ` ···· ${gpayReceipt.paymentLast4}` : ''})`}
          </span>
          <button
            type="button"
            onClick={() => setGpayReceipt(null)}
            className="underline hover:no-underline"
          >
            Switch method
          </button>
        </div>
      )}

      {loading ? (
        <div className="mt-3 h-14 animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-800" />
      ) : (
        <div className="mt-3 space-y-2">
          {methods.length > 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {methods.map((method) => {
                const isSelected = !gpayReceipt && selectedId === method.id;
                const Icon =
                  method.type === 'upi'
                    ? QrCode
                    : method.type === 'google_pay'
                      ? Smartphone
                      : method.type === 'bank_account'
                        ? Building2
                        : CreditCard;
                return (
                  <button
                    key={method.id}
                    type="button"
                    onClick={() => {
                      setGpayReceipt(null);
                      setSelectedId(method.id);
                    }}
                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-sky-600 bg-sky-50/80 dark:border-sky-500 dark:bg-sky-950/30'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0d1420] dark:hover:border-slate-700'
                    }`}
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-600 dark:text-slate-300" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {method.label}
                        </span>
                        {method.isDefault && (
                          <span className="text-[11px] font-medium text-sky-600 dark:text-sky-400">
                            Default
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {method.brand}
                        {method.type === 'upi' && method.upiId
                          ? ` · ${method.upiId}`
                          : method.last4
                            ? ` ···· ${method.last4}`
                            : ''}
                        {method.expMonth && method.expYear
                          ? ` · Exp ${String(method.expMonth).padStart(2, '0')}/${String(method.expYear).slice(-2)}`
                          : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              No payment method saved yet. Add a card, Google Pay UPI ID, or bank account below.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                {showAddForm ? 'Cancel' : 'Add Card / UPI'}
              </button>

              {canUseUpiQr && (
                <button
                  type="button"
                  onClick={() => setShowUpiQrPanel((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {showUpiQrPanel ? 'Hide UPI QR' : 'Google Pay UPI QR'}
                </button>
              )}

              {gpaySdkReady && gatewayConfig?.enabled && (
                <button
                  type="button"
                  disabled={gpayLoading}
                  onClick={handleGooglePayCheckout}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  {gpayLoading ? 'Opening Google Pay...' : `Pay ${formatCurrencyCents(amountCents, currency)} with Google Pay`}
                </button>
              )}
            </div>

            <Link
              to="/payments"
              className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              Payments &amp; Wallet Hub
            </Link>
          </div>
        </div>
      )}

      {/* Google Pay UPI QR & Intent Panel */}
      {showUpiQrPanel && canUseUpiQr && gatewayConfig && (
        <div className="mt-3 space-y-3 rounded-lg border border-emerald-200 bg-white p-3.5 dark:border-emerald-900/50 dark:bg-[#0d1420]">
          <div className="flex flex-wrap items-center gap-4">
            {upiQrDataUrl && (
              <img
                src={upiQrDataUrl}
                alt="Scan with Google Pay UPI"
                className="h-28 w-28 shrink-0 rounded-lg border border-slate-200 bg-white p-1"
              />
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Scan with Google Pay, PhonePe, or Paytm UPI
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  Payee VPA: {gatewayConfig.upiVpa} · {gatewayConfig.upiMerchantName || gatewayConfig.merchantName}
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard && gatewayConfig.upiVpa) {
                      await navigator.clipboard.writeText(gatewayConfig.upiVpa).catch(() => {});
                      setCopiedVpa(true);
                      window.setTimeout(() => setCopiedVpa(false), 1800);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {copiedVpa ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  {copiedVpa ? 'Copied' : 'Copy VPA'}
                </button>
              </div>
              {upiUri && (
                <a
                  href={upiUri}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  Open in UPI App <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={upiRefInput}
                  onChange={(e) => setUpiRefInput(e.target.value)}
                  placeholder="Enter 12-digit UPI / UTR Ref"
                  className="min-w-44 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-[#070b12]"
                />
                <button
                  type="button"
                  onClick={handleConfirmUpiQr}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  Confirm UPI Ref
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showAddForm && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0d1420]">
          <QuickAddPaymentMethod
            compact
            showDefaultToggle={false}
            submitLabel="Save & Use Method"
            onCancel={() => setShowAddForm(false)}
            onSaved={(saved) => {
              setMethods((prev) => [
                saved,
                ...prev.map((m) => ({ ...m, isDefault: false })),
              ]);
              setSelectedId(saved.id);
              setGpayReceipt(null);
              setShowAddForm(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
