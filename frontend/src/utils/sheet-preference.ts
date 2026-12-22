import { useSyncExternalStore } from 'react';

const KEY = 'officehub.sheet-close-outside';
const subscribers = new Set<() => void>();

export function getSheetCloseOnOutside(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setSheetCloseOnOutside(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
  }
  subscribers.forEach((cb) => cb());
}

function subscribe(cb: () => void) {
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

export function useSheetCloseOnOutside(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, getSheetCloseOnOutside, () => false);
  return [on, setSheetCloseOnOutside];
}
