import React, { useEffect, useState } from 'react';
import { FileText, Search } from 'lucide-react';
import { Modal } from './Modal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatBytes } from '../../lib/format';
import type { DriveAttachment, DriveFileItem } from '../../shared/types';

interface DrivePickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (attachment: DriveAttachment) => void;
}

export function DrivePickerModal({ open, onClose, onSelect }: DrivePickerModalProps) {
  const { driveConnected, loginWithGoogle } = useAuth();
  const [query, setQuery] = useState('');
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadFiles = async (searchText = '') => {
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
  };

  useEffect(() => {
    if (open && driveConnected) {
      loadFiles();
    }
  }, [open, driveConnected]);

  return (
    <Modal open={open} onClose={onClose} title="Attach from Google Drive" maxWidth="max-w-xl">
      {!driveConnected ? (
        <div className="space-y-4 py-4 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Connect your Google account to browse and attach files directly from Google Drive.
          </p>
          <div className="flex justify-center">
            <GoogleSignInButton
              label="Connect Google Drive"
              onClick={async () => {
                await loginWithGoogle();
              }}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadFiles(query);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search your Google Drive files..."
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

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="max-h-72 space-y-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <p className="py-8 text-center text-sm text-slate-500">Loading Google Drive files...</p>
            ) : files.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No matching files found in Drive.</p>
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
                      webViewLink: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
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
