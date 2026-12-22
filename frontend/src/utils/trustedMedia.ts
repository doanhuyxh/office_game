const TRUSTED_HOST_SUFFIXES = ['.amazonaws.com'];

export function isTrustedMediaUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const u = new URL(url, window.location.origin);
    if (u.origin === window.location.origin) return true;
    return u.protocol === 'https:' && TRUSTED_HOST_SUFFIXES.some((s) => u.hostname.endsWith(s));
  } catch {
    return false;
  }
}
