import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Code2,
  ExternalLink,
  FolderHeart,
  Globe,
  Link2,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { timeAgo } from '../lib/format';
import { isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../shared/validators';
import type {
  CollectionDivision,
  CollectionItemType,
  UserCollection,
  UserCollectionItem,
} from '../shared/types';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { SeoHead } from '../components/seo/SeoHead';
import { Select } from '../components/ui/AnimatedSelect';

function isSafeCollectionLink(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  return isSafeHttpUrl(url);
}

const ITEM_TYPE_LABEL: Record<CollectionItemType, string> = {
  post: 'Discussion',
  manga: 'Manga Series',
  project: 'Showcase Build',
  link: 'Reference Link',
};

export function CollectionsPage() {
  const { profile, loginWithGoogle } = useAuth();
  const [tab, setTab] = useState<'public' | 'mine'>('public');
  const [division, setDivision] = useState<CollectionDivision>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collections, setCollections] = useState<UserCollection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create / Edit modal
  const [createOpen, setCreateOpen] = useState(false);
  const [editingCol, setEditingCol] = useState<UserCollection | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formDivision, setFormDivision] = useState<CollectionDivision>('all');
  const [formVisibility, setFormVisibility] = useState<'public' | 'private'>('public');
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState('');

  // Detail modal
  const [activeCollection, setActiveCollection] = useState<UserCollection | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [itemTitle, setItemTitle] = useState('');
  const [itemUrl, setItemUrl] = useState('');
  const [itemNote, setItemNote] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const [detailError, setDetailError] = useState('');

  const loadCollections = useCallback(async () => {
    if (tab === 'mine' && !profile) {
      setCollections([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (tab === 'mine') qs.set('mine', '1');
      if (division !== 'all') qs.set('division', division);
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());
      const res = await apiFetch<{ collections: UserCollection[] }>(
        `/api/collections?${qs.toString()}`,
      );
      setCollections(res.collections || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load collections right now.');
    } finally {
      setLoading(false);
    }
  }, [tab, division, searchQuery, profile]);

  useEffect(() => {
    void loadCollections();
  }, [loadCollections]);

  const openCreateModal = () => {
    setEditingCol(null);
    setFormTitle('');
    setFormDesc('');
    setFormDivision('all');
    setFormVisibility('public');
    setFormError('');
    setCreateOpen(true);
  };

  const openEditModal = (col: UserCollection) => {
    setEditingCol(col);
    setFormTitle(col.title);
    setFormDesc(col.description);
    setFormDivision(col.division);
    setFormVisibility(col.visibility);
    setFormError('');
    setCreateOpen(true);
  };

  const handleSaveCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || savingForm) return;
    setSavingForm(true);
    setFormError('');
    try {
      if (editingCol) {
        const res = await apiFetch<{ collection: UserCollection }>(
          `/api/collections/${editingCol.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              title: formTitle.trim(),
              description: formDesc.trim(),
              division: formDivision,
              visibility: formVisibility,
            }),
          },
        );
        setCollections((prev) =>
          prev.map((c) => (c.id === editingCol.id ? res.collection : c)),
        );
        if (activeCollection?.id === editingCol.id) {
          setActiveCollection((prev) => (prev ? { ...prev, ...res.collection } : prev));
        }
      } else {
        const res = await apiFetch<{ collection: UserCollection }>('/api/collections', {
          method: 'POST',
          body: JSON.stringify({
            title: formTitle.trim(),
            description: formDesc.trim(),
            division: formDivision,
            visibility: formVisibility,
            ownerUsername: profile?.username,
          }),
        });
        setCollections((prev) => [res.collection, ...prev]);
      }
      setCreateOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save collection.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleDeleteCollection = async (col: UserCollection) => {
    try {
      await apiFetch(`/api/collections/${col.id}`, { method: 'DELETE' });
      setCollections((prev) => prev.filter((c) => c.id !== col.id));
      if (activeCollection?.id === col.id) {
        setActiveCollection(null);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to delete collection.');
    }
  };

  const openCollectionDetail = async (col: UserCollection) => {
    setActiveCollection(col);
    setDetailLoading(true);
    setDetailError('');
    setItemTitle('');
    setItemUrl('');
    setItemNote('');
    try {
      const res = await apiFetch<{ collection: UserCollection }>(`/api/collections/${col.id}`);
      setActiveCollection(res.collection);
    } catch (err: any) {
      setDetailError(err?.message || 'Unable to load collection items.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleAddCustomLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCollection || !itemTitle.trim() || !itemUrl.trim() || addingItem) return;
    if (!isSafeCollectionLink(itemUrl.trim())) {
      setDetailError('Please enter a valid http(s) URL or internal path starting with /.');
      return;
    }
    setAddingItem(true);
    setDetailError('');
    try {
      const res = await apiFetch<{ item: UserCollectionItem; collection: UserCollection }>(
        `/api/collections/${activeCollection.id}/items`,
        {
          method: 'POST',
          body: JSON.stringify({
            itemType: 'link',
            title: itemTitle.trim(),
            url: itemUrl.trim(),
            note: itemNote.trim(),
          }),
        },
      );
      setActiveCollection((prev) =>
        prev
          ? {
              ...res.collection,
              items: [res.item, ...(prev.items || [])],
            }
          : prev,
      );
      setCollections((prev) =>
        prev.map((c) => (c.id === activeCollection.id ? res.collection : c)),
      );
      setItemTitle('');
      setItemUrl('');
      setItemNote('');
    } catch (err: any) {
      setDetailError(err?.message || 'Unable to add item.');
    } finally {
      setAddingItem(false);
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!activeCollection) return;
    try {
      await apiFetch(`/api/collections/${activeCollection.id}/items/${itemId}`, {
        method: 'DELETE',
      });
      setActiveCollection((prev) =>
        prev
          ? {
              ...prev,
              itemsCount: Math.max(0, prev.itemsCount - 1),
              items: (prev.items || []).filter((it) => it.id !== itemId),
            }
          : prev,
      );
      setCollections((prev) =>
        prev.map((c) =>
          c.id === activeCollection.id ? { ...c, itemsCount: Math.max(0, c.itemsCount - 1) } : c,
        ),
      );
    } catch (err: any) {
      setDetailError(err?.message || 'Unable to remove item.');
    }
  };

  const isOwnerOfActive = Boolean(
    activeCollection &&
      profile &&
      (activeCollection.ownerUid === profile.uid || profile.role === 'admin'),
  );

  return (
    <div className="space-y-6">
      <SeoHead
        title="Curated Collections"
        description="Organize and share curated lists of manga series, community threads, developer showcase builds, and technical references on Aqua Community."
      />

      {/* Editorial Hero Header */}
      <section className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 dark:border-slate-800">
        <div className="absolute inset-0 bg-gradient-to-br from-sky-900 via-slate-900 to-cyan-950" />
        <img
          src={`${import.meta.env.BASE_URL}src/assets/images/collections_banner_1797266524445.jpg`}
          alt="Curated Collections workspace"
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/35" />
        <div className="relative flex flex-wrap items-end justify-between gap-4 p-6 sm:p-8">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
              <FolderHeart className="h-3.5 w-3.5" />
              <span>Workspace Library</span>
              <span aria-hidden="true">·</span>
              <span>Public &amp; Private</span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Curated Collections
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-200">
              Save standout manga series, coding threads, showcase repositories, and external references into shareable lists.
            </p>
          </div>
          {profile ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-sky-600 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              New Collection
            </button>
          ) : (
            <GoogleSignInButton onClick={loginWithGoogle} />
          )}
        </div>
      </section>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab('public')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'public'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Public Directory
            </button>
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'mine'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              My Collections
            </button>
          </div>

          <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            {(['all', 'entertainment', 'technology'] as const).map((div) => (
              <button
                key={div}
                type="button"
                onClick={() => setDivision(div)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                  division === div
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {div === 'all' ? 'All Divisions' : div}
              </button>
            ))}
          </div>
        </div>

        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter collections..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {tab === 'mine' && !profile ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0d1420]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Sign in to manage your collections
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Create public reading lists, private research binders, and developer starter packs synced to your account.
          </p>
          <div className="mt-4 flex justify-center">
            <GoogleSignInButton onClick={loginWithGoogle} />
          </div>
        </div>
      ) : loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]"
            />
          ))}
        </div>
      ) : collections.length === 0 ? (
        <EmptyState
          title={tab === 'mine' ? 'No collections created yet' : 'No public collections yet'}
          description={
            tab === 'mine'
              ? 'Use the New Collection button above or click Collect on any post, manga series, or showcase build.'
              : 'Be the first member to publish a curated collection for entertainment or technology.'
          }
          actionLabel={profile ? 'Create Collection' : undefined}
          onAction={profile ? openCreateModal : undefined}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((col) => {
            const isOwner = profile && (col.ownerUid === profile.uid || profile.role === 'admin');
            return (
              <div
                key={col.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-sky-300 dark:border-slate-800 dark:bg-[#0d1420] dark:hover:border-sky-700"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-1.5">
                      {col.visibility === 'private' ? (
                        <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <Globe className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                      )}
                      <span className="capitalize">{col.visibility}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">
                        {col.division === 'all' ? 'All Divisions' : col.division}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums">{col.itemsCount} items</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => openCollectionDetail(col)}
                    className="mt-2.5 block text-left text-base font-semibold text-slate-900 hover:text-sky-600 dark:text-slate-100 dark:hover:text-sky-400"
                  >
                    {col.title}
                  </button>

                  {col.description && (
                    <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {col.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                  <div className="flex min-w-0 items-center gap-2">
                    {col.ownerAvatarUrl && isSafeAssetOrHttpUrl(col.ownerAvatarUrl) && (
                      <img
                        src={col.ownerAvatarUrl}
                        alt={col.ownerDisplayName}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="h-5 w-5 rounded-full object-cover"
                      />
                    )}
                    <Link
                      to={`/u/${col.ownerUsername}`}
                      className="truncate font-medium hover:text-sky-600 hover:underline dark:hover:text-sky-400"
                    >
                      @{col.ownerUsername}
                    </Link>
                    <span aria-hidden="true">·</span>
                    <span className="shrink-0">{timeAgo(col.updatedAt)}</span>
                  </div>

                  <div className="flex items-center gap-1">
                    {isOwner && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(col)}
                          aria-label="Edit collection"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCollection(col)}
                          aria-label="Delete collection"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => openCollectionDetail(col)}
                      className="rounded-md px-2.5 py-1 font-medium text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/50"
                    >
                      Open
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Collection Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={editingCol ? 'Edit Collection' : 'New Collection'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveCollection} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {formError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Title
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. Spring Manga Reading List"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Description
            </label>
            <textarea
              rows={3}
              maxLength={500}
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              placeholder="What brings these entries together?"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Division
              </label>
              <Select
                value={formDivision}
                onChange={(e) => setFormDivision(e.target.value as CollectionDivision)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              >
                <option value="all">All Divisions</option>
                <option value="entertainment">Entertainment</option>
                <option value="technology">Technology</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Visibility
              </label>
              <Select
                value={formVisibility}
                onChange={(e) => setFormVisibility(e.target.value as 'public' | 'private')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              >
                <option value="public">Public</option>
                <option value="private">Private</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingForm || formTitle.trim().length < 2}
              className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              {savingForm ? 'Saving...' : editingCol ? 'Save Changes' : 'Create Collection'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Collection Detail Modal */}
      <Modal
        open={Boolean(activeCollection)}
        onClose={() => setActiveCollection(null)}
        title={activeCollection?.title || 'Collection'}
        maxWidth="max-w-2xl"
      >
        {activeCollection && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  @{activeCollection.ownerUsername}
                </span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{activeCollection.visibility}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{activeCollection.itemsCount} items</span>
              </div>
              {isOwnerOfActive && (
                <button
                  type="button"
                  onClick={() => openEditModal(activeCollection)}
                  className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
              )}
            </div>

            {activeCollection.description && (
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {activeCollection.description}
              </p>
            )}

            {detailError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {detailError}
              </div>
            )}

            {isOwnerOfActive && (
              <form
                onSubmit={handleAddCustomLink}
                className="space-y-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-900/70"
              >
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Add Reference Link
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={itemTitle}
                    onChange={(e) => setItemTitle(e.target.value)}
                    placeholder="Title..."
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                  <input
                    type="text"
                    required
                    maxLength={600}
                    value={itemUrl}
                    onChange={(e) => setItemUrl(e.target.value)}
                    placeholder="https://... or /manga/..."
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={320}
                    value={itemNote}
                    onChange={(e) => setItemNote(e.target.value)}
                    placeholder="Optional note..."
                    className="flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={addingItem || !itemTitle.trim() || !itemUrl.trim()}
                    className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500"
                  >
                    {addingItem ? 'Adding...' : 'Add Link'}
                  </button>
                </div>
              </form>
            )}

            {detailLoading ? (
              <div className="space-y-2">
                {[1, 2].map((n) => (
                  <div key={n} className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
                ))}
              </div>
            ) : !activeCollection.items || activeCollection.items.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No saved entries in this collection yet. Use the Collect action on any post, manga series, or showcase build.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {activeCollection.items.map((item) => {
                  const Icon =
                    item.itemType === 'manga'
                      ? BookOpen
                      : item.itemType === 'project'
                      ? Code2
                      : item.itemType === 'post'
                      ? MessageSquare
                      : Link2;
                  const internalPath = item.url.startsWith('/') && !item.url.startsWith('//');
                  const externalOk = isSafeHttpUrl(item.url);

                  return (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-sky-600 dark:text-sky-400">
                              {ITEM_TYPE_LABEL[item.itemType]}
                            </span>
                            {item.subtitle && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{item.subtitle}</span>
                              </>
                            )}
                          </div>
                          {internalPath ? (
                            <Link
                              to={item.url}
                              onClick={() => setActiveCollection(null)}
                              className="mt-0.5 block text-sm font-semibold text-slate-900 hover:text-sky-600 dark:text-slate-100 dark:hover:text-sky-400"
                            >
                              {item.title}
                            </Link>
                          ) : externalOk ? (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-0.5 inline-flex items-center gap-1 text-sm font-semibold text-slate-900 hover:text-sky-600 dark:text-slate-100 dark:hover:text-sky-400"
                            >
                              <span>{item.title}</span>
                              <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                            </a>
                          ) : (
                            <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </p>
                          )}
                          {item.note && (
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                              {item.note}
                            </p>
                          )}
                        </div>
                      </div>
                      {isOwnerOfActive && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label="Remove item"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
