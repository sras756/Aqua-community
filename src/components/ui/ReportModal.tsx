import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Flag, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  REPORT_PRIORITIES,
  REPORT_REASONS,
  type ReportPriority,
  type ReportTargetType,
} from '../../shared/taxonomy';
import { Modal } from './Modal';
import { Select } from './AnimatedSelect';

export interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  targetType: ReportTargetType;
  targetId: string;
  communityId?: string | null;
  targetLabel?: string;
  targetPreview?: string;
  onSubmitted?: () => void;
}

const PRIORITY_TEXT_CLASS: Record<ReportPriority, string> = {
  critical: 'text-red-600 dark:text-red-400',
  high: 'text-amber-600 dark:text-amber-400',
  medium: 'text-sky-600 dark:text-sky-400',
  low: 'text-slate-500 dark:text-slate-400',
};

const TARGET_TITLES: Record<ReportTargetType, string> = {
  post: 'Report Post',
  comment: 'Report Comment',
  user: 'Report Member Profile',
  community: 'Report Community',
};

export function ReportModal({
  open,
  onClose,
  targetType,
  targetId,
  communityId,
  targetLabel,
  targetPreview,
  onSubmitted,
}: ReportModalProps) {
  const availableReasons = useMemo(
    () => REPORT_REASONS.filter((r) => r.targets.includes(targetType)),
    [targetType],
  );

  const [reasonId, setReasonId] = useState<string>(availableReasons[0]?.id || 'spam');
  const [priority, setPriority] = useState<ReportPriority>(
    availableReasons[0]?.defaultPriority || 'medium',
  );
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedPriority, setSubmittedPriority] = useState<ReportPriority | null>(null);

  useEffect(() => {
    if (!open) return;
    const first = availableReasons[0];
    setReasonId(first?.id || 'spam');
    setPriority(first?.defaultPriority || 'medium');
    setDetails('');
    setError('');
    setSubmittedPriority(null);
    setSubmitting(false);
  }, [open, availableReasons]);

  const selectedReason =
    availableReasons.find((r) => r.id === reasonId) || availableReasons[0];

  const handleSelectReason = (nextId: string) => {
    setReasonId(nextId);
    const match = availableReasons.find((r) => r.id === nextId);
    if (match) {
      setPriority(match.defaultPriority);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReason || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ report?: { priority?: ReportPriority } }>('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          ...(communityId ? { communityId } : {}),
          reasonCategory: selectedReason.id,
          reason: selectedReason.label,
          priority,
          details: details.trim(),
        }),
      });
      setSubmittedPriority(res?.report?.priority || priority);
      onSubmitted?.();
    } catch (err: any) {
      setError(err?.message || 'Unable to submit report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={TARGET_TITLES[targetType]} maxWidth="max-w-lg">
      {submittedPriority ? (
        <div className="space-y-4 py-2">
          <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/30">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Report logged for moderation triage
              </p>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Your <span className={`font-semibold capitalize ${PRIORITY_TEXT_CLASS[submittedPriority]}`}>{submittedPriority}</span> priority report has been routed to{' '}
                {communityId ? 'community moderators and platform reviewers' : 'Aqua platform safety reviewers'}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Link
              to="/settings#my-reports"
              onClick={onClose}
              className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              Track status in My Submitted Reports &rarr;
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {(targetLabel || targetPreview) && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                {targetLabel || `Target ${targetType}`}
              </p>
              {targetPreview && (
                <p className="mt-1 line-clamp-2 text-slate-600 dark:text-slate-400">
                  {targetPreview}
                </p>
              )}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/35 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Select violation category
            </label>
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {availableReasons.map((option) => {
                const active = option.id === selectedReason?.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => handleSelectReason(option.id)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-50/70 dark:border-sky-400 dark:bg-sky-950/35'
                        : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {option.label}
                      </span>
                      <span className={`text-[11px] font-semibold uppercase tracking-wide shrink-0 ${PRIORITY_TEXT_CLASS[option.defaultPriority]}`}>
                        {option.defaultPriority}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {option.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <ShieldAlert className="h-3.5 w-3.5 text-slate-500" />
                Urgency Priority
              </label>
              <Select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ReportPriority)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm capitalize text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {REPORT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-end text-[11px] text-slate-500 dark:text-slate-400">
              Duplicate open reports for the same item are blocked to keep triage fast and noise-free.
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Additional context (optional)
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {details.length}/1000
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={1000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Include timestamps, specific rule broken, or why this requires moderator review..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              <Flag className="h-3.5 w-3.5" />
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
