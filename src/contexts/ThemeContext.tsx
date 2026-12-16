import React, { createContext, useContext, useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  setTheme: (next: Theme) => void;
  toggleTheme: () => void;
  snowEnabled: boolean;
  toggleSnow: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => {},
  toggleTheme: () => {},
  snowEnabled: true,
  toggleSnow: () => {},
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

  const [snowEnabled, setSnowEnabled] = useState<boolean>(() => {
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
    try {
      localStorage.setItem('aqua_xmas_snow', String(snowEnabled));
    } catch {
      // Ignore storage write restrictions
    }
  }, [snowEnabled]);

  const setTheme = (next: Theme) => setThemeState(next);
  const toggleTheme = () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  const toggleSnow = () => setSnowEnabled((prev) => !prev);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme, snowEnabled, toggleSnow }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
