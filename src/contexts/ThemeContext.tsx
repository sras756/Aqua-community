import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  resolveSeasonalEvent,
  type SeasonalEvent,
  type SeasonalOverride,
} from '../shared/seasonalEvents';

type Theme = 'light' | 'dark';

const SEASON_OVERRIDE_CYCLE: SeasonalOverride[] = ['auto', 'newyear', 'ramadan', 'christmas', 'none'];

interface ThemeContextValue {
  theme: Theme;
  setTheme: (next: Theme) => void;
  toggleTheme: () => void;
  snowEnabled: boolean;
  toggleSnow: () => void;
  effectsEnabled: boolean;
  toggleEffects: () => void;
  seasonalOverride: SeasonalOverride;
  setSeasonalOverride: (next: SeasonalOverride) => void;
  cycleSeasonalOverride: () => void;
  activeSeason: SeasonalEvent;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => {},
  toggleTheme: () => {},
  snowEnabled: true,
  toggleSnow: () => {},
  effectsEnabled: true,
  toggleEffects: () => {},
  seasonalOverride: 'auto',
  setSeasonalOverride: () => {},
  cycleSeasonalOverride: () => {},
  activeSeason: 'christmas',
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('aqua_theme');
        if (saved === 'dark' || saved === 'light') return saved;
        if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
          return 'dark';
        }
      } catch {
        // Ignore storage read restrictions
      }
    }
    return 'light';
  });

  const [effectsEnabled, setEffectsEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('aqua_xmas_snow');
        if (saved === 'false') return false;
      } catch {
        // Ignore storage read restrictions
      }
    }
    return true;
  });

  const [seasonalOverride, setSeasonalOverrideState] = useState<SeasonalOverride>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('aqua_season_override');
        if (
          saved === 'auto' ||
          saved === 'christmas' ||
          saved === 'newyear' ||
          saved === 'ramadan' ||
          saved === 'none'
        ) {
          return saved;
        }
      } catch {
        // Ignore storage restrictions
      }
    }
    return 'auto';
  });

  // Periodic minute tick so Auto mode transitions automatically at midnight on Dec 31 / Jan 1 / Ramadan
  const [calendarTick, setCalendarTick] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setCalendarTick(Date.now());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const activeSeason = resolveSeasonalEvent(seasonalOverride, new Date(calendarTick));

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.colorScheme = theme;
    try {
      localStorage.setItem('aqua_theme', theme);
    } catch {
      // Ignore storage write restrictions
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.season = activeSeason;
  }, [activeSeason]);

  useEffect(() => {
    try {
      localStorage.setItem('aqua_xmas_snow', String(effectsEnabled));
    } catch {
      // Ignore storage write restrictions
    }
  }, [effectsEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem('aqua_season_override', seasonalOverride);
    } catch {
      // Ignore storage write restrictions
    }
  }, [seasonalOverride]);

  const setTheme = (next: Theme) => setThemeState(next);
  const toggleTheme = () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  const toggleEffects = () => setEffectsEnabled((prev) => !prev);
  const setSeasonalOverride = (next: SeasonalOverride) => setSeasonalOverrideState(next);
  const cycleSeasonalOverride = () => {
    setSeasonalOverrideState((prev) => {
      const idx = SEASON_OVERRIDE_CYCLE.indexOf(prev);
      return SEASON_OVERRIDE_CYCLE[(idx + 1) % SEASON_OVERRIDE_CYCLE.length];
    });
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
        snowEnabled: effectsEnabled,
        toggleSnow: toggleEffects,
        effectsEnabled,
        toggleEffects,
        seasonalOverride,
        setSeasonalOverride,
        cycleSeasonalOverride,
        activeSeason,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
