import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Plus, Trophy, Users } from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { useAuth } from '../../contexts/AuthContext';
import {
  createTournament,
  joinTournament,
  listPlayerRankings,
  listTournaments,
} from '../../lib/aquaCardsDb';
import { getRankTier, RANK_TIERS } from '../../shared/aquaCards/constants';
import type { PlayerGameProfile, TournamentRecord } from '../../shared/aquaCards/types';

export const PlayerRankingsPage: React.FC = () => {
  const [players, setPlayers] = useState<PlayerGameProfile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void listPlayerRankings(50)
      .then(setPlayers)
      .catch(() => setPlayers([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AquaCardsLayout>
      <div className="space-y-5">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
            Player Rankings
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live Series 001 competitive ladder across all seven official rank tiers.
          </p>
        </div>

        {/* Tier guide */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {RANK_TIERS.map((tier) => (
            <div
              key={tier.id}
              className="rounded-xl p-2.5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 text-center"
            >
              <div className={`font-display font-bold text-xs ${tier.colorClass}`}>{tier.name}</div>
              <div className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                {tier.maxRating > 5000 ? `${tier.minRating}+` : `${tier.minRating}–${tier.maxRating}`}
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading leaderboard...</div>
          ) : players.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No ranked duelists yet. Complete a match in the Battle Arena to appear on the ladder!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-[#071120] text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left">#</th>
                    <th className="px-4 py-3 text-left">Player</th>
                    <th className="px-4 py-3 text-left">Tier</th>
                    <th className="px-4 py-3 text-right">Rating</th>
                    <th className="px-4 py-3 text-right">W / L / D</th>
                    <th className="px-4 py-3 text-right">Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  {players.map((p, idx) => {
                    const tier = getRankTier(p.rating ?? 1000);
                    return (
                      <tr key={p.uid} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                        <td className="px-4 py-3 font-bold text-slate-500">{idx + 1}</td>
                        <td className="px-4 py-3 font-sans">
                          <Link
                            to={`/u/${p.username}`}
                            className="font-semibold text-slate-900 dark:text-white hover:text-cyan-400"
                          >
                            {p.displayName || p.username}
                          </Link>
                          <div className="text-[11px] text-slate-500">@{p.username}</div>
                        </td>
                        <td className={`px-4 py-3 font-sans font-semibold text-xs ${tier.colorClass}`}>
                          {tier.name}
                        </td>
                        <td className="px-4 py-3 text-right font-bold">{p.rating ?? 1000}</td>
                        <td className="px-4 py-3 text-right text-slate-500">
                          {p.wins}/{p.losses}/{p.draws}
                        </td>
                        <td className="px-4 py-3 text-right">Lv.{p.level ?? 1}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AquaCardsLayout>
  );
};

export const TournamentsPage: React.FC = () => {
  const { firebaseUser: user, profile, loginWithGoogle } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const openAuthModal = () => { void loginWithGoogle(); };
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [format, setFormat] = useState('Series 001 Standard (40 Cards)');
  const [maxPlayers, setMaxPlayers] = useState(16);
  const [prizeShards, setPrizeShards] = useState(500);
  const [startsAt, setStartsAt] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setTournaments(await listTournaments());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !title.trim()) return;
    try {
      await createTournament({
        title,
        description,
        format,
        maxPlayers,
        prizeShards,
        startsAt: startsAt || new Date(Date.now() + 86400000).toISOString().slice(0, 16),
        createdByUid: user.uid,
      });
      setTitle('');
      setDescription('');
      setShowCreate(false);
      setMsg('Tournament published!');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to create tournament.');
    }
  };

  const handleJoin = async (t: TournamentRecord) => {
    if (!user?.uid) {
      openAuthModal();
      return;
    }
    try {
      await joinTournament(t.id, user.uid, profile?.username || 'duelist');
      setMsg(`Registered for "${t.title}".`);
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not join tournament.');
    }
  };

  return (
    <AquaCardsLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
              Tournaments
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Official Aqua Studio brackets and community championships.
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 text-[#071120] font-semibold text-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Host Tournament
            </button>
          )}
        </div>

        {msg && <div className="text-xs text-cyan-500 font-medium">{msg}</div>}

        {showCreate && isAdmin && (
          <form
            onSubmit={handleCreate}
            className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <h2 className="font-display font-bold text-sm">Create Official Tournament</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Tournament title"
                className="px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
              />
              <input
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                placeholder="Format ruleset"
                className="px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
              />
              <input
                type="number"
                min={4}
                max={128}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                placeholder="Max players"
                className="px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
              />
              <input
                type="number"
                min={0}
                value={prizeShards}
                onChange={(e) => setPrizeShards(Number(e.target.value))}
                placeholder="Prize pool (Aqua Shards)"
                className="px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
              />
            </div>
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Description & eligibility notes"
              rows={2}
              className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-cyan-500 text-[#071120] font-semibold text-xs cursor-pointer"
            >
              Publish Tournament
            </button>
          </form>
        )}

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading tournaments...</div>
        ) : tournaments.length === 0 ? (
          <div className="rounded-2xl p-10 text-center bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-2">
            <Trophy className="w-7 h-7 mx-auto text-slate-400" />
            <h2 className="font-display font-bold text-base">No Active Tournaments Scheduled</h2>
            <p className="text-xs text-slate-500">
              Aqua Studio administrators can schedule official tournaments here at any time.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tournaments.map((t) => {
              const joined = Boolean(user?.uid && t.participantUids?.includes(user.uid));
              return (
                <div
                  key={t.id}
                  className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-mono uppercase text-cyan-500">{t.status}</div>
                      <h3 className="font-display font-bold text-lg">{t.title}</h3>
                      <p className="text-xs text-slate-500">{t.format}</p>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs text-amber-500 font-bold">
                      {t.prizeShards} Shards
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{t.description}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <div className="flex items-center gap-3 text-slate-500 font-mono tabular-nums">
                      <span className="flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        {t.participantUids?.length ?? 0}/{t.maxPlayers}
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {t.startsAt?.slice(0, 10) || 'TBD'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={joined || t.status !== 'registration'}
                      onClick={() => void handleJoin(t)}
                      className="px-4 py-1.5 rounded-xl bg-cyan-500 text-[#071120] font-semibold disabled:opacity-45 cursor-pointer"
                    >
                      {joined ? 'Registered' : 'Join Bracket'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AquaCardsLayout>
  );
};
