import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import type { UserProfile } from '../../shared/types';
import { Modal } from './Modal';
import { Select } from './AnimatedSelect';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function canViewMatureContent(profile?: UserProfile | null): boolean {
  const age = profile?.privacy?.ageVerification;
  return Boolean(age?.isAdultVerified && age?.allowMatureContent);
}

interface AgeVerificationModalProps {
  open: boolean;
  onClose: () => void;
  defaultEnableMature?: boolean;
  onVerified?: (user: UserProfile) => void;
  contextTitle?: string;
}

export function AgeVerificationModal({
  open,
  onClose,
  defaultEnableMature = true,
  onVerified,
  contextTitle,
}: AgeVerificationModalProps) {
  const { profile, setProfile, loginWithGoogle } = useAuth();
  const currentYear = new Date().getFullYear();

  const [birthMonth, setBirthMonth] = useState<number>(1);
  const [birthYear, setBirthYear] = useState<number>(currentYear - 20);
  const [enableMature, setEnableMature] = useState<boolean>(defaultEnableMature);
  const [confirmedAccurate, setConfirmedAccurate] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const years = Array.from({ length: 100 }, (_, i) => currentYear - i);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!confirmedAccurate) {
      setError('Please confirm that the birth month and year provided are accurate.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const res = await apiFetch<{ user: UserProfile; age: number }>(
        '/api/settings/age-verification',
        {
          method: 'POST',
          body: JSON.stringify({
            birthYear,
            birthMonth,
            allowMatureContent: enableMature,
          }),
        },
      );
      setProfile(res.user);
      onVerified?.(res.user);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Unable to verify age.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Age Verification & Eligibility">
      {!profile ? (
        <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
          <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/35 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Sign in with your account to verify your age and manage 18+ Mature content preferences across Aqua Community.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                void loginWithGoogle();
              }}
              className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
            >
              Sign In to Verify
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs text-slate-700 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-slate-300">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <p>
              {contextTitle
                ? `"${contextTitle}" is rated Mature (18+). `
                : ''}
              Aqua Community requires members to be at least 13 years old, and 18+ to unlock Mature Manga and Series. Your birth date is used only to calculate eligibility and is never displayed publicly.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Birth Month
              </label>
              <Select
                value={String(birthMonth)}
                onChange={(e) => setBirthMonth(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              >
                {MONTHS.map((m, idx) => (
                  <option key={m} value={String(idx + 1)}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Birth Year
              </label>
              <Select
                value={String(birthYear)}
                onChange={(e) => setBirthYear(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              >
                {years.map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-[#f6f8fb] p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#070b12] dark:text-slate-300">
            <input
              type="checkbox"
              checked={enableMature}
              onChange={(e) => setEnableMature(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Enable viewing Mature (18+) Manga &amp; Series if I am 18 or older (you can toggle this anytime in Settings).
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
            <input
              type="checkbox"
              checked={confirmedAccurate}
              onChange={(e) => setConfirmedAccurate(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              I confirm my birth month and year are accurate and agree to the{' '}
              <Link to="/terms" onClick={onClose} className="font-medium text-sky-600 hover:underline dark:text-sky-400">
                Terms &amp; Conditions
              </Link>{' '}
              and{' '}
              <Link to="/privacy" onClick={onClose} className="font-medium text-sky-600 hover:underline dark:text-sky-400">
                Privacy Policy
              </Link>
              .
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500"
            >
              {saving ? 'Verifying...' : 'Confirm Age'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
