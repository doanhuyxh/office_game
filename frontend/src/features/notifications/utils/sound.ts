const KEY = 'officehub.notification-sound';
const SRC = '/sounds/notification.mp3';

const subscribers = new Set<() => void>();
let audio: HTMLAudioElement | null = null;

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export const getSoundSnapshot = read;

export function setSoundEnabled(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
  }
  subscribers.forEach((cb) => cb());
}

export function subscribeSound(cb: () => void) {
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

export function playNotificationSound() {
  if (!read()) return;
  try {
    if (!audio) {
      audio = new Audio(SRC);
      audio.preload = 'auto';
    }
    audio.currentTime = 0;
    void audio.play().catch(() => {});
  } catch {
  }
}
