import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { STORAGE_KEY } from '@/config/env';
import {
  CUSTOMS_MAX, CUSTOM_PREFIX, DEFAULT_PALETTE, LEGACY_CUSTOM_ID, LEGACY_CUSTOM_PALETTE, cleanPaletteName, derivePalette,
  findCustom, findPreset, newCustomId, parseCustoms, parseSeeds, type CustomPalette, type DerivedPalette, type PaletteSeeds,
} from '@/utils/theme-palette';

export type Theme = 'light' | 'dark' | 'system';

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

const readJson = (key: string): unknown => {
  try {
    return JSON.parse(read(key) ?? 'null');
  } catch {
    return null;
  }
};

const readLegacyCustom = (): CustomPalette[] => {
  const o = readJson(STORAGE_KEY.paletteCustom) as { name?: unknown; seeds?: unknown } | null;
  const seeds = parseSeeds(o?.seeds);
  return seeds ? [{ id: LEGACY_CUSTOM_ID, name: cleanPaletteName(o?.name), seeds }] : [];
};

const readCustoms = (fallback: CustomPalette[] = []): CustomPalette[] => {
  if (read(STORAGE_KEY.paletteCustoms) != null) return parseCustoms(readJson(STORAGE_KEY.paletteCustoms));
  const legacy = readLegacyCustom();
  return legacy.length ? legacy : fallback;
};

const writeCustoms = (customs: CustomPalette[]) => {
  write(STORAGE_KEY.paletteCustoms, JSON.stringify(customs));
  write(STORAGE_KEY.paletteCustom, null);
};

const validPalette = (palette: string, customs: CustomPalette[]) => {
  const id = palette === LEGACY_CUSTOM_PALETTE ? CUSTOM_PREFIX + LEGACY_CUSTOM_ID : palette;
  return findPreset(id) || findCustom(customs, id) ? id : DEFAULT_PALETTE;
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
  customs: CustomPalette[];
  addCustom: (name: string, seeds: PaletteSeeds) => boolean;
  updateCustom: (id: string, patch: Partial<Omit<CustomPalette, 'id'>>) => void;
  removeCustom: (id: string) => void;
  seeds: PaletteSeeds;
  replace: (saved: { theme: Theme; palette: string; customs: CustomPalette[] }) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readTheme);
  const [customs, setCustomsState] = useState<CustomPalette[]>(readCustoms);
  const [palette, setPaletteState] = useState<string>(() => validPalette(read(STORAGE_KEY.palette) ?? DEFAULT_PALETTE, customs));

  const seeds = (findCustom(customs, palette) ?? findPreset(palette) ?? findPreset(DEFAULT_PALETTE)!).seeds;
  const derived = useMemo(() => (palette === DEFAULT_PALETTE ? null : derivePalette(seeds)), [palette, seeds]);

  const selectPalette = (id: string, list: CustomPalette[]) => {
    const next = validPalette(id, list);
    write(STORAGE_KEY.palette, next);
    setPaletteState(next);
  };
  const saveCustoms = (list: CustomPalette[]) => {
    writeCustoms(list);
    setCustomsState(list);
  };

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
    setPalette: (id) => selectPalette(id, customs),
    customs,
    addCustom: (name, s) => {
      const list = readCustoms(customs);
      if (list.length >= CUSTOMS_MAX) {
        setCustomsState(list);
        return false;
      }
      const added = { id: newCustomId(), name: cleanPaletteName(name), seeds: s };
      const next = [...list, added];
      saveCustoms(next);
      selectPalette(CUSTOM_PREFIX + added.id, next);
      return true;
    },
    updateCustom: (id, patch) => {
      saveCustoms(readCustoms(customs).map((c) =>
        c.id === id ? { id, name: cleanPaletteName(patch.name ?? c.name), seeds: patch.seeds ?? c.seeds } : c));
    },
    removeCustom: (id) => {
      const next = readCustoms(customs).filter((c) => c.id !== id);
      saveCustoms(next);
      if (palette === CUSTOM_PREFIX + id) selectPalette(DEFAULT_PALETTE, next);
    },
    seeds,
    replace: ({ theme: t, palette: p, customs: c }) => {
      const mode: Theme = t === 'light' || t === 'dark' || t === 'system' ? t : 'system';
      const list = parseCustoms(c);
      write(STORAGE_KEY.theme, mode);
      setThemeState(mode);
      saveCustoms(list);
      selectPalette(p, list);
    },
  };

  return <ThemeContext value={value}>{children}</ThemeContext>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme phải nằm trong <ThemeProvider>');
  return ctx;
}
