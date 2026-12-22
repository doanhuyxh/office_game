const KEY = 'officehub:chunk-reload';
const WINDOW_MS = 60_000;

const CHUNK_MESSAGES = [
  'Failed to fetch dynamically imported module', // Chrome
  'error loading dynamically imported module', // Firefox
  'Importing a module script failed', // Safari
  'Unable to preload CSS',
];

export function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return CHUNK_MESSAGES.some((m) => msg.includes(m));
}

export function reloadOnceForChunkError(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < WINDOW_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  location.reload();
  return true;
}

export function registerChunkReload() {
  addEventListener('vite:preloadError', (e) => {
    if (reloadOnceForChunkError()) e.preventDefault();
  });
}
