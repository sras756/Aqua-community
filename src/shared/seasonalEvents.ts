export type SeasonalEvent = 'christmas' | 'newyear' | 'ramadan' | 'none';
export type SeasonalOverride = 'auto' | SeasonalEvent;

export interface HijriDateInfo {
  hijriYear: number;
  hijriMonth: number;
  hijriDay: number;
  isRamadan: boolean;
  label: string;
}

export interface CityCoordinate {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export const RAMADAN_PRESET_CITIES: CityCoordinate[] = [
  { id: 'lahore', label: 'Lahore, PK', lat: 31.5204, lng: 74.3587 },
  { id: 'karachi', label: 'Karachi, PK', lat: 24.8607, lng: 67.0011 },
  { id: 'islamabad', label: 'Islamabad, PK', lat: 33.6844, lng: 73.0479 },
  { id: 'makkah', label: 'Makkah, SA', lat: 21.3891, lng: 39.8579 },
  { id: 'madinah', label: 'Madinah, SA', lat: 24.5247, lng: 39.5692 },
  { id: 'dubai', label: 'Dubai, AE', lat: 25.2048, lng: 55.2708 },
  { id: 'istanbul', label: 'Istanbul, TR', lat: 41.0082, lng: 28.9784 },
  { id: 'cairo', label: 'Cairo, EG', lat: 30.0444, lng: 31.2357 },
  { id: 'jakarta', label: 'Jakarta, ID', lat: -6.2088, lng: 106.8456 },
  { id: 'kuala_lumpur', label: 'Kuala Lumpur, MY', lat: 3.139, lng: 101.6869 },
  { id: 'london', label: 'London, UK', lat: 51.5074, lng: -0.1278 },
  { id: 'new_york', label: 'New York, US', lat: 40.7128, lng: -74.006 },
  { id: 'toronto', label: 'Toronto, CA', lat: 43.6532, lng: -79.3832 },
  { id: 'tokyo', label: 'Tokyo, JP', lat: 35.6762, lng: 139.6503 },
];

// Fallback approximate Ramadan Gregorian windows (UTC YYYY-MM-DD) for runtimes lacking ICU Islamic calendar
const RAMADAN_FALLBACK_WINDOWS: Array<{ start: string; end: string; hijriYear: number }> = [
  { start: '2026-02-18', end: '2026-03-19', hijriYear: 1447 },
  { start: '2027-02-08', end: '2027-03-09', hijriYear: 1448 },
  { start: '2028-01-28', end: '2028-02-26', hijriYear: 1449 },
  { start: '2029-01-16', end: '2029-02-14', hijriYear: 1450 },
  { start: '2030-01-06', end: '2030-02-04', hijriYear: 1451 },
  { start: '2030-12-26', end: '2031-01-24', hijriYear: 1452 },
  { start: '2031-12-15', end: '2032-01-13', hijriYear: 1453 },
];

const HIJRI_MONTH_NAMES = [
  'Muharram',
  'Safar',
  'Rabi al-Awwal',
  'Rabi al-Thani',
  'Jumada al-Awwal',
  'Jumada al-Thani',
  'Rajab',
  'Shaban',
  'Ramadan',
  'Shawwal',
  'Dhul Qadah',
  'Dhul Hijjah',
];

export function getHijriDateInfo(date: Date = new Date()): HijriDateInfo {
  const locales = ['en-US-u-ca-islamic-umalqura', 'en-US-u-ca-islamic-civil', 'en-US-u-ca-islamic'];
  for (const locale of locales) {
    try {
      const fmt = new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
      });
      const parts = fmt.formatToParts(date);
      const y = Number(parts.find((p) => p.type === 'year')?.value || 0);
      const m = Number(parts.find((p) => p.type === 'month')?.value || 0);
      const d = Number(parts.find((p) => p.type === 'day')?.value || 0);
      if (y > 1300 && m >= 1 && m <= 12 && d >= 1 && d <= 30) {
        const monthName = HIJRI_MONTH_NAMES[m - 1] || `Month ${m}`;
        return {
          hijriYear: y,
          hijriMonth: m,
          hijriDay: d,
          isRamadan: m === 9,
          label: `${monthName} ${d}, ${y} AH`,
        };
      }
    } catch {
      // Try next calendar locale
    }
  }

  // Fallback check via lookup table
  const localIso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;
  for (const win of RAMADAN_FALLBACK_WINDOWS) {
    if (localIso >= win.start && localIso <= win.end) {
      const startDate = new Date(`${win.start}T00:00:00`);
      const curDate = new Date(`${localIso}T00:00:00`);
      const dayNum = Math.min(30, Math.max(1, Math.round((curDate.getTime() - startDate.getTime()) / 86400000) + 1));
      return {
        hijriYear: win.hijriYear,
        hijriMonth: 9,
        hijriDay: dayNum,
        isRamadan: true,
        label: `Ramadan ${dayNum}, ${win.hijriYear} AH`,
      };
    }
  }

  return {
    hijriYear: 1448,
    hijriMonth: 1,
    hijriDay: 1,
    isRamadan: false,
    label: 'Islamic Lunar Calendar',
  };
}

