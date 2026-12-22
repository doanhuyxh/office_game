const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
export const formatMoney = (v: number | null | undefined) => (v == null ? '—' : money.format(Math.round(v) || 0));

export function downloadUrl(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export const parseMoney = (s: string) => Number(s.replace(/\D/g, '')) || 0;
export const groupDigits = (n: number) => (n ? n.toLocaleString('vi-VN') : '');
