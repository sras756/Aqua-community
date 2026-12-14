import React, { useEffect, useMemo, useState } from 'react';
import { Building2, CheckCircle2, CreditCard, Lock, QrCode, Smartphone } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import {
  QUICK_CARD_BRANDS,
  detectCardBrand,
  formatCardDigitsDisplay,
  formatExpiryInput,
  isValidLuhn,
  parseExpiryInput,
} from '../../lib/cardUtils';
import { UPI_VPA_REGEX } from '../../shared/validators';
import type { PaymentMethodRecord, PaymentMethodType } from '../../shared/types';

const UPI_HANDLES = ['@okaxis', '@okicici', '@oksbi', '@okhdfcbank', '@ybl', '@paytm'] as const;

interface QuickAddPaymentMethodProps {
  onSaved: (method: PaymentMethodRecord) => void | Promise<void>;
  onCancel?: () => void;
  initialType?: PaymentMethodType;
  showDefaultToggle?: boolean;
  compact?: boolean;
  submitLabel?: string;
}

export function QuickAddPaymentMethod({
  onSaved,
  onCancel,
  initialType = 'card',
  showDefaultToggle = true,
  compact = false,
  submitLabel,
}: QuickAddPaymentMethodProps) {
  const { profile, firebaseUser } = useAuth();
  const defaultAccountName = useMemo(
    () => (profile?.displayName || firebaseUser?.displayName || '').trim(),
    [profile?.displayName, firebaseUser?.displayName],
  );

  const [methodType, setMethodType] = useState<PaymentMethodType>(initialType);
  const [cardInput, setCardInput] = useState('');
  const [brand, setBrand] = useState('Visa');
  const [brandLockedByUser, setBrandLockedByUser] = useState(false);
  const [expiryInput, setExpiryInput] = useState('');
  const [billingName, setBillingName] = useState(defaultAccountName);
  const [showNickname, setShowNickname] = useState(false);
  const [nickname, setNickname] = useState('');
  const [upiId, setUpiId] = useState('');
  const [bankLast4, setBankLast4] = useState('');
  const [setAsDefault, setSetAsDefault] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!billingName && defaultAccountName) {
      setBillingName(defaultAccountName);
    }
  }, [defaultAccountName, billingName]);

  const cardDigits = useMemo(() => cardInput.replace(/\D/g, ''), [cardInput]);
  const derivedLast4 = cardDigits.length >= 4 ? cardDigits.slice(-4) : '';
  const detectedBrand = useMemo(
    () => (cardDigits.length > 4 ? detectCardBrand(cardDigits) : null),
    [cardDigits],
  );
  const effectiveBrand =
    methodType === 'card'
      ? !brandLockedByUser && detectedBrand
        ? detectedBrand
        : brand
      : brand;

  const isFullCardEntry = cardDigits.length >= 12;
  const luhnOk = !isFullCardEntry || isValidLuhn(cardDigits);
  const expiryParsed = useMemo(() => parseExpiryInput(expiryInput), [expiryInput]);

  const handleCardInputChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 19);
    setCardInput(formatCardDigitsDisplay(digits));
    if (digits.length <= 4) {
      setBrandLockedByUser(false);
    } else {
      const detected = detectCardBrand(digits);
      if (detected && !brandLockedByUser) {
        setBrand(detected);
      }
    }
  };

  const handleExpiryChange = (raw: string) => {
    setExpiryInput((prev) => formatExpiryInput(raw, prev));
  };

  const switchType = (next: PaymentMethodType) => {
    setMethodType(next);
    setError('');
    if (next === 'card') {
      setBrand('Visa');
      setBrandLockedByUser(false);
    } else if (next === 'upi') {
      setBrand('Google Pay UPI');
    } else if (next === 'bank_account') {
      setBrand('');
    } else {
      setBrand('Google Pay');
    }
  };

  const autoPreviewLabel = useMemo(() => {
    if (nickname.trim()) return nickname.trim();
    if (methodType === 'upi') return upiId.trim() ? `UPI · ${upiId.trim().toLowerCase()}` : 'Google Pay UPI';
    if (methodType === 'google_pay') return 'Google Pay Wallet';
    if (methodType === 'bank_account') {
      return `${brand.trim() || 'Bank'}${bankLast4 ? ` ••${bankLast4}` : ''}`;
    }
    return `${effectiveBrand || 'Card'}${derivedLast4 ? ` ••${derivedLast4}` : ''}`;
  }, [nickname, methodType, upiId, brand, bankLast4, effectiveBrand, derivedLast4]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (methodType === 'card') {
      if (cardDigits.length < 4) {
        setError('Enter your card number or at least the last 4 digits.');
        return;
      }
      if (cardDigits.length > 4 && cardDigits.length < 12) {
        setError('Enter either just the last 4 digits or a complete card number (12–19 digits).');
        return;
      }
      if (isFullCardEntry && !luhnOk) {
        setError('Card number appears invalid. Check the digits or enter just the last 4 digits.');
        return;
      }
      if (!expiryParsed.expMonth || !expiryParsed.expYear || expiryParsed.error) {
        setError(expiryParsed.error || 'Enter card expiration as MM/YY.');
        return;
      }
    } else if (methodType === 'upi') {
      if (!UPI_VPA_REGEX.test(upiId.trim().toLowerCase())) {
        setError('Enter a valid UPI ID (e.g. yourname@okaxis).');
        return;
      }
    } else if (methodType === 'bank_account') {
      if (!brand.trim()) {
        setError('Enter your bank name.');
        return;
      }
      if (!/^[0-9]{4}$/.test(bankLast4)) {
        setError('Enter the last 4 digits of your bank account.');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        type: methodType,
        label: nickname.trim(),
        brand:
          methodType === 'upi'
            ? 'Google Pay UPI'
            : methodType === 'google_pay'
              ? 'Google Pay'
              : (effectiveBrand || 'Card').trim(),
        last4:
          methodType === 'card'
            ? derivedLast4
            : methodType === 'bank_account'
              ? bankLast4
              : '',
        upiId: methodType === 'upi' ? upiId.trim().toLowerCase() : '',
        expMonth: methodType === 'card' ? expiryParsed.expMonth : null,
        expYear: methodType === 'card' ? expiryParsed.expYear : null,
        billingName: billingName.trim(),
        setAsDefault: showDefaultToggle ? setAsDefault : true,
      };

      const res = await apiFetch<{ method: PaymentMethodRecord }>('/api/payments/methods', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      // Immediately clear sensitive card input from browser memory
      setCardInput('');
      setExpiryInput('');
      setNickname('');
      setUpiId('');
      setBankLast4('');
      await onSaved(res.method);
    } catch (err: any) {
      setError(err?.message || 'Unable to save payment method.');
    } finally {
      setSaving(false);
    }
  };

  const methodTabs: Array<{ id: PaymentMethodType; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'card', label: 'Card', icon: CreditCard },
    { id: 'upi', label: 'Google Pay UPI', icon: QrCode },
    { id: 'bank_account', label: 'Bank', icon: Building2 },
    { id: 'google_pay', label: 'Google Pay', icon: Smartphone },
  ];

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      {/* Segmented Method Switcher */}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:grid-cols-4 dark:bg-[#070b12]">
        {methodTabs.map((tab) => {
          const Icon = tab.icon;
          const active = methodType === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => switchType(tab.id)}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {methodType === 'card' && (
        <>
          {/* Live Masked Card Preview */}
          {!compact && (
            <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 p-4 text-slate-100 dark:border-slate-700">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="inline-block h-5 w-7 rounded-[4px] border border-amber-300/40 bg-amber-400/20" aria-hidden="true" />
                  <span className="font-semibold tracking-wide text-slate-100">{effectiveBrand}</span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                  <Lock className="h-3 w-3" />
                  Masked Storage
                </span>
              </div>
              <p className="mt-5 font-mono text-base tracking-[0.2em] tabular-nums text-white">
                •••• •••• •••• {derivedLast4 || '••••'}
              </p>
              <div className="mt-4 flex items-end justify-between text-xs">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium tracking-wider text-slate-400">Cardholder</p>
                  <p className="truncate font-medium text-slate-100">
                    {billingName.trim() || defaultAccountName || 'Your Name'}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[10px] font-medium tracking-wider text-slate-400">Expires</p>
                  <p className="font-mono font-medium tabular-nums text-slate-100">
                    {expiryInput || 'MM/YY'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Smart Card Number / Last 4 Input */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Card Number or Last 4 Digits
              </label>
              {cardDigits.length >= 4 && (
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    isFullCardEntry && !luhnOk
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {effectiveBrand} · Saving ••{derivedLast4}
                </span>
              )}
            </div>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="cc-number"
              required
              value={cardInput}
              onChange={(e) => handleCardInputChange(e.target.value)}
              placeholder="4242 4242 4242 4242 or just 4242"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
            <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
              <Lock className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
              Full number stays in your browser — only brand and last 4 digits are saved. No CVV needed.
            </p>
          </div>

          {/* One-Tap Brand Selector (useful when entering only last 4 digits) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Network:
            </span>
            {QUICK_CARD_BRANDS.map((network) => {
              const selected = effectiveBrand === network;
              return (
                <button
                  key={network}
                  type="button"
                  onClick={() => {
                    setBrand(network);
                    setBrandLockedByUser(true);
                  }}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    selected
                      ? 'border-sky-600 bg-sky-50 text-sky-700 dark:border-sky-500 dark:bg-sky-950/50 dark:text-sky-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {network}
                </button>
              );
            })}
          </div>

          {/* Expiry (MM/YY) + Pre-filled Cardholder Name */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Expiry Date (MM/YY)
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="cc-exp"
                required
                maxLength={5}
                value={expiryInput}
                onChange={(e) => handleExpiryChange(e.target.value)}
                placeholder="12/28"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
              {expiryParsed.error && expiryInput.length >= 4 && (
                <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">{expiryParsed.error}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Name on Card
              </label>
              <input
                type="text"
                autoComplete="cc-name"
                value={billingName}
                onChange={(e) => setBillingName(e.target.value)}
                placeholder={defaultAccountName || 'Account holder name'}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>
          </div>
        </>
      )}

      {methodType === 'upi' && (
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Google Pay / UPI ID (VPA)
            </label>
            <input
              type="text"
              required
              value={upiId}
              onChange={(e) => setUpiId(e.target.value.trim())}
              placeholder="yourname@okaxis"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {UPI_HANDLES.map((suffix) => (
                <button
                  key={suffix}
                  type="button"
                  onClick={() => {
                    const base = upiId.split('@')[0] || 'creator';
                    setUpiId(`${base}${suffix}`);
                  }}
                  className="rounded-md border border-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-600 hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:text-slate-300"
                >
                  {suffix}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Account Holder Name
            </label>
            <input
              type="text"
              value={billingName}
              onChange={(e) => setBillingName(e.target.value)}
              placeholder={defaultAccountName || 'Account holder name'}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
          </div>
        </div>
      )}

      {methodType === 'bank_account' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Bank Name
            </label>
            <input
              type="text"
              required
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Chase / HDFC / SBI"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Last 4 Digits
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              maxLength={4}
              pattern="[0-9]{4}"
              value={bankLast4}
              onChange={(e) => setBankLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="8899"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
          </div>
        </div>
      )}

      {methodType === 'google_pay' && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#070b12] dark:text-slate-300">
          <p className="font-medium text-slate-900 dark:text-slate-100">
            Save a quick Google Pay billing profile
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Creates a Google Pay profile under your account name so one-tap checkout is ready anywhere in Aqua.
          </p>
          <input
            type="text"
            value={billingName}
            onChange={(e) => setBillingName(e.target.value)}
            placeholder={defaultAccountName || 'Google Pay profile name'}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
          />
        </div>
      )}

      {/* Optional Nickname + Default Option */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
        {!showNickname ? (
          <button
            type="button"
            onClick={() => setShowNickname(true)}
            className="text-[11px] font-medium text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400"
          >
            + Add custom nickname (saves as &ldquo;{autoPreviewLabel}&rdquo;)
          </button>
        ) : (
          <div className="w-full">
            <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Custom Nickname (optional)
            </label>
            <input
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder={autoPreviewLabel}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
          </div>
        )}

        {showDefaultToggle && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={setAsDefault}
              onChange={(e) => setSetAsDefault(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-sky-600"
            />
            Set as default
          </label>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[38px] rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="min-h-[38px] rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {saving
            ? 'Saving...'
            : submitLabel ||
              (methodType === 'card'
                ? 'Save Card'
                : methodType === 'upi'
                  ? 'Save UPI ID'
                  : methodType === 'bank_account'
                    ? 'Save Bank Account'
                    : 'Save Google Pay')}
        </button>
      </div>
    </form>
  );
}