export function getAutoSeasonalEvent(date: Date = new Date()): SeasonalEvent {
  const month = date.getMonth() + 1; // 1-12
  const day = date.getDate();

  // New Year automatic window: Dec 31 through Jan 7
  if ((month === 12 && day >= 31) || (month === 1 && day <= 7)) {
    return 'newyear';
  }

  // Ramadan (Hijri Month 9, automatic lunar calendar detection)
  const hijri = getHijriDateInfo(date);
  if (hijri.isRamadan) {
    return 'ramadan';
  }

  // Christmas / Winter Holiday window: Dec 15 through Dec 30
  if (month === 12 && day >= 15 && day <= 30) {
    return 'christmas';
  }

  return 'none';
}

export function resolveSeasonalEvent(override: SeasonalOverride, date: Date = new Date()): SeasonalEvent {
  if (override === 'auto') {
    return getAutoSeasonalEvent(date);
  }
  return override;
}

export function getSeasonalEventLabel(event: SeasonalEvent): string {
  if (event === 'christmas') return 'Christmas';
  if (event === 'newyear') return 'New Year';
  if (event === 'ramadan') return 'Ramadan';
  return 'Standard';
}

export interface SeasonalThemeMeta {
  event: SeasonalEvent;
  badge: string;
  greeting: string;
  heroTitle: string;
  subtitle: string;
  accentTextClass: string;
  borderClass: string;
  primaryButtonClass: string;
}

export function getSeasonalThemeMeta(event: SeasonalEvent, date: Date = new Date()): SeasonalThemeMeta {
  const yr = date.getFullYear();
  if (event === 'newyear') {
    const targetYear = date.getMonth() === 11 && date.getDate() >= 25 ? yr + 1 : yr;
    return {
      event,
      badge: `New Year ${targetYear} Edition`,
      greeting: date.getMonth() === 0 ? `Happy New Year ${yr}` : `New Year ${targetYear} Countdown`,
      heroTitle: `New chapters, fresh goals, and shipped builds in ${targetYear}`,
      subtitle: 'Track your creative resolutions, publish new manga arcs, and collaborate in real time.',
      accentTextClass: 'text-amber-700 dark:text-amber-300',
      borderClass: 'border-amber-300/80 dark:border-amber-800/60',
      primaryButtonClass: 'bg-amber-600 hover:bg-amber-700 dark:bg-amber-500 dark:hover:bg-amber-600',
    };
  }
  if (event === 'ramadan') {
    return {
      event,
      badge: 'Ramadan Mubarak Edition',
      greeting: 'Ramadan Mubarak',
      heroTitle: 'Stories, reflections, and late-night creative craft during Ramadan',
      subtitle: 'Track daily Suhoor & Iftar windows, keep your Dhikr streak, and share thoughtful community posts.',
      accentTextClass: 'text-amber-700 dark:text-amber-300',
      borderClass: 'border-amber-300/80 dark:border-emerald-800/60',
      primaryButtonClass: 'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500',
    };
  }
  if (event === 'christmas') {
    return {
      event,
      badge: 'Winter Holiday Edition',
      greeting: 'Happy Holidays',
      heroTitle: 'Discussions, manga drops, and shipped builds in one workspace',
      subtitle: 'Join anime and drama threads, publish or read manga series, inspect developer showcase builds, and curate public collections.',
      accentTextClass: 'text-emerald-700 dark:text-emerald-400',
      borderClass: 'border-emerald-200/80 dark:border-emerald-900/50',
      primaryButtonClass: 'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500',
    };
  }
  return {
    event: 'none',
    badge: 'Creator Workspace',
    greeting: 'Welcome back',
    heroTitle: 'Discussions, manga drops, and shipped builds in one workspace',
    subtitle: 'Join anime and drama threads, publish or read manga series, inspect developer showcase builds, and curate public collections.',
    accentTextClass: 'text-sky-700 dark:text-sky-400',
    borderClass: 'border-slate-200 dark:border-slate-800',
    primaryButtonClass: 'bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600',
  };
}

export interface NewYearCountdownInfo {
  targetYear: number;
  isNewYearWeek: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  dayOfYear: number;
  totalDaysInYear: number;
  yearProgressPercent: number;
}

