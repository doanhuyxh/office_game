import { HEX_RE, contrast, fitGamut, hexToOklch, oklchCss, oklchToHex, oklchToRgb, type Oklch } from './color';

export interface PaletteSeeds {
  primary: string;
  surface: string;
  tint: number;
  radius: number;
  darkDepth: number;
  darkButton: DarkButton;
}

export const DARK_BUTTONS = ['auto', 'solid'] as const;
export type DarkButton = (typeof DARK_BUTTONS)[number];

export interface PalettePreset {
  id: string;
  label: string;
  seeds: PaletteSeeds;
}

export interface CustomPalette {
  id: string;
  name: string;
  seeds: PaletteSeeds;
}

export const LEGACY_CUSTOM_PALETTE = 'custom';
export const CUSTOM_PREFIX = 'custom:';
export const LEGACY_CUSTOM_ID = 'legacy';
export const CUSTOMS_MAX = 10;
export const PALETTE_NAME_MAX = 60;
const CUSTOM_ID_RE = /^[a-z0-9]{6,16}$/;
export const DEFAULT_PALETTE = 'default';
export const TINT_MAX = 5;
export const RADIUS_MAX = 1.25;
export const RADIUS_STEP = 0.125;
export const DARK_DEPTH_LABELS = ['Như hiện nay', 'Đậm hơn', 'Rất đậm', 'Gần đen'];
export const DARK_DEPTH_MAX = DARK_DEPTH_LABELS.length - 1;

const preset = (id: string, label: string, primary: string, tint = 2, radius = 0.625): PalettePreset => ({
  id,
  label,
  seeds: { primary, surface: primary, tint, radius, darkDepth: 0, darkButton: 'auto' },
});

export const PALETTE_PRESETS: PalettePreset[] = [
  preset(DEFAULT_PALETTE, 'Mặc định', oklchToHex({ l: 0.353, c: 0.087, h: 260.4 }), 0),
  preset('ocean', 'Đại dương', '#0369a1'),
  preset('teal', 'Ngọc lam', '#0f766e'),
  preset('forest', 'Rừng thông', '#15803d'),
  preset('sunset', 'Hoàng hôn', '#c2410c'),
  preset('rose', 'Hoa đào', '#be185d'),
  preset('violet', 'Oải hương', '#6d28d9'),
  preset('amethyst', 'Thạch anh tím', '#7e22ce', 0),
  preset('graphite', 'Than chì', '#3f3f46', 0),
];

export const findPreset = (id: string) => PALETTE_PRESETS.find((p) => p.id === id);

const NEUTRALS = {
  light: {
    background: 1, foreground: 0.145, card: 1, 'card-foreground': 0.145, popover: 1, 'popover-foreground': 0.145,
    secondary: 0.97, 'secondary-foreground': 0.145, muted: 0.97, 'muted-foreground': 0.371, accent: 0.97,
    'accent-foreground': 0.145, border: 0.87, input: 0.709, sidebar: 0.985, 'sidebar-accent': 0.94, 'sidebar-accent-foreground': 0.145,
  },
  dark: {
    background: 0.205, foreground: 0.97, card: 0.239, 'card-foreground': 0.97, popover: 0.269, 'popover-foreground': 0.97,
    secondary: 0.269, 'secondary-foreground': 0.97, muted: 0.269, 'muted-foreground': 0.783, accent: 0.269,
    'accent-foreground': 0.97, border: 0.348, input: 0.439, sidebar: 0.191, 'sidebar-accent': 0.301, 'sidebar-accent-foreground': 1,
  },
} as const;

const DEEPEST_DARK: Partial<Record<keyof typeof NEUTRALS.dark, number>> = {
  background: 0.145, card: 0.205, popover: 0.235, secondary: 0.25, muted: 0.25, accent: 0.25, border: 0.31, input: 0.42,
  sidebar: 0.135, 'sidebar-accent': 0.25,
};

