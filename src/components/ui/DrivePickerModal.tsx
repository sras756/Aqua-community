import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, FolderOpen, Loader2, Search } from 'lucide-react';
import { Modal } from './Modal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { getDriveAccessToken } from '../../lib/firebase';
import { openGooglePicker } from '../../lib/googlePicker';
import { formatBytes } from '../../lib/format';
import type { DriveAttachment, DriveFileItem } from '../../shared/types';

interface DrivePickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (attachment: DriveAttachment) => void;
}

export function DrivePickerModal({ open, onClose, onSelect }: DrivePickerModalProps) {
  const { isAnonymous, driveConnected, loginWithGoogle, upgradeWithGoogle } = useAuth();
  const [query, setQuery] = useState('');
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [pickerLaunching, setPickerLaunching] = useState(false);
  const [pickerFailed, setPickerFailed] = useState(false);
  const [error, setError] = useState('');
  const autoLaunchedRef = useRef(false);

  const loadFiles = useCallback(async (searchText = '') => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ files: DriveFileItem[] }>(
        `/api/drive/files?q=${encodeURIComponent(searchText)}`,
        { requireDriveToken: true },
      );
      setFiles(data.files || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Google Drive files');
    } finally {
      setLoading(false);
    }
  }, []);

  const launchPicker = useCallback(async () => {
    const token = getDriveAccessToken();
    if (!token) {
      return;
    }
    setPickerLaunching(true);
    setPickerFailed(false);
    setError('');
    try {
      const picked = await openGooglePicker(token);
      if (picked) {
        onSelect(picked);
        onClose();
      } else {
        onClose();
      }
    } catch (err: any) {
      setPickerFailed(true);
      setError(err?.message || 'Google Picker could not open. You can browse your Drive files below.');
      void loadFiles(query);
    } finally {
      setPickerLaunching(false);
    }
  }, [loadFiles, onClose, onSelect, query]);

  useEffect(() => {
    if (!open) {
      autoLaunchedRef.current = false;
      setPickerFailed(false);
      setPickerLaunching(false);
      setError('');
      return;
    }

    if (driveConnected && getDriveAccessToken() && !autoLaunchedRef.current) {
      autoLaunchedRef.current = true;
      void launchPicker();
    }
  }, [open, driveConnected, launchPicker]);

  const handleConnectAndOpenPicker = async () => {
    setError('');
    try {
      if (isAnonymous) {
        await upgradeWithGoogle();
      } else {
        await loginWithGoogle();
      }
      if (getDriveAccessToken()) {
        autoLaunchedRef.current = true;
        await launchPicker();
      }
    } catch (err: any) {
      setError(err?.message || 'Google sign-in failed.');
    }
  };

  if (!open) return null;

  // When Google Picker dialog is active, keep our React modal hidden so Picker renders cleanly on top
  if (pickerLaunching && !pickerFailed) {
    return null;
  }

  return (
    <Modal open={open} onClose={onClose} title="Google Picker — Attach from Drive" maxWidth="max-w-xl">
      {!driveConnected || !getDriveAccessToken() ? (
        <div className="space-y-4 py-4 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
            <FolderOpen className="h-5 w-5" />
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Sign in with Google to open Google Picker and browse, upload, or attach files from your Google Drive.
          </p>
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
          <div className="flex justify-center">
            <GoogleSignInButton
              label="Sign in with Google"
              onClick={handleConnectAndOpenPicker}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/70 p-3 dark:border-sky-900/60 dark:bg-sky-950/30">
            <div className="text-xs text-slate-700 dark:text-slate-200">
              <p className="font-semibold">Google Picker</p>
              <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                Browse or upload files with the native Google Picker widget.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void launchPicker()}
              disabled={pickerLaunching}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              {pickerLaunching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FolderOpen className="h-3.5 w-3.5" />
              )}
              Open Google Picker
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadFiles(query);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Or search your Google Drive files directly..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-600 whitespace-nowrap shrink-0"
            >
              Search
            </button>
          </form>

          <div className="max-h-64 space-y-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                Loading Google Drive files...
              </p>
            ) : files.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Click Open Google Picker above or search by filename.
              </p>
            ) : (
              files.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => {
                    onSelect({
                      fileId: file.id,
                      name: file.name,
                      mimeType: file.mimeType,
                      webViewLink:
                        file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
                      sizeBytes: file.size ? Number(file.size) : undefined,
                    });
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FileText className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {file.name}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {file.mimeType}
                        {file.size ? ` · ${formatBytes(file.size)}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-sky-600 dark:text-sky-400 whitespace-nowrap shrink-0">
                    Attach
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
