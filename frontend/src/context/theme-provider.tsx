import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { STORAGE_KEY } from '@/config/env';
import {
  CUSTOM_PALETTE, DEFAULT_PALETTE, derivePalette, findPreset, parseSeeds, type DerivedPalette, type PaletteSeeds,
} from '@/utils/theme-palette';

export type Theme = 'light' | 'dark' | 'system';

export interface CustomPalette {
  name: string;
  seeds: PaletteSeeds;
}

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string | null) => {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
  }
};

const readTheme = (): Theme => {
  const v = read(STORAGE_KEY.theme);
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
};

const readCustom = (): CustomPalette | null => {
  try {
    const o = JSON.parse(read(STORAGE_KEY.paletteCustom) ?? 'null') as { name?: unknown; seeds?: unknown } | null;
    const seeds = parseSeeds(o?.seeds);
    return seeds ? { name: typeof o?.name === 'string' ? o.name.slice(0, 60) : 'Tự chỉnh', seeds } : null;
  } catch {
    return null;
  }
};

const readPalette = (custom: CustomPalette | null): string => {
  const v = read(STORAGE_KEY.palette) ?? DEFAULT_PALETTE;
  if (v === CUSTOM_PALETTE) return custom ? v : DEFAULT_PALETTE;
  return findPreset(v) ? v : DEFAULT_PALETTE;
};

const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

function apply(theme: Theme, palette: DerivedPalette | null) {
  const dark = theme === 'dark' || (theme === 'system' && systemDark());
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  for (const k of Array.from(root.style).filter((x) => x.startsWith('--'))) root.style.removeProperty(k);
  const vars = palette ? palette[dark ? 'dark' : 'light'] : {};
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  const meta = palette ? palette.meta[dark ? 'dark' : 'light'] : dark ? '#171717' : '#ffffff';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', meta);
}

interface ThemeContextValue {
  theme: Theme;
  setTheme: (t: Theme) => void;
  palette: string;
  setPalette: (id: string) => void;
  custom: CustomPalette | null;
  setCustom: (c: CustomPalette) => void;
  seeds: PaletteSeeds;
  replace: (saved: { theme: Theme; palette: string; custom: CustomPalette | null }) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readTheme);
  const [custom, setCustomState] = useState<CustomPalette | null>(readCustom);
  const [palette, setPaletteState] = useState<string>(() => readPalette(custom));

  const seeds = palette === CUSTOM_PALETTE && custom ? custom.seeds : (findPreset(palette) ?? findPreset(DEFAULT_PALETTE)!).seeds;
  const derived = useMemo(() => (palette === DEFAULT_PALETTE ? null : derivePalette(seeds)), [palette, seeds]);

  useEffect(() => {
    write(STORAGE_KEY.themeVars, derived ? JSON.stringify(derived) : null);
  }, [derived]);

  useEffect(() => {
    apply(theme, derived);
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply('system', derived);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme, derived]);

  const value: ThemeContextValue = {
    theme,
    setTheme: (t) => {
      write(STORAGE_KEY.theme, t);
      setThemeState(t);
    },
    palette,
    setPalette: (id) => {
      const next = id === CUSTOM_PALETTE ? (custom ? id : DEFAULT_PALETTE) : findPreset(id) ? id : DEFAULT_PALETTE;
      write(STORAGE_KEY.palette, next);
      setPaletteState(next);
    },
    custom,
    setCustom: (c) => {
      write(STORAGE_KEY.paletteCustom, JSON.stringify(c));
      write(STORAGE_KEY.palette, CUSTOM_PALETTE);
      setCustomState(c);
      setPaletteState(CUSTOM_PALETTE);
    },
    seeds,
    replace: ({ theme: t, palette: p, custom: c }) => {
      const mode: Theme = t === 'light' || t === 'dark' || t === 'system' ? t : 'system';
      const next = p === CUSTOM_PALETTE ? (c ? p : DEFAULT_PALETTE) : findPreset(p) ? p : DEFAULT_PALETTE;
      write(STORAGE_KEY.theme, mode);
      write(STORAGE_KEY.paletteCustom, c ? JSON.stringify(c) : null);
      write(STORAGE_KEY.palette, next);
      setThemeState(mode);
      setCustomState(c);
      setPaletteState(next);
    },
  };

  return <ThemeContext value={value}>{children}</ThemeContext>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme phải nằm trong <ThemeProvider>');
  return ctx;
}
