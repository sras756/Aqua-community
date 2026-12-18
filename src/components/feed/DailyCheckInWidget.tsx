import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Flame, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import type { DailyCheckInSummary } from '../../shared/types';
import { VerifiedCreatorBadge } from '../ui/CreatorBadge';

export function DailyCheckInWidget() {
  const { profile, loginWithGoogle, refreshProfile } = useAuth();
  const [summary, setSummary] = useState<DailyCheckInSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [claimedNotice, setClaimedNotice] = useState<string>('');
  const [error, setError] = useState('');

  const loadCheckIn = useCallback(async () => {
    if (!profile) {
      setSummary(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ checkIn: DailyCheckInSummary }>('/api/check-in');
      setSummary(res.checkIn);
    } catch {
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [profile?.uid]);

  useEffect(() => {
    void loadCheckIn();
  }, [loadCheckIn]);

  const handleClaim = async () => {
    if (!profile || claiming || summary?.checkedInToday) return;
    setClaiming(true);
    setError('');
    setClaimedNotice('');
    try {
      const res = await apiFetch<{
        checkIn: DailyCheckInSummary;
        earnedRep: number;
        newReputation: number;
      }>('/api/check-in', {
        method: 'POST',
      });
      setSummary(res.checkIn);
      setClaimedNotice(`+${res.earnedRep} reputation added`);
      await refreshProfile();
    } catch (err: any) {
      setError(err?.message || 'Unable to claim daily check-in right now.');
      void loadCheckIn();
    } finally {
      setClaiming(false);
    }
  };

  if (!profile) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-amber-500 dark:text-amber-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Daily Check-In Streak
          </h3>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Sign in to build a daily streak, unlock milestone badges, and earn +5 to +20 reputation every day.
        </p>
        <button
          type="button"
          onClick={loginWithGoogle}
          className="mt-3 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          Sign in to Check In
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Flame
              className={`h-4 w-4 shrink-0 ${
                summary && summary.currentStreak > 0
                  ? 'text-amber-500 dark:text-amber-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Daily Check-In
            </h3>
          </div>
          {summary && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                {summary.currentStreak}d
              </span>{' '}
              streak
              <span aria-hidden="true"> · </span>
              Best{' '}
              <span className="font-mono font-medium tabular-nums text-slate-700 dark:text-slate-300">
                {summary.longestStreak}d
              </span>
            </p>
          )}
        </div>

        <Link
          to="/leaderboard?tab=ranks"
          className="text-xs font-medium text-sky-600 hover:underline whitespace-nowrap shrink-0 dark:text-sky-400"
        >
          Ranks
        </Link>
      </div>

      {loading ? (
        <div className="mt-3 space-y-2.5">
          <div className="grid grid-cols-7 gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <div
                key={n}
                className="h-11 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70"
              />
            ))}
          </div>
          <div className="h-9 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70" />
        </div>
      ) : summary ? (
        <>
          <div className="mt-3 grid grid-cols-7 gap-1.5" aria-label="7-day UTC check-in tracker">
            {summary.weekDays.map((day) => (
              <div
                key={day.date}
                title={`${day.date} UTC${day.completed ? ' · Checked in' : ''}`}
                className={`flex flex-col items-center justify-center rounded-lg border py-1.5 transition-colors ${
                  day.completed
                    ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800/80 dark:bg-sky-950/50 dark:text-sky-300'
                    : day.isToday
                      ? 'border-amber-300 bg-amber-50/50 text-slate-700 dark:border-amber-700/70 dark:bg-amber-950/25 dark:text-slate-200'
                      : 'border-slate-200 bg-[#f6f8fb] text-slate-400 dark:border-slate-800 dark:bg-[#070b12] dark:text-slate-500'
                }`}
              >
                <span className="text-[10px] font-medium uppercase tracking-wide">{day.label}</span>
                <span className="mt-0.5 flex h-4 w-4 items-center justify-center">
                  {day.completed ? (
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  ) : day.isToday ? (
                    <Sparkles className="h-3 w-3 text-amber-500 dark:text-amber-400" />
                  ) : (
                    <span className="h-1 w-1 rounded-full bg-current opacity-50" />
                  )}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                Base{' '}
                <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                  +{summary.baseRewardRep}
                </span>
              </span>
              {summary.streakBonusRep > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 dark:text-amber-400">
                    Streak{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      +{summary.streakBonusRep}
                    </span>
                  </span>
                </>
              )}
              {summary.creatorBonusRep > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-300">
                    {profile.isVerifiedCreator && <VerifiedCreatorBadge verified size="sm" />}
                    <span className="font-mono font-semibold tabular-nums">
                      +{summary.creatorBonusRep}
                    </span>{' '}
                    Creator
                  </span>
                </>
              )}
            </div>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {summary.totalCheckIns} total
            </span>
          </div>

          {error && (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>
          )}
          {claimedNotice && (
            <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {claimedNotice}
            </p>
          )}

          <div className="mt-3">
            {summary.checkedInToday ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  Checked in today
                </span>
                <span className="font-mono tabular-nums">
                  {summary.totalBonusRep} rep earned
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleClaim}
                disabled={claiming}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                <Flame className="h-3.5 w-3.5" />
                {claiming
                  ? 'Claiming reward...'
                  : `Check In (+${summary.nextRewardRep} rep)`}
              </button>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
