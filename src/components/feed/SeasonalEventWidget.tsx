import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  Check,
  Clock,
  Compass,
  Gift,
  MoonStar,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { apiFetch } from '../../lib/api';
import type { ChristmasGiftSummary } from '../../shared/types';
import {
  computeSuhoorIftarSchedule,
  getHijriDateInfo,
  getNewYearCountdown,
  RAMADAN_PRESET_CITIES,
} from '../../shared/seasonalEvents';
import { Select } from '../ui/AnimatedSelect';
import { SeasonalAccentIcon } from '../ui/SeasonalDecor';

interface GoalItem {
  id: string;
  text: string;
  done: boolean;
}

type DhikrPhrase = 'SubhanAllah' | 'Alhamdulillah' | 'Allahu Akbar';
const DHIKR_PHRASES: DhikrPhrase[] = ['SubhanAllah', 'Alhamdulillah', 'Allahu Akbar'];

const NY_GOALS_KEY_PREFIX = 'aqua_ny_goals_';
const RAMADAN_CITY_KEY = 'aqua_ramadan_location';
const TASBIH_KEY_PREFIX = 'aqua_ramadan_tasbih_';

export function SeasonalEventWidget() {
  const { activeSeason, seasonalOverride, setSeasonalOverride } = useTheme();
  const { profile, setProfile, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [now, setNow] = useState<Date>(() => new Date());

  // Christmas Gifts State
  const [giftSummary, setGiftSummary] = useState<ChristmasGiftSummary | null>(null);
  const [giftBusyId, setGiftBusyId] = useState<string | null>(null);
  const [giftMessage, setGiftMessage] = useState('');
  const [giftError, setGiftError] = useState('');
  const [cardOpen, setCardOpen] = useState(false);
  const [cardRecipient, setCardRecipient] = useState('');
  const [cardNote, setCardNote] = useState('');
  const [cardTheme, setCardTheme] = useState<'snowfall' | 'starlight' | 'cocoa'>('snowfall');
  const [sendingCard, setSendingCard] = useState(false);

  useEffect(() => {
    if (activeSeason !== 'christmas' || !profile) return;
    let active = true;
    apiFetch<{ gifts: ChristmasGiftSummary }>('/api/seasonal/christmas-gifts')
      .then((res) => {
        if (active) setGiftSummary(res.gifts);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeSeason, profile?.uid]);

  const handleUnwrapGift = async (giftId: 'holiday_badge' | 'holiday_rep_boost') => {
    if (!profile) return;
    setGiftBusyId(giftId);
    setGiftError('');
    setGiftMessage('');
    try {
      const res = await apiFetch<{
        gifts: ChristmasGiftSummary;
        earnedRep: number;
        newReputation: number;
      }>('/api/seasonal/christmas-gifts/claim', {
        method: 'POST',
        body: JSON.stringify({ giftId }),
      });
      setGiftSummary(res.gifts);
      const refreshed = await apiFetch<{ user: typeof profile }>('/api/auth/me').catch(() => null);
      if (refreshed?.user) {
        setProfile(refreshed.user);
      } else {
        setProfile({ ...profile, reputation: res.newReputation });
      }
      setGiftMessage(
        giftId === 'holiday_badge'
          ? 'Unwrapped Winter Cheer 2026 badge on your profile!'
          : `Unwrapped +${res.earnedRep} Holiday Reputation!`,
      );
    } catch (err: any) {
      setGiftError(err?.message || 'Unable to unwrap holiday gift right now.');
    } finally {
      setGiftBusyId(null);
    }
  };

  const handleSendHolidayCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !cardRecipient.trim() || !cardNote.trim()) return;
    setSendingCard(true);
    setGiftError('');
    setGiftMessage('');
    try {
      const res = await apiFetch<{ gifts: ChristmasGiftSummary; recipientUsername: string }>(
        '/api/seasonal/christmas-gifts/send-card',
        {
          method: 'POST',
          body: JSON.stringify({
            recipientUsername: cardRecipient.trim(),
            message: cardNote.trim(),
            cardTheme,
          }),
        },
      );
      setGiftSummary(res.gifts);
      setCardRecipient('');
      setCardNote('');
      setCardOpen(false);
      const refreshed = await apiFetch<{ user: typeof profile }>('/api/auth/me').catch(() => null);
      if (refreshed?.user) setProfile(refreshed.user);
      setGiftMessage(`Holiday Gift Card delivered to @${res.recipientUsername}!`);
    } catch (err: any) {
      setGiftError(err?.message || 'Unable to send holiday card.');
    } finally {
      setSendingCard(false);
    }
  };

  // Tick every second when New Year or Ramadan live clocks are displayed
  useEffect(() => {
    if (activeSeason !== 'newyear' && activeSeason !== 'ramadan') return;
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, [activeSeason]);

  // New Year Goals State (per targetYear, real user-entered only)
  const countdown = getNewYearCountdown(now);
  const goalsStorageKey = `${NY_GOALS_KEY_PREFIX}${countdown.targetYear}`;
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [goalDraft, setGoalDraft] = useState('');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(goalsStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setGoals(
            parsed
              .filter((g) => g && typeof g.text === 'string')
              .slice(0, 12)
              .map((g) => ({ id: String(g.id), text: g.text, done: Boolean(g.done) })),
          );
          return;
        }
      }
    } catch {
      // Ignore storage error
    }
    setGoals([]);
  }, [goalsStorageKey]);

  const saveGoals = (next: GoalItem[]) => {
    setGoals(next);
    try {
      localStorage.setItem(goalsStorageKey, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const text = goalDraft.trim();
    if (!text) return;
    const next = [...goals, { id: `g_${Date.now()}`, text: text.slice(0, 120), done: false }].slice(0, 12);
    saveGoals(next);
    setGoalDraft('');
  };

  // Ramadan Location + Tasbih State
  const [locationPref, setLocationPref] = useState<{
    cityId: string;
    label: string;
    lat: number;
    lng: number;
  }>(() => {
    try {
      const raw = localStorage.getItem(RAMADAN_CITY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.lat === 'number' && typeof parsed?.lng === 'number') {
          return {
            cityId: String(parsed.cityId || 'custom'),
            label: String(parsed.label || 'Custom Location'),
            lat: parsed.lat,
            lng: parsed.lng,
          };
        }
      }
    } catch {
      // Ignore
    }
    const def = RAMADAN_PRESET_CITIES[0];
    return { cityId: def.id, label: def.label, lat: def.lat, lng: def.lng };
  });

  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState('');

  const handleCityChange = (cityId: string) => {
    const city = RAMADAN_PRESET_CITIES.find((c) => c.id === cityId);
    if (!city) return;
    const next = { cityId: city.id, label: city.label, lat: city.lat, lng: city.lng };
    setLocationPref(next);
    setGeoError('');
    try {
      localStorage.setItem(RAMADAN_CITY_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const handleUseGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Geolocation is unavailable in this browser.');
      return;
    }
    setGeoBusy(true);
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          cityId: 'gps',
          label: `GPS (${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)})`,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setLocationPref(next);
        setGeoBusy(false);
        try {
          localStorage.setItem(RAMADAN_CITY_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
      },
      () => {
        setGeoBusy(false);
        setGeoError('Location permission denied. Pick a city below.');
      },
      { timeout: 6000 },
    );
  };

  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  const tasbihStorageKey = `${TASBIH_KEY_PREFIX}${todayKey}`;

  const [activeDhikr, setActiveDhikr] = useState<DhikrPhrase>('SubhanAllah');
  const [tasbihCounts, setTasbihCounts] = useState<Record<DhikrPhrase, number>>(() => {
    try {
      const raw = localStorage.getItem(tasbihStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          SubhanAllah: Math.max(0, Number(parsed?.SubhanAllah || 0)),
          Alhamdulillah: Math.max(0, Number(parsed?.Alhamdulillah || 0)),
          'Allahu Akbar': Math.max(0, Number(parsed?.['Allahu Akbar'] || 0)),
        };
      }
    } catch {
      // Ignore
    }
    return { SubhanAllah: 0, Alhamdulillah: 0, 'Allahu Akbar': 0 };
  });

  const updateTasbih = (phrase: DhikrPhrase, nextVal: number) => {
    const next = { ...tasbihCounts, [phrase]: Math.max(0, nextVal) };
    setTasbihCounts(next);
    try {
      localStorage.setItem(tasbihStorageKey, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const hijri = getHijriDateInfo(now);
  const prayerSchedule =
    activeSeason === 'ramadan'
      ? computeSuhoorIftarSchedule(locationPref.lat, locationPref.lng, now)
      : null;

  const formatClock = (dt: Date) =>
    dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const containerBorder =
    activeSeason === 'newyear'
      ? 'border-amber-200/90 dark:border-amber-800/60'
      : activeSeason === 'ramadan'
        ? 'border-amber-200/90 dark:border-emerald-800/60'
        : activeSeason === 'christmas'
          ? 'border-emerald-200/80 dark:border-emerald-900/50'
          : 'border-slate-200 dark:border-slate-800';

  return (
    <section className={`space-y-3 rounded-xl border ${containerBorder} bg-white p-4 dark:bg-[#0d1420]`}>
      {/* Header + Quick Mode Selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <SeasonalAccentIcon season={activeSeason} className="h-4 w-4 shrink-0" />
          <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            {activeSeason === 'newyear'
              ? `New Year ${countdown.targetYear}`
              : activeSeason === 'ramadan'
                ? 'Ramadan Companion'
                : activeSeason === 'christmas'
                  ? 'Holiday Season'
                  : 'Seasonal Events'}
          </h3>
        </div>

        <Select
          value={seasonalOverride}
          onChange={(e) => setSeasonalOverride(e.target.value as any)}
          aria-label="Seasonal theme mode"
          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <option value="auto">Auto (Calendar)</option>
          <option value="newyear">New Year</option>
          <option value="ramadan">Ramadan</option>
          <option value="christmas">Christmas</option>
          <option value="none">Standard</option>
        </Select>
      </div>

      {/* NEW YEAR VIEW */}
      {activeSeason === 'newyear' && (
        <div className="space-y-3">
          {countdown.isNewYearWeek ? (
            <div className="rounded-lg bg-amber-50/80 p-3 dark:bg-amber-950/25">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                  Happy New Year {countdown.targetYear}
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  Day {countdown.dayOfYear}/{countdown.totalDaysInYear}
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-900/50">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all"
                  style={{ width: `${Math.max(2, countdown.yearProgressPercent)}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Countdown to Jan 1, {countdown.targetYear}
              </p>
              <div className="mt-2 grid grid-cols-4 gap-1.5 text-center">
                {[
                  { label: 'Days', val: countdown.days },
                  { label: 'Hrs', val: countdown.hours },
                  { label: 'Min', val: countdown.minutes },
                  { label: 'Sec', val: countdown.seconds },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    className="rounded-md border border-slate-200 bg-white py-1.5 dark:border-slate-800 dark:bg-[#0d1420]"
                  >
                    <p className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {String(unit.val).padStart(2, '0')}
                    </p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {unit.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* User-Entered New Year Goals */}
          <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {countdown.targetYear} Creator &amp; Reading Goals
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {goals.filter((g) => g.done).length}/{goals.length}
              </span>
            </div>

            <form onSubmit={handleAddGoal} className="flex gap-1.5">
              <input
                type="text"
                maxLength={120}
                value={goalDraft}
                onChange={(e) => setGoalDraft(e.target.value)}
                placeholder="Add a personal goal..."
                className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={!goalDraft.trim()}
                aria-label="Add goal"
                className="inline-flex items-center justify-center rounded-md bg-amber-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-45 whitespace-nowrap shrink-0 dark:bg-amber-500 dark:hover:bg-amber-600"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </form>

            {goals.length === 0 ? (
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Add your own coding, manga publishing, or reading targets for {countdown.targetYear}.
              </p>
            ) : (
              <ul className="space-y-1">
                {goals.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2.5 py-1.5 text-xs dark:bg-slate-900/60"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        saveGoals(goals.map((item) => (item.id === g.id ? { ...item, done: !item.done } : item)))
                      }
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          g.done
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {g.done && <Check className="h-3 w-3 stroke-[2.5]" />}
                      </span>
                      <span
                        className={`truncate ${
                          g.done
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {g.text}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => saveGoals(goals.filter((item) => item.id !== g.id))}
                      aria-label="Remove goal"
                      className="text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={() =>
                navigate('/submit', {
                  state: {
                    prefill: {
                      postType: 'text',
                      division: 'general',
                      title: `My ${countdown.targetYear} Aqua Goals`,
                      flair: `New Year ${countdown.targetYear}`,
                      body:
                        goals.length > 0
                          ? `Here are my creative & reading milestones for ${countdown.targetYear}:\n\n${goals
                              .map((g) => `- [${g.done ? 'x' : ' '}] ${g.text}`)
                              .join('\n')}`
                          : `Sharing my creative and reading goals for ${countdown.targetYear}:`,
                    },
                  },
                })
              }
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Share New Year Goal Post
            </button>
          </div>
        </div>
      )}

      {/* RAMADAN VIEW */}
      {activeSeason === 'ramadan' && (
        <div className="space-y-3">
          {/* Hijri Progress */}
          <div className="rounded-lg bg-emerald-50/70 p-3 dark:bg-emerald-950/25">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                {hijri.isRamadan ? `Ramadan Day ${hijri.hijriDay} of 30` : hijri.label}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400">
                {hijri.hijriYear} AH
              </span>
            </div>
            {hijri.isRamadan && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-emerald-200/70 dark:bg-emerald-900/50">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-400"
                  style={{ width: `${Math.min(100, Math.round((hijri.hijriDay / 30) * 100))}%` }}
                />
              </div>
            )}
          </div>

          {/* Real Astronomical Suhoor & Iftar Calculator */}
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex items-center justify-between gap-2">
              <Select
                value={locationPref.cityId}
                onChange={(e) => handleCityChange(e.target.value)}
                aria-label="Select city for Suhoor and Iftar solar times"
                className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
              >
                {locationPref.cityId === 'gps' && (
                  <option value="gps">{locationPref.label}</option>
                )}
                {RAMADAN_PRESET_CITIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
              <button
                type="button"
                onClick={handleUseGps}
                disabled={geoBusy}
                title="Compute times from your exact GPS coordinates"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Compass className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                {geoBusy ? 'Locating...' : 'GPS'}
              </button>
            </div>
            {geoError && <p className="text-[11px] text-amber-700 dark:text-amber-400">{geoError}</p>}

            {prayerSchedule ? (
              <>
                <div className="flex items-center justify-between rounded-md bg-white px-2.5 py-2 dark:bg-[#0d1420]">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                    <Clock className="h-3.5 w-3.5 text-amber-500" />
                    Next: {prayerSchedule.nextMilestoneLabel}
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {prayerSchedule.countdownText}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-md bg-white px-2.5 py-1.5 dark:bg-[#0d1420]">
                    <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <MoonStar className="h-3 w-3 text-indigo-500" /> Suhoor Ends
                    </p>
                    <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatClock(prayerSchedule.suhoorEndsAt)}
                    </p>
                  </div>
                  <div className="rounded-md bg-white px-2.5 py-1.5 dark:bg-[#0d1420]">
                    <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <Sun className="h-3 w-3 text-amber-500" /> Iftar (Maghrib)
                    </p>
                    <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatClock(prayerSchedule.iftarAt)}
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Select a mid-latitude city to calculate solar Suhoor &amp; Iftar times.
              </p>
            )}
          </div>

          {/* Interactive Daily Tasbih / Dhikr Counter */}
          <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">Daily Tasbih</span>
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                Cycle {tasbihCounts[activeDhikr] % 33}/33 · {tasbihCounts[activeDhikr]} today
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {DHIKR_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => setActiveDhikr(phrase)}
                  className={`truncate rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors ${
                    activeDhikr === phrase
                      ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {phrase}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => updateTasbih(activeDhikr, tasbihCounts[activeDhikr] + 1)}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-600 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-700 active:scale-[0.99] dark:bg-amber-500 dark:hover:bg-amber-600"
              >
                <span>{activeDhikr}</span>
                <span className="font-mono font-bold tabular-nums">+1</span>
              </button>
              <button
                type="button"
                onClick={() => updateTasbih(activeDhikr, 0)}
                aria-label="Reset current counter"
                title="Reset count"
                className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              navigate('/submit', {
                state: {
                  prefill: {
                    postType: 'text',
                    division: 'general',
                    title: 'Ramadan Reflection',
                    flair: 'Ramadan',
                    body: `Ramadan Mubarak everyone! Sharing a quiet reflection from ${
                      hijri.isRamadan ? `Day ${hijri.hijriDay}` : 'this blessed season'
                    }:\n\n`,
                  },
                },
              })
            }
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300"
          >
            <MoonStar className="h-3.5 w-3.5" />
            Share Ramadan Reflection
          </button>
        </div>
      )}

      {/* CHRISTMAS GIFTS & SEASONAL SWITCHER */}
      {activeSeason === 'christmas' && (
        <div className="space-y-3">
          <div className="space-y-2 rounded-lg border border-red-200/80 bg-gradient-to-br from-red-50/70 via-white to-emerald-50/60 p-3 dark:border-red-900/40 dark:from-red-950/25 dark:via-[#0d1420] dark:to-emerald-950/20">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
                <Gift className="h-3.5 w-3.5" />
                Holiday Gift Crate 2026
              </span>
              {giftSummary && (
                <span className="font-mono text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400">
                  {Math.min(3, giftSummary.claimedGiftIds.length)} / 3 unwrapped
                </span>
              )}
            </div>

            {giftMessage && (
              <p className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                {giftMessage}
              </p>
            )}
            {giftError && (
              <p className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {giftError}
              </p>
            )}

            {!profile ? (
              <div className="space-y-2 pt-0.5">
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  Sign in to unwrap your seasonal achievement badge, holiday reputation bonus, and send festive gift cards to friends.
                </p>
                <button
                  type="button"
                  onClick={loginWithGoogle}
                  className="w-full rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600"
                >
                  Sign In to Unwrap Gifts
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {(() => {
                  const claimed = new Set(giftSummary?.claimedGiftIds || []);
                  const badgeClaimed = claimed.has('holiday_badge');
                  const repClaimed = claimed.has('holiday_rep_boost');
                  const cardClaimed = claimed.has('holiday_card_sent');

                  return (
                    <>
                      <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-[#0d1420]">
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <Award className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                            <span className="truncate">Winter Cheer Crest</span>
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            2026 Holiday achievement badge
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={badgeClaimed || giftBusyId === 'holiday_badge'}
                          onClick={() => void handleUnwrapGift('holiday_badge')}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                            badgeClaimed
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                              : 'bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 dark:bg-red-500'
                          }`}
                        >
                          {badgeClaimed
                            ? 'Claimed'
                            : giftBusyId === 'holiday_badge'
                              ? 'Opening...'
                              : 'Unwrap'}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-[#0d1420]">
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            <span className="truncate">Festive Spirit Boost</span>
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            +12 seasonal reputation gift
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={repClaimed || giftBusyId === 'holiday_rep_boost'}
                          onClick={() => void handleUnwrapGift('holiday_rep_boost')}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                            repClaimed
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                              : 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500'
                          }`}
                        >
                          {repClaimed
                            ? '+12 Claimed'
                            : giftBusyId === 'holiday_rep_boost'
                              ? 'Opening...'
                              : 'Claim +12'}
                        </button>
                      </div>

                      <div className="rounded-md border border-slate-200/80 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-[#0d1420]">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                              <Send className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                              <span className="truncate">Send Holiday Card</span>
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {cardClaimed
                                ? `Sent ${giftSummary?.giftsSentCount || 1} card(s) · Secret Santa unlocked`
                                : 'Gift a greeting & unlock Secret Santa badge'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setCardOpen((v) => !v)}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {cardOpen ? 'Close' : 'Send Card'}
                          </button>
                        </div>

                        {cardOpen && (
                          <form onSubmit={handleSendHolidayCard} className="mt-2.5 space-y-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  ['snowfall', 'Snowfall'],
                                  ['starlight', 'Starlight'],
                                  ['cocoa', 'Cocoa'],
                                ] as const
                              ).map(([val, label]) => (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => setCardTheme(val)}
                                  className={`rounded py-1 text-[11px] font-medium transition-colors ${
                                    cardTheme === val
                                      ? 'bg-red-600 text-white dark:bg-red-500'
                                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                            <input
                              type="text"
                              required
                              value={cardRecipient}
                              onChange={(e) => setCardRecipient(e.target.value)}
                              placeholder="Recipient @username"
                              className="w-full rounded-md border border-slate-200 bg-[#f6f8fb] px-2.5 py-1.5 text-xs text-slate-900 focus:border-red-400 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                            />
                            <textarea
                              rows={2}
                              required
                              maxLength={220}
                              value={cardNote}
                              onChange={(e) => setCardNote(e.target.value)}
                              placeholder="Write a warm holiday message..."
                              className="w-full resize-none rounded-md border border-slate-200 bg-[#f6f8fb] px-2.5 py-1.5 text-xs text-slate-900 focus:border-red-400 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                            />
                            <button
                              type="submit"
                              disabled={sendingCard || !cardRecipient.trim() || cardNote.trim().length < 3}
                              className="w-full rounded-md bg-red-600 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 dark:bg-red-500"
                            >
                              {sendingCard ? 'Sending Card...' : 'Deliver Holiday Gift Card'}
                            </button>
                          </form>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            UI shifts automatically to New Year on Dec 31 and Ramadan on Hijri Month 9:
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSeasonalOverride('newyear')}
              className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300"
            >
              Preview New Year
            </button>
            <button
              type="button"
              onClick={() => setSeasonalOverride('ramadan')}
              className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300"
            >
              Preview Ramadan
            </button>
          </div>
        </div>
      )}

      {activeSeason === 'none' && (
        <div className="space-y-2.5">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Auto-decorations activate for Christmas (Dec 15–30), New Year (Dec 31–Jan 7), and Ramadan (Hijri Month 9).
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSeasonalOverride('newyear')}
              className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300"
            >
              Preview New Year
            </button>
            <button
              type="button"
              onClick={() => setSeasonalOverride('ramadan')}
              className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300"
            >
              Preview Ramadan
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
