import { useSyncExternalStore } from 'react';

/**
 * Tuỳ chọn cá nhân: vị trí thông báo (toast) — TEST-332.
 * Lưu localStorage (áp ngay, đồng bộ giữa các tab) + đồng bộ theo tài khoản qua features/appearance `ThemeAccountSync`
 * (`display.toastPosition` của `/api/me/preferences`). Giá trị lạ → mặc định `top-right`.
 */
export const TOAST_POSITIONS = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'] as const;
export type ToastPosition = (typeof TOAST_POSITIONS)[number];
export const DEFAULT_TOAST_POSITION: ToastPosition = 'top-right';

const KEY = 'officehub.toast-position';
const subscribers = new Set<() => void>();

export function isToastPosition(v: unknown): v is ToastPosition {
  return typeof v === 'string' && (TOAST_POSITIONS as readonly string[]).includes(v);
}

export function getToastPosition(): ToastPosition {
  try {
    const v = localStorage.getItem(KEY);
    return isToastPosition(v) ? v : DEFAULT_TOAST_POSITION;
  } catch {
    return DEFAULT_TOAST_POSITION;
  }
}

export function setToastPosition(position: ToastPosition) {
  try {
    localStorage.setItem(KEY, position);
  } catch {
    /* chế độ riêng tư / bị chặn: bỏ qua */
  }
  subscribers.forEach((cb) => cb());
}

function subscribe(cb: () => void) {
  subscribers.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) cb();
  };
  window.addEventListener('storage', onStorage); // đồng bộ giữa các tab
  return () => {
    subscribers.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}

export function useToastPosition(): [ToastPosition, (position: ToastPosition) => void] {
  const position = useSyncExternalStore(subscribe, getToastPosition, () => DEFAULT_TOAST_POSITION);
  return [position, setToastPosition];
}
