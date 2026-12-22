import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';

/* iOS Safari: push chỉ hoạt động khi đã "Thêm vào màn hình chính" (giới hạn của Apple), không phải trong tab Safari thường. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function registerPwa() {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BeforeInstallPromptEvent; emit(); });
  addEventListener('appinstalled', () => { deferred = null; emit(); toast.success('Đã cài OfficeHub lên thiết bị'); });

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      setInterval(() => void reg.update(), 60 * 60 * 1000);
    } catch { }
  });
}

export function usePwaInstall() {
  const state = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => (isStandalone() ? 'installed' : deferred ? 'prompt' : isIos() ? 'ios' : 'unsupported'),
  );
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    emit();
  };
  return { state, install } as const;
}
