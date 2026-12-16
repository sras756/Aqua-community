import React, { useCallback, useEffect, useState } from 'react';
import { Check, FolderPlus, Layers, Plus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import type { CollectionDivision, CollectionItemType, UserCollection } from '../../shared/types';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/AnimatedSelect';
import { GoogleSignInButton } from '../ui/GoogleSignInButton';

interface SaveToCollectionModalProps {
  open: boolean;
  onClose: () => void;
  item: {
    itemType: CollectionItemType;
    targetId: string;
    title: string;
    subtitle?: string;
    url: string;
    coverUrl?: string;
  } | null;
}

export function SaveToCollectionModal({ open, onClose, item }: SaveToCollectionModalProps) {
  const { profile, loginWithGoogle } = useAuth();
  const [collections, setCollections] = useState<UserCollection[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const [newTitle, setNewTitle] = useState('');
  const [newDivision, setNewDivision] = useState<CollectionDivision>('all');
  const [newVisibility, setNewVisibility] = useState<'public' | 'private'>('public');
  const [creating, setCreating] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const loadMine = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ collections: UserCollection[] }>('/api/collections?mine=1');
      setCollections(res.collections || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load your collections.');
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    if (open && profile) {
      setSavedIds([]);
      setNote('');
      setError('');
      void loadMine();
    }
  }, [open, profile, loadMine]);

  const handleAddToCollection = async (collectionId: string) => {
    if (!item || savingId) return;
    setSavingId(collectionId);
    setError('');
    try {
      await apiFetch(`/api/collections/${collectionId}/items`, {
        method: 'POST',
        body: JSON.stringify({
          itemType: item.itemType,
          targetId: item.targetId,
          title: item.title,
          subtitle: item.subtitle || '',
          url: item.url,
          coverUrl: item.coverUrl || '',
          note: note.trim(),
        }),
      });
      setSavedIds((prev) => (prev.includes(collectionId) ? prev : [...prev, collectionId]));
      setCollections((prev) =>
        prev.map((c) => (c.id === collectionId ? { ...c, itemsCount: c.itemsCount + 1 } : c)),
      );
    } catch (err: any) {
      setError(err?.message || 'Could not save to collection.');
    } finally {
      setSavingId(null);
    }
  };

  const handleCreateAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || creating) return;
    setCreating(true);
    setError('');
    try {
      const createdRes = await apiFetch<{ collection: UserCollection }>('/api/collections', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          division: newDivision,
          visibility: newVisibility,
          ownerUsername: profile?.username,
        }),
      });
      const created = createdRes.collection;
      setCollections((prev) => [created, ...prev]);
      setNewTitle('');
      setShowCreateForm(false);
      if (item) {
        await handleAddToCollection(created.id);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to create collection.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Save to Collection" maxWidth="max-w-md">
      {!profile ? (
        <div className="space-y-4 py-3 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Sign in to organize posts, manga series, and developer projects into custom collections.
          </p>
          <div className="flex justify-center">
            <GoogleSignInButton onClick={loginWithGoogle} />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {item && (
            <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Saving {item.itemType}
              </p>
              <p className="mt-0.5 line-clamp-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {item.title}
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Optional curator note
            </label>
            <input
              type="text"
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Why are you saving this?"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {loading ? (
            <div className="space-y-2">
              {[1, 2].map((n) => (
                <div key={n} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
              ))}
            </div>
          ) : collections.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              You have not created any collections yet. Create one below to save this item.
            </div>
          ) : (
            <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {collections.map((col) => {
                const isSaved = savedIds.includes(col.id);
                return (
                  <button
                    key={col.id}
                    type="button"
                    disabled={savingId === col.id || isSaved}
                    onClick={() => handleAddToCollection(col.id)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-slate-50 disabled:opacity-80 dark:hover:bg-slate-800/60"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {col.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {col.visibility === 'private' ? 'Private' : 'Public'} ·{' '}
                        <span className="tabular-nums">{col.itemsCount}</span> items
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-sky-600 dark:text-sky-400">
                      {isSaved ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Check className="h-3.5 w-3.5" /> Saved
                        </span>
                      ) : savingId === col.id ? (
                        'Saving...'
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Plus className="h-3.5 w-3.5" /> Add
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {showCreateForm || collections.length === 0 ? (
            <form onSubmit={handleCreateAndSave} className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <FolderPlus className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                <span>New Collection</span>
              </div>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Collection title (e.g. Weekend Manga Picks)"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <Select
                  value={newDivision}
                  onChange={(e) => setNewDivision(e.target.value as CollectionDivision)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="all">All Divisions</option>
                  <option value="entertainment">Entertainment</option>
                  <option value="technology">Technology</option>
                </Select>
                <Select
                  value={newVisibility}
                  onChange={(e) => setNewVisibility(e.target.value as 'public' | 'private')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="public">Public</option>
                  <option value="private">Private</option>
                </Select>
              </div>
              <div className="flex justify-end gap-2">
                {collections.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(false)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={creating || newTitle.trim().length < 2}
                  className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500"
                >
                  {creating ? 'Creating...' : item ? 'Create & Save' : 'Create Collection'}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              <Layers className="h-3.5 w-3.5" />
              Create new collection
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
