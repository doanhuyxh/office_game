import { useSyncExternalStore } from 'react';

/**
 * Tuỳ chọn cá nhân: bảng bên (Sheet) đóng khi nhấn ra ngoài nội dung (TEST-329).
 * Chỉ lưu trên trình duyệt này (localStorage), mặc định tắt = phải bấm nút X / Esc để đóng (tránh mất form đang nhập).
 */
const KEY = 'officehub.sheet-close-outside';
const subscribers = new Set<() => void>();

function read(): boolean {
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

export function useSheetCloseOnOutside(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, read, () => false);
  return [on, setSheetCloseOnOutside];
}
