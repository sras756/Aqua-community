import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Newspaper, Plus, Save, Share2 } from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { CardFrame } from '../../components/aquaCards/CardFrame';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import {
  listGameNews,
  publishGameNews,
  updatePlayerPreferences,
} from '../../lib/aquaCardsDb';
import {
  AQUA_CARDS_BRAND,
  GAME_ACHIEVEMENTS,
  getRankTier,
} from '../../shared/aquaCards/constants';
import type { GameNewsItem } from '../../shared/aquaCards/types';

export const GameNewsPage: React.FC = () => {
  const { firebaseUser: user, profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [items, setItems] = useState<GameNewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GameNewsItem['category']>('Expansion');
  const [body, setBody] = useState('');
  const [featuredCardId, setFeaturedCardId] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      setItems(await listGameNews(30));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !title.trim() || !body.trim()) return;
    await publishGameNews({
      title,
      body,
      category,
      authorUid: user.uid,
      authorUsername: profile?.username || 'admin',
      featuredCardId: featuredCardId.trim().toUpperCase(),
    });
    setTitle('');
    setBody('');
    setFeaturedCardId('');
    setShowForm(false);
    await load();
  };

  return (
    <AquaCardsLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
              Game News & Dispatches
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Official Aqua Studio patch notes, expansion releases, and tournament announcements.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/submit"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              <Share2 className="w-3.5 h-3.5" /> Discuss in Community
            </Link>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 text-[#071120] font-semibold text-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Publish News
              </button>
            )}
          </div>
        </div>

        {showForm && isAdmin && (
          <form
            onSubmit={handlePublish}
            className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Headline"
                className="sm:col-span-2 px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GameNewsItem['category'])}
                className="px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
              >
                <option value="Expansion">Expansion</option>
                <option value="Balance">Balance</option>
                <option value="Tournament">Tournament</option>
                <option value="Event">Event</option>
                <option value="System">System</option>
              </select>
            </div>
            <input
              value={featuredCardId}
              onChange={(e) => setFeaturedCardId(e.target.value)}
              placeholder="Optional featured card ID (e.g. AC-300)"
              className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            />
            <textarea
              required
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write official Aqua Cards dispatch..."
              className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-cyan-500 text-[#071120] font-semibold text-xs cursor-pointer"
            >
              Publish Announcement
            </button>
          </form>
        )}

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading dispatches...</div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl p-10 text-center bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-2">
            <Newspaper className="w-7 h-7 mx-auto text-slate-400" />
            <h2 className="font-display font-bold text-base">Series 001 Is Now Live</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Official Aqua Studio patch notes and balance dispatches published by admins will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono uppercase text-cyan-500 font-semibold">
                    {item.category}
                  </span>
                  <span className="text-slate-500">by @{item.authorUsername}</span>
                </div>
                <h2 className="font-display font-bold text-lg">{item.title}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                  {item.body}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>
    </AquaCardsLayout>
  );
};

export const GameProfilePage: React.FC = () => {
  const { firebaseUser: user, loginWithGoogle } = useAuth();
  const openAuthModal = () => { void loginWithGoogle(); };
  const { player, catalogue, uniqueOwnedCount, ownedCards, decks, refreshPlayerState } =
    useAquaCards();

  const [featuredId, setFeaturedId] = useState(player?.featuredCardId || 'AC-001');
  const [showColl, setShowColl] = useState(player?.showCollectionPublic ?? true);
  const [showStats, setShowStats] = useState(player?.showStatsPublic ?? true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (player) {
      setFeaturedId(player.featuredCardId || 'AC-001');
      setShowColl(player.showCollectionPublic ?? true);
      setShowStats(player.showStatsPublic ?? true);
    }
  }, [player]);

  if (!user || !player) {
    return (
      <AquaCardsLayout>
        <div className="rounded-2xl p-10 text-center bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3">
          <h1 className="font-display font-bold text-2xl">My Game Profile</h1>
          <p className="text-sm text-slate-500">
            Sign in with your Aqua Community account to customize your Aqua Cards profile and achievements.
          </p>
          <button
            type="button"
            onClick={openAuthModal}
            className="px-5 py-2.5 rounded-xl bg-cyan-500 text-[#071120] font-semibold text-sm cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </AquaCardsLayout>
    );
  }

  const tier = getRankTier(player.rating ?? 1000);
  const featuredCard = catalogue.find((c) => c.id === featuredId) ?? catalogue[0];

  const handleSave = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await updatePlayerPreferences(user.uid, {
        featuredCardId: featuredId,
        showCollectionPublic: showColl,
        showStatsPublic: showStats,
      });
      await refreshPlayerState();
      setMsg('Game profile preferences saved.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AquaCardsLayout>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <h1 className="font-display font-bold text-xl">{player.displayName}</h1>
              <p className="text-xs text-slate-500">@{player.username}</p>
            </div>
            <div className={`text-lg font-display font-bold ${tier.colorClass}`}>{tier.name}</div>
            <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-slate-500">Rating</div>
                <div className="font-bold text-base">{player.rating}</div>
              </div>
              <div>
                <div className="text-slate-500">Level</div>
                <div className="font-bold text-base">Lv. {player.level}</div>
              </div>
              <div>
                <div className="text-slate-500">Unique Cards</div>
                <div className="font-bold text-base">
                  {uniqueOwnedCount}/{AQUA_CARDS_BRAND.totalCards}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Win / Loss</div>
                <div className="font-bold text-base">
                  {player.wins}-{player.losses}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Total Copies</div>
                <div className="font-bold text-base">{ownedCards.length}</div>
              </div>
              <div>
                <div className="text-slate-500">Saved Decks</div>
                <div className="font-bold text-base">{decks.length}</div>
              </div>
            </div>
            <Link
              to={`/u/${player.username}`}
              className="block text-center text-xs font-semibold text-cyan-500 hover:underline pt-2"
            >
              View Public Aqua Community Profile
            </Link>
          </div>

          {featuredCard && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-500">Featured Card</div>
              <CardFrame card={featuredCard} edition="holographic" />
            </div>
          )}
        </div>

        <div className="lg:col-span-8 space-y-5">
          {/* Privacy & featured card controls */}
          <div className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="font-display font-bold text-base">Display & Privacy Settings</h2>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Featured Card</label>
                <select
                  value={featuredId}
                  onChange={(e) => setFeaturedId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
                >
                  {catalogue.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} · {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={showColl}
                  onChange={(e) => setShowColl(e.target.checked)}
                />
                Show my Aqua Cards collection count on my public Aqua Community profile
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={showStats}
                  onChange={(e) => setShowStats(e.target.checked)}
                />
                Show my Aqua Combat rank & win/loss record publicly
              </label>
            </div>
            {msg && <div className="text-xs text-cyan-500 font-medium">{msg}</div>}
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 text-[#071120] font-semibold text-xs cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" /> Save Preferences
            </button>
          </div>

          {/* Achievements */}
          <div className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-400" /> Game Achievements
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {GAME_ACHIEVEMENTS.map((a) => {
                const unlocked = (player.achievements || []).includes(a.id);
                return (
                  <div
                    key={a.id}
                    className={`rounded-xl p-3 border text-xs ${
                      unlocked
                        ? 'bg-amber-400/10 border-amber-400/50'
                        : 'bg-slate-50 dark:bg-[#071120] border-slate-200 dark:border-slate-800 opacity-70'
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span>{a.title}</span>
                      <span className="font-mono text-amber-500">
                        {unlocked ? 'Unlocked' : `+${a.shardReward}⚡`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{a.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </AquaCardsLayout>
  );
};