function neutralLightness(mode: 'light' | 'dark', key: string, l: number, depth: number) {
  const deepest = mode === 'dark' ? DEEPEST_DARK[key as keyof typeof DEEPEST_DARK] : undefined;
  return deepest == null ? l : l + (deepest - l) * (depth / DARK_DEPTH_MAX);
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

function onColor(bg: Oklch, darkText: number): Oklch {
  const white = { l: 1, c: 0, h: 0 };
  const black = { l: darkText, c: 0, h: 0 };
  return contrast(bg, white) >= contrast(bg, black) ? white : black;
}

export interface DerivedPalette {
  light: Record<string, string>;
  dark: Record<string, string>;
  meta: { light: string; dark: string };
}

export interface PaletteCheck {
  button: number;
  link: number;
}

function build(seeds: PaletteSeeds) {
  const base = hexToOklch(seeds.primary);
  const hue = hexToOklch(seeds.surface).h;
  const chroma = (seeds.tint / TINT_MAX) * 0.03;

  const lifted = fitGamut({ l: clamp(Math.max(base.l, 0.75), 0.75, 0.86), c: base.c * 0.85, h: base.h });
  const primary = {
    light: fitGamut(base),
    dark: seeds.darkButton === 'solid' ? fitGamut(base) : lifted,
  };
  const ring = { light: fitGamut({ ...base, l: clamp(base.l + 0.15, 0.45, 0.7) }), dark: lifted };
  const fg = { light: onColor(primary.light, 0.145), dark: onColor(primary.dark, 0.205) };

  const modes = (['light', 'dark'] as const).map((mode) => {
    const colors: Record<string, Oklch> = {};
    for (const [k, l] of Object.entries(NEUTRALS[mode])) {
      const near = l >= 0.95;
      const lightness = neutralLightness(mode, k, l, seeds.darkDepth);
      colors[k] = fitGamut({ l: chroma && l === 1 ? 0.995 : lightness, c: chroma * (near ? 0.5 : 1), h: hue });
    }
    colors.primary = primary[mode];
    colors['primary-foreground'] = fg[mode];
    colors.ring = ring[mode];
    return colors;
  });
  return { light: modes[0], dark: modes[1], primary, fg };
}

function toVars(colors: Record<string, Oklch>, radius: number): Record<string, string> {
  const out: Record<string, string> = { '--radius': `${radius}rem` };
  for (const [k, c] of Object.entries(colors)) {
    out[`--${k}`] = oklchCss(c);
    // Safari cũ không có color-mix → thêm kênh rgb riêng.
    out[`--${k}-rgb`] = oklchToRgb(c).join(' ');
  }
  return out;
}

export function derivePalette(seeds: PaletteSeeds): DerivedPalette {
  const p = build(seeds);
  return {
    light: toVars(p.light, seeds.radius),
    dark: toVars(p.dark, seeds.radius),
    meta: { light: oklchToHex(p.light.background), dark: oklchToHex(p.dark.background) },
  };
}

export function checkPalette(seeds: PaletteSeeds): PaletteCheck {
  const p = build(seeds);
  return {
    button: Math.min(contrast(p.primary.light, p.fg.light), contrast(p.primary.dark, p.fg.dark)),
    link: Math.min(contrast(p.primary.light, p.light.background), contrast(p.primary.dark, p.dark.background)),
  };
}

export function parseSeeds(raw: unknown): PaletteSeeds | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const { primary, surface, tint, radius } = o;
  const darkDepth = o.darkDepth ?? 0;
  const darkButton = o.darkButton ?? 'auto';
  if (typeof primary !== 'string' || !HEX_RE.test(primary)) return null;
  if (typeof surface !== 'string' || !HEX_RE.test(surface)) return null;
  if (typeof tint !== 'number' || !Number.isFinite(tint)) return null;
  if (typeof radius !== 'number' || !Number.isFinite(radius)) return null;
  if (typeof darkDepth !== 'number' || !Number.isFinite(darkDepth)) return null;
  if (!DARK_BUTTONS.includes(darkButton as DarkButton)) return null;
  return {
    primary: primary.toLowerCase(),
    surface: surface.toLowerCase(),
    tint: Math.round(clamp(tint, 0, TINT_MAX)),
    radius: Math.round(clamp(radius, 0, RADIUS_MAX) / RADIUS_STEP) * RADIUS_STEP,
    darkDepth: Math.round(clamp(darkDepth, 0, DARK_DEPTH_MAX)),
    darkButton: darkButton as DarkButton,
  };
}

export const cleanPaletteName = (name: unknown, fallback = 'Tự chỉnh') =>
  (typeof name === 'string' ? name.replace(/[\p{Cc}]/gu, '').trim().slice(0, PALETTE_NAME_MAX) : '') || fallback;

export const newCustomId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join('');

export function parseCustoms(raw: unknown): CustomPalette[] {
  const out: CustomPalette[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const o = (item ?? {}) as Record<string, unknown>;
    const seeds = parseSeeds(o.seeds);
    const id = o.id;
    if (!seeds || typeof id !== 'string' || !CUSTOM_ID_RE.test(id) || out.some((c) => c.id === id)) continue;
    out.push({ id, name: cleanPaletteName(o.name), seeds });
    if (out.length === CUSTOMS_MAX) break;
  }
  return out;
}

export const findCustom = (customs: CustomPalette[], palette: string) => customs.find((c) => CUSTOM_PREFIX + c.id === palette);

export const THEME_FILE_VERSION = 2;
export const THEME_FILE_MAX_BYTES = 16 * 1024;

export interface ThemeFile {
  officehubTheme: number;
  name: string;
  seeds: PaletteSeeds;
}

export function toThemeFile(name: string, seeds: PaletteSeeds): string {
  const file: ThemeFile = { officehubTheme: THEME_FILE_VERSION, name: cleanPaletteName(name, 'Giao diện'), seeds };
  return JSON.stringify(file, null, 2);
}

export function parseThemeFile(text: string): { name: string; seeds: PaletteSeeds } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('File không phải JSON hợp lệ.');
  }
  const o = (data ?? {}) as Record<string, unknown>;
  if (typeof o.officehubTheme !== 'number') throw new Error('Không phải file giao diện OfficeHub.');
  if (o.officehubTheme > THEME_FILE_VERSION) throw new Error('File giao diện từ phiên bản mới hơn, hãy tải lại trang rồi thử lại.');
  const seeds = parseSeeds(o.seeds);
  if (!seeds) throw new Error('File giao diện thiếu hoặc sai giá trị màu.');
  return { name: cleanPaletteName(o.name, 'Giao diện'), seeds };
}
