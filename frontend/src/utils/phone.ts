import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export const DEFAULT_PHONE_COUNTRY: CountryCode = 'VN';

const parse = (stored: string | null | undefined) => (stored ? parsePhoneNumberFromString(stored, DEFAULT_PHONE_COUNTRY) : undefined);

export const isStandardPhone = (stored: string | null | undefined) => !!stored && stored.startsWith('+') && !!parse(stored)?.isValid();

export const formatPhone = (stored: string | null | undefined) => {
  if (!stored) return '';
  const p = parse(stored);
  return p?.isValid() ? p.formatInternational() : stored;
};

export const telHref = (stored: string | null | undefined) => (isStandardPhone(stored) ? `tel:${stored}` : undefined);

export const zaloHref = (stored: string | null | undefined) => {
  const p = isStandardPhone(stored) ? parse(stored) : undefined;
  return p?.country === 'VN' ? `https://zalo.me/0${p.nationalNumber}` : undefined;
};

export const splitPhone = (stored: string | null | undefined): { country: CountryCode; national: string } => {
  const p = parse(stored);
  if (stored?.startsWith('+') && p?.isValid() && p.country) return { country: p.country, national: p.formatNational() };
  return { country: DEFAULT_PHONE_COUNTRY, national: stored ?? '' };
};

export const joinPhone = (country: CountryCode, national: string) => {
  const t = national.trim();
  if (!t) return '';
  return t.startsWith('+') || t.startsWith('00') ? t : `+${getCountryCallingCode(country)} ${t}`;
};

const regionNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['vi'], { type: 'region' }) : null;
const flag = (c: string) => String.fromCodePoint(...[...c].map((ch) => 0x1f1a5 + ch.charCodeAt(0)));

export const PHONE_COUNTRIES = (() => {
  const all = getCountries().map((c) => ({
    value: c, code: `+${getCountryCallingCode(c)}`, flag: flag(c), name: regionNames?.of(c) ?? c,
  }));
  const vn = all.filter((c) => c.value === DEFAULT_PHONE_COUNTRY);
  return [...vn, ...all.filter((c) => c.value !== DEFAULT_PHONE_COUNTRY).sort((a, b) => a.name.localeCompare(b.name, 'vi'))];
})();
