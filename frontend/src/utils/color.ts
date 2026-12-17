/**
 * Chuyển đổi màu hex ↔ OKLCH ↔ sRGB và độ tương phản WCAG — dùng để sinh bảng màu theme từ vài màu gốc (utils/theme-palette.ts).
 * Công thức OKLab của Björn Ottosson (cùng hệ số với scripts/legacy-color-fallback.ts).
 */

export interface Oklch {
  l: number;
  c: number;
  h: number;
}

type Rgb = [number, number, number];

const toLinear = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const fromLinear = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);

export const HEX_RE = /^#[0-9a-f]{6}$/i;

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function hexToOklch(hex: string): Oklch {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const c = Math.hypot(A, B);
  const h = c < 1e-4 ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { l: L, c, h };
}

/** sRGB 0..1 tuyến tính chưa kẹp (có thể ngoài gam). */
function oklchToLinear({ l, c, h }: Oklch): Rgb {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}

const inGamut = (lin: Rgb) => lin.every((x) => x >= -0.0005 && x <= 1.0005);

/** Giảm độ bão hoà tới khi nằm trong gam sRGB → CSS, rgb dự phòng và tính tương phản cho cùng một màu. */
export function fitGamut(color: Oklch): Oklch {
  const out = { ...color, l: Math.min(1, Math.max(0, color.l)) };
  for (let i = 0; i < 80 && !inGamut(oklchToLinear(out)); i++) out.c *= 0.95;
  return out;
}

/** Kênh sRGB 0..255. */
export function oklchToRgb(color: Oklch): Rgb {
  return oklchToLinear(color).map((x) => Math.round(255 * fromLinear(Math.min(1, Math.max(0, x))))) as Rgb;
}

export function oklchToHex(color: Oklch): string {
  return `#${oklchToRgb(color).map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

export function oklchCss({ l, c, h }: Oklch, alpha?: number): string {
  const r = (x: number, d: number) => +x.toFixed(d);
  return `oklch(${r(l, 3)} ${r(c, 3)} ${r(h, 1)}${alpha == null ? '' : ` / ${alpha}%`})`;
}

function luminance(color: Oklch): number {
  const [r, g, b] = oklchToRgb(color).map((x) => toLinear(x / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Tỉ lệ tương phản WCAG 2 (1..21). */
export function contrast(a: Oklch, b: Oklch): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
