import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { Modal } from './Modal';
import type { UserProfile } from '../../shared/types';

export function OnboardingModal() {
  const { profile, setProfile } = useAuth();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const needsOnboarding = Boolean(profile && !profile.isAnonymous && !profile.username);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setError('');
    setSubmitting(true);
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/auth/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim(),
          displayName: (displayName || profile.displayName).trim(),
        }),
      });
      setProfile(data.user);
    } catch (err: any) {
      setError(err?.message || 'Unable to reserve username');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={needsOnboarding}
      onClose={() => {}}
      title="Choose your Aqua Community handle"
      maxWidth="max-w-md"
    >
      {profile && (
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Pick a unique handle before posting, joining communities, or messaging members.
        </p>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Username
          </label>
          <div className="flex items-center rounded-lg border border-slate-200 bg-white px-3 dark:border-slate-700 dark:bg-slate-800">
            <span className="text-sm text-slate-400">@</span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={24}
              pattern="^[a-zA-Z0-9_]+$"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="aqua_creator"
              className="w-full bg-transparent py-2 pl-1.5 text-sm text-slate-900 focus:outline-none dark:text-slate-100"
            />
          </div>
          <p className="mt-1 text-xs text-slate-500">3–24 characters: letters, numbers, underscores.</p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            Display Name
          </label>
          <input
            type="text"
            required
            maxLength={60}
            value={displayName || profile.displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
        >
          {submitting ? 'Reserving handle...' : 'Complete Setup'}
        </button>
      </form>
      )}
    </Modal>
  );
}
