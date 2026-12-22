import type { FirebaseApp } from 'firebase/app';
import type { Messaging } from 'firebase/messaging';
import { FIREBASE_CONFIG, FIREBASE_VAPID_KEY } from '@/config/env';

let app: FirebaseApp | null = null;
let messaging: Messaging | null = null;
let ready: Promise<Messaging | null> | null = null;

const configured = () => Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_VAPID_KEY);

async function getMessagingInstance(): Promise<Messaging | null> {
  if (!configured() || !('serviceWorker' in navigator) || !('Notification' in window)) return null;
  ready ??= (async () => {
    const [{ initializeApp }, { getMessaging, isSupported }] = await Promise.all([import('firebase/app'), import('firebase/messaging')]);
    if (!(await isSupported().catch(() => false))) return null;
    app = initializeApp(FIREBASE_CONFIG);
    return (messaging = getMessaging(app));
  })();
  return ready;
}

export const pushAvailable = () => configured() && 'serviceWorker' in navigator && 'Notification' in window;

export async function requestPushToken(): Promise<string | null> {
  const m = await getMessagingInstance();
  if (!m) return null;
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') return null;
  try {
    const { getToken } = await import('firebase/messaging');
    const registration = await navigator.serviceWorker.ready;
    return await getToken(m, { vapidKey: FIREBASE_VAPID_KEY, serviceWorkerRegistration: registration });
  } catch {
    return null;
  }
}

export async function currentPushTokenIfGranted(): Promise<string | null> {
  if (!configured() || typeof Notification === 'undefined' || Notification.permission !== 'granted') return null;
  return requestPushToken();
}

export async function clearPushToken(): Promise<void> {
  if (!messaging) return;
  const { deleteToken } = await import('firebase/messaging');
  await deleteToken(messaging).catch(() => {});
}

export async function onForegroundPush(cb: (title: string, body: string, data?: Record<string, string>) => void): Promise<() => void> {
  const m = await getMessagingInstance();
  if (!m) return () => {};
  const { onMessage } = await import('firebase/messaging');
  return onMessage(m, (payload) => cb(payload.notification?.title ?? 'OfficeHub', payload.notification?.body ?? '', payload.data));
}
