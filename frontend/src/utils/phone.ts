import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

/**
 * Số điện thoại (TEST-320): BE lưu E.164 (`+84912345678`) và quyết định hợp lệ / chuẩn hoá; FE chỉ định dạng hiển thị + ô nhập theo quốc gia.
 * Số cũ chưa chuẩn (không bắt đầu bằng "+" hoặc không đọc được) vẫn hiển thị nguyên văn, kèm nhãn "SĐT chưa chuẩn".
 */
export const DEFAULT_PHONE_COUNTRY: CountryCode = 'VN';

const parse = (stored: string | null | undefined) => (stored ? parsePhoneNumberFromString(stored, DEFAULT_PHONE_COUNTRY) : undefined);

/** Đã lưu đúng chuẩn E.164 và là số hợp lệ. */
export const isStandardPhone = (stored: string | null | undefined) => !!stored && stored.startsWith('+') && !!parse(stored)?.isValid();

/** `+84 912 345 678`; không đọc được → nguyên văn. */
export const formatPhone = (stored: string | null | undefined) => {
  if (!stored) return '';
  const p = parse(stored);
  return p?.isValid() ? p.formatInternational() : stored;
};

/** Link gọi `tel:+84912345678` (chỉ khi số chuẩn). */
export const telHref = (stored: string | null | undefined) => (isStandardPhone(stored) ? `tel:${stored}` : undefined);

/** Link Zalo cho số Việt Nam (`https://zalo.me/0912345678`); số nước ngoài / chưa chuẩn → undefined. */
export const zaloHref = (stored: string | null | undefined) => {
  const p = isStandardPhone(stored) ? parse(stored) : undefined;
  return p?.country === 'VN' ? `https://zalo.me/0${p.nationalNumber}` : undefined;
};

/** Tách số đã lưu thành quốc gia + phần trong nước để điền vào ô nhập. Số chưa chuẩn → giữ nguyên văn, quốc gia mặc định. */
export const splitPhone = (stored: string | null | undefined): { country: CountryCode; national: string } => {
  const p = parse(stored);
  if (stored?.startsWith('+') && p?.isValid() && p.country) return { country: p.country, national: p.formatNational() };
  return { country: DEFAULT_PHONE_COUNTRY, national: stored ?? '' };
};

/** Ghép quốc gia + số gõ vào thành chuỗi gửi BE: gõ sẵn "+…" thì giữ nguyên; trống → ''. BE chuẩn hoá + kiểm hợp lệ. */
export const joinPhone = (country: CountryCode, national: string) => {
  const t = national.trim();
  if (!t) return '';
  return t.startsWith('+') || t.startsWith('00') ? t : `+${getCountryCallingCode(country)} ${t}`;
};

const regionNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['vi'], { type: 'region' }) : null;
const flag = (c: string) => String.fromCodePoint(...[...c].map((ch) => 0x1f1a5 + ch.charCodeAt(0)));

/** Danh sách quốc gia cho ô chọn: Việt Nam đầu, còn lại theo tên tiếng Việt. */
export const PHONE_COUNTRIES = (() => {
  const all = getCountries().map((c) => ({
    value: c, code: `+${getCountryCallingCode(c)}`, flag: flag(c), name: regionNames?.of(c) ?? c,
  }));
  const vn = all.filter((c) => c.value === DEFAULT_PHONE_COUNTRY);
  return [...vn, ...all.filter((c) => c.value !== DEFAULT_PHONE_COUNTRY).sort((a, b) => a.name.localeCompare(b.name, 'vi'))];
})();