export function getNewYearCountdown(now: Date = new Date()): NewYearCountdownInfo {
  const yr = now.getFullYear();
  const isNewYearWeek = now.getMonth() === 0 && now.getDate() <= 7;
  const targetYear = isNewYearWeek ? yr : yr + 1;
  const target = new Date(targetYear, 0, 1, 0, 0, 0, 0);
  const diffMs = Math.max(0, target.getTime() - now.getTime());

  const totalSecs = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSecs / 86400);
  const hours = Math.floor((totalSecs % 86400) / 3600);
  const minutes = Math.floor((totalSecs % 3600) / 60);
  const seconds = totalSecs % 60;

  const yearStart = new Date(yr, 0, 1, 0, 0, 0, 0);
  const nextYearStart = new Date(yr + 1, 0, 1, 0, 0, 0, 0);
  const dayOfYear = Math.max(1, Math.floor((now.getTime() - yearStart.getTime()) / 86400000) + 1);
  const totalDaysInYear = Math.round((nextYearStart.getTime() - yearStart.getTime()) / 86400000);
  const yearProgressPercent = Math.min(100, Math.max(0, Math.round((dayOfYear / totalDaysInYear) * 100)));

  return {
    targetYear,
    isNewYearWeek,
    days,
    hours,
    minutes,
    seconds,
    dayOfYear,
    totalDaysInYear,
    yearProgressPercent,
  };
}

export interface SuhoorIftarSchedule {
  suhoorEndsAt: Date;
  sunriseAt: Date;
  iftarAt: Date;
  nextMilestoneLabel: 'Suhoor Ends' | 'Iftar Time';
  nextMilestoneAt: Date;
  countdownText: string;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}
function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Pure astronomical NOAA solar calculation for Fajr (Suhoor cutoff at -18 deg depression),
 * Sunrise, and Sunset (Iftar at -0.833 deg atmospheric refraction) for any lat/lng and date.
 */
function calcSolarTimeForDay(baseDate: Date, lat: number, lng: number): {
  suhoor: Date | null;
  sunrise: Date | null;
  iftar: Date | null;
} {
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth();
  const day = baseDate.getDate();

  const startOfYear = new Date(year, 0, 0);
  const diff = new Date(year, month, day).getTime() - startOfYear.getTime();
  const dayOfYear = Math.floor(diff / 86400000);

  // Fractional year (radians) at solar noon approximation
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (12 - lng / 15) / 24);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const solarTimeForZenith = (zenithDeg: number, isMorning: boolean): Date | null => {
    const latRad = toRad(lat);
    const cosH =
      Math.cos(toRad(zenithDeg)) / (Math.cos(latRad) * Math.cos(decl)) -
      Math.tan(latRad) * Math.tan(decl);
    if (cosH < -1 || cosH > 1) return null;
    const haDeg = toDeg(Math.acos(cosH));
    const offsetDeg = isMorning ? -haDeg : haDeg;
    const utcMinutes = 720 - 4 * (lng + offsetDeg) - eqTime;
    const utcMidnightMs = Date.UTC(year, month, day, 0, 0, 0, 0);
    return new Date(utcMidnightMs + utcMinutes * 60000);
  };

  return {
    suhoor: solarTimeForZenith(108.0, true), // 18 deg below horizon (standard Muslim World League Fajr)
    sunrise: solarTimeForZenith(90.833, true),
    iftar: solarTimeForZenith(90.833, false),
  };
}

function formatCountdownMs(ms: number): string {
  const totalSecs = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeSuhoorIftarSchedule(
  lat: number,
  lng: number,
  now: Date = new Date(),
): SuhoorIftarSchedule | null {
  const today = calcSolarTimeForDay(now, lat, lng);
  if (!today.suhoor || !today.sunrise || !today.iftar) return null;

  let nextMilestoneLabel: 'Suhoor Ends' | 'Iftar Time' = 'Iftar Time';
  let nextMilestoneAt = today.iftar;

  if (now.getTime() < today.suhoor.getTime()) {
    nextMilestoneLabel = 'Suhoor Ends';
    nextMilestoneAt = today.suhoor;
  } else if (now.getTime() < today.iftar.getTime()) {
    nextMilestoneLabel = 'Iftar Time';
    nextMilestoneAt = today.iftar;
  } else {
    const tomorrowDate = new Date(now.getTime() + 86400000);
    const tomorrow = calcSolarTimeForDay(tomorrowDate, lat, lng);
    nextMilestoneLabel = 'Suhoor Ends';
    nextMilestoneAt = tomorrow.suhoor || new Date(today.suhoor.getTime() + 86400000);
  }

  return {
    suhoorEndsAt: today.suhoor,
    sunriseAt: today.sunrise,
    iftarAt: today.iftar,
    nextMilestoneLabel,
    nextMilestoneAt,
    countdownText: formatCountdownMs(nextMilestoneAt.getTime() - now.getTime()),
  };
}
