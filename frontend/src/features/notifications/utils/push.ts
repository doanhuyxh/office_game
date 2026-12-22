const KEY = 'officehub.push-enabled';

const subscribers = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export const getPushSnapshot = read;

export function setPushEnabledFlag(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
  }
  subscribers.forEach((cb) => cb());
}

export function subscribePush(cb: () => void) {
  subscribers.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) cb();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    subscribers.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}
