import React, { useState } from 'react';
import { Save, ShieldAlert } from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import { saveCardOverride } from '../../lib/aquaCardsDb';
import { getCardCatalogueSummary } from '../../shared/aquaCards/catalogue';

export const AquaCardsAdminPage: React.FC = () => {
  const { firebaseUser: user, profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const { catalogue, overrides, refreshOverrides } = useAquaCards();
  const summary = getCardCatalogueSummary();

  const [selectedId, setSelectedId] = useState('AC-001');
  const card = catalogue.find((c) => c.id === selectedId) ?? catalogue[0];
  const ov = overrides[selectedId];

  const [isPublished, setIsPublished] = useState(ov?.isPublished ?? true);
  const [isRetired, setIsRetired] = useState(ov?.isRetired ?? false);
  const [customName, setCustomName] = useState(ov?.customName || '');
  const [customHp, setCustomHp] = useState<string>(ov?.customHp ? String(ov.customHp) : '');
  const [customAtk, setCustomAtk] = useState<string>(ov?.customAtk ? String(ov.customAtk) : '');
  const [customArtworkUrl, setCustomArtworkUrl] = useState(ov?.customArtworkUrl || '');
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!isAdmin) {
    return (
      <AquaCardsLayout>
        <div className="rounded-2xl p-10 text-center bg-white dark:bg-[#0a192f] border border-rose-500/40 space-y-2">
          <ShieldAlert className="w-8 h-8 mx-auto text-rose-500" />
          <h1 className="font-display font-bold text-xl">Aqua Studio Access Required</h1>
          <p className="text-sm text-slate-500">
            This management console is restricted to authorized Aqua Community administrators.
          </p>
        </div>
      </AquaCardsLayout>
    );
  }

  const handleSelect = (id: string) => {
    setSelectedId(id);
    const nextOv = overrides[id];
    setIsPublished(nextOv?.isPublished ?? true);
    setIsRetired(nextOv?.isRetired ?? false);
    setCustomName(nextOv?.customName || '');
    setCustomHp(nextOv?.customHp ? String(nextOv.customHp) : '');
    setCustomAtk(nextOv?.customAtk ? String(nextOv.customAtk) : '');
    setCustomArtworkUrl(nextOv?.customArtworkUrl || '');
    setMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    setSaving(true);
    setMsg(null);
    try {
      await saveCardOverride({
        id: selectedId,
        isPublished,
        isRetired,
        customName: customName.trim() || undefined,
        customHp: customHp ? Number(customHp) : undefined,
        customAtk: customAtk ? Number(customAtk) : undefined,
        customArtworkUrl: customArtworkUrl.trim() || undefined,
        updatedByUid: user.uid,
      });
      await refreshOverrides();
      setMsg(`Saved override for ${selectedId}.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to save override.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AquaCardsLayout>
      <div className="space-y-5">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
            Aqua Studio Card Registry CMS
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage Series 001 publish status, retirement flags, balance tuning, and custom artwork URLs.
          </p>
        </div>

        {/* Registry Audit Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
          <div className="rounded-xl p-3 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Total Cards</div>
            <div className="text-xl font-bold">{summary.total}</div>
          </div>
          <div className="rounded-xl p-3 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Unique IDs</div>
            <div className="text-xl font-bold">{summary.uniqueIds}</div>
          </div>
          <div className="rounded-xl p-3 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Mythic / Legendary</div>
            <div className="text-xl font-bold text-amber-500">
              {summary.byRarity.mythic_rare} / {summary.byRarity.legendary_rare}
            </div>
          </div>
          <div className="rounded-xl p-3 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800">
            <div className="text-slate-500">Active Overrides</div>
            <div className="text-xl font-bold text-cyan-500">{Object.keys(overrides).length}</div>
          </div>
        </div>

        <form
          onSubmit={handleSave}
          className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <div>
            <label className="block text-xs text-slate-500 mb-1">Select Official Card</label>
            <select
              value={selectedId}
              onChange={(e) => handleSelect(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            >
              {catalogue.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} · {c.name} ({c.dimension} · {c.rarity})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <input
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder={`Custom Name (default: ${card.name})`}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            />
            <input
              value={customArtworkUrl}
              onChange={(e) => setCustomArtworkUrl(e.target.value)}
              placeholder="Custom Artwork URL (optional https://...)"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            />
            <input
              type="number"
              value={customHp}
              onChange={(e) => setCustomHp(e.target.value)}
              placeholder={`HP Override (default: ${card.hp})`}
              className="px-3 py-2 rounded-xl font-mono bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            />
            <input
              type="number"
              value={customAtk}
              onChange={(e) => setCustomAtk(e.target.value)}
              placeholder={`ATK Override (default: ${card.atk})`}
              className="px-3 py-2 rounded-xl font-mono bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            />
          </div>

          <div className="flex flex-wrap gap-5 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
              />
              Published in Card Library
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isRetired}
                onChange={(e) => setIsRetired(e.target.checked)}
              />
              Mark as Retired Edition
            </label>
          </div>

          {msg && <div className="text-xs text-cyan-500 font-medium">{msg}</div>}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 text-[#071120] font-semibold text-xs cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> Save Card Override
          </button>
        </form>
      </div>
    </AquaCardsLayout>
  );
};
