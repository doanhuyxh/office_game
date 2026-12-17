/**
 * Bảng màu giao diện (tuỳ chọn hiển thị, lưu localStorage + đồng bộ theo tài khoản qua features/appearance ThemeAccountSync, TEST-317).
 * Mỗi bảng màu = vài màu gốc (PaletteSeeds); derivePalette sinh ra biến CSS cho cả sáng lẫn tối, theme-provider gắn inline lên <html>
 * (đè :root / .dark trong global.css). Bảng "default" không gắn gì → giữ nguyên global.css.
 * Nhập file: chỉ nhận đúng các khoá màu gốc đã kiểm (hex / số trong khoảng) — không bao giờ nhận CSS thô.
 */
import { HEX_RE, contrast, fitGamut, hexToOklch, oklchCss, oklchToHex, oklchToRgb, type Oklch } from './color';

export interface PaletteSeeds {
  /** Màu chủ đạo (nút, link, mục chọn) — hex #rrggbb. */
  primary: string;
  /** Màu ám nền / viền / sidebar — chỉ lấy sắc độ (hue). */
  surface: string;
  /** Mức ám nền 0..5 (0 = xám trung tính). */
  tint: number;
  /** Bo góc (rem) 0..1.25. */
  radius: number;
}

export interface PalettePreset {
  id: string;
  label: string;
  seeds: PaletteSeeds;
}

export const CUSTOM_PALETTE = 'custom';
export const DEFAULT_PALETTE = 'default';
export const TINT_MAX = 5;
export const RADIUS_MAX = 1.25;
export const RADIUS_STEP = 0.125;

const preset = (id: string, label: string, primary: string, tint = 2, radius = 0.625): PalettePreset => ({
  id,
  label,
  seeds: { primary, surface: primary, tint, radius },
});

/** "Mặc định" = màu đang có trong global.css (TEST-264); seeds chỉ dùng làm điểm xuất phát khi tự chỉnh. */
export const PALETTE_PRESETS: PalettePreset[] = [
  preset(DEFAULT_PALETTE, 'Mặc định', oklchToHex({ l: 0.353, c: 0.087, h: 260.4 }), 0),
  preset('ocean', 'Đại dương', '#0369a1'),
  preset('teal', 'Ngọc lam', '#0f766e'),
  preset('forest', 'Rừng thông', '#15803d'),
  preset('sunset', 'Hoàng hôn', '#c2410c'),
  preset('rose', 'Hoa đào', '#be185d'),
  preset('violet', 'Oải hương', '#6d28d9'),
  preset('graphite', 'Than chì', '#3f3f46', 0),
];

export const findPreset = (id: string) => PALETTE_PRESETS.find((p) => p.id === id);

/** Độ sáng các biến xám trong global.css (giữ nguyên tương phản chữ đã chốt ở TEST-264), chỉ thêm ám màu. */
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

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Chữ trên nền màu chủ đạo: trắng hoặc gần đen, chọn bên tương phản cao hơn. */
function onColor(bg: Oklch, darkText: number): Oklch {
  const white = { l: 1, c: 0, h: 0 };
  const black = { l: darkText, c: 0, h: 0 };
  return contrast(bg, white) >= contrast(bg, black) ? white : black;
}

export interface DerivedPalette {
  light: Record<string, string>;
  dark: Record<string, string>;
  /** Màu <meta name="theme-color"> (thanh trình duyệt / PWA). */
  meta: { light: string; dark: string };
}

export interface PaletteCheck {
  /** Tương phản chữ trên nút màu chủ đạo (thấp nhất giữa sáng / tối). */
  button: number;
  /** Tương phản link / chữ màu chủ đạo trên nền (thấp nhất giữa sáng / tối). */
  link: number;
}

function build(seeds: PaletteSeeds) {
  const base = hexToOklch(seeds.primary);
  const hue = hexToOklch(seeds.surface).h;
  const chroma = (seeds.tint / TINT_MAX) * 0.03;

  const primary = {
    light: fitGamut(base),
    dark: fitGamut({ l: clamp(Math.max(base.l, 0.75), 0.75, 0.86), c: base.c * 0.85, h: base.h }),
  };
  const ring = { light: fitGamut({ ...base, l: clamp(base.l + 0.15, 0.45, 0.7) }), dark: primary.dark };
  const fg = { light: onColor(primary.light, 0.145), dark: onColor(primary.dark, 0.205) };

  const modes = (['light', 'dark'] as const).map((mode) => {
    const colors: Record<string, Oklch> = {};
    for (const [k, l] of Object.entries(NEUTRALS[mode])) {
      // Nền gần trắng chỉ ám rất nhẹ; trắng tuyệt đối thì hạ một chút để thấy ám.
      const near = l >= 0.95;
      colors[k] = fitGamut({ l: chroma && l === 1 ? 0.995 : l, c: chroma * (near ? 0.5 : 1), h: hue });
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
    // Kênh rgb cho Safari cũ không có color-mix (scripts/legacy-color-fallback.ts sinh bản cho global.css).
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

/** Kiểm & chuẩn hoá màu gốc từ localStorage / file nhập. Sai → null. Khoá lạ bị bỏ qua. */
export function parseSeeds(raw: unknown): PaletteSeeds | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const { primary, surface, tint, radius } = o;
  if (typeof primary !== 'string' || !HEX_RE.test(primary)) return null;
  if (typeof surface !== 'string' || !HEX_RE.test(surface)) return null;
  if (typeof tint !== 'number' || !Number.isFinite(tint)) return null;
  if (typeof radius !== 'number' || !Number.isFinite(radius)) return null;
  return {
    primary: primary.toLowerCase(),
    surface: surface.toLowerCase(),
    tint: Math.round(clamp(tint, 0, TINT_MAX)),
    radius: Math.round(clamp(radius, 0, RADIUS_MAX) / RADIUS_STEP) * RADIUS_STEP,
  };
}

/** Định dạng file xuất / nhập giao diện (.json). */
export const THEME_FILE_VERSION = 1;
export const THEME_FILE_MAX_BYTES = 16 * 1024;

export interface ThemeFile {
  officehubTheme: number;
  name: string;
  seeds: PaletteSeeds;
}

export function toThemeFile(name: string, seeds: PaletteSeeds): string {
  const file: ThemeFile = { officehubTheme: THEME_FILE_VERSION, name: name.trim().slice(0, 60) || 'Giao diện', seeds };
  return JSON.stringify(file, null, 2);
}

/** Đọc file nhập. Lỗi → ném Error có thông điệp tiếng Việt cho toast. */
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
  const name = typeof o.name === 'string' ? o.name.replace(/[\p{Cc}]/gu, '').trim().slice(0, 60) : '';
  return { name: name || 'Giao diện', seeds };
}
