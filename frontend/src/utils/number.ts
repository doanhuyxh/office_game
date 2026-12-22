export function formatNumber(n: number, maxFractionDigits = 2): string {
  const f = 10 ** maxFractionDigits;
  const r = Math.round(n * f) / f || 0;
  return r.toLocaleString('vi-VN', { maximumFractionDigits: maxFractionDigits });
}
