export const ENV = {
  isDev: import.meta.env.DEV,
  sentryDsn: import.meta.env.VITE_SENTRY_DSN ?? '',
} as const;

/* Cấu hình web của Firebase không phải bí mật, an toàn để vào bundle công khai. */
export const FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
} as const;

export const FIREBASE_VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY ?? '';

export const REALTIME = {
  officeHub: '/rt/hub/office',
  chatHub: '/rt/hub/chat',
  voiceToken: '/rt/voice/token',
} as const;

export const STORAGE_KEY = {
  theme: 'officehub:theme',
  palette: 'officehub:palette',
  paletteCustom: 'officehub:palette-custom',
  paletteCustoms: 'officehub:palette-customs',
  themeVars: 'officehub:theme-vars',
  projectTaskView: 'officehub:projects.taskView',
  checkoutSnooze: 'officehub:checkout-snooze',
} as const;
