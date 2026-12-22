import { useSyncExternalStore } from 'react';

const NETWORK_FAILS_TO_TRIP = 3;

let down = false;
let networkFails = 0;
const listeners = new Set<() => void>();
const set = (v: boolean) => {
  if (down === v) return;
  down = v;
  listeners.forEach((l) => l());
};

export const isGatewayDown = (res: Response) =>
  (res.status === 502 || res.status === 503 || res.status === 504) && !(res.headers.get('content-type') ?? '').includes('json');

export const maintenance = {
  gatewayDown: () => set(true),
  networkError: () => {
    if (navigator.onLine && ++networkFails >= NETWORK_FAILS_TO_TRIP) set(true);
  },
  ok: () => {
    networkFails = 0;
    set(false);
  },
};

export async function checkApiHealth(): Promise<boolean> {
  try {
    const res = await fetch('/health', { cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}

export const useApiDown = () =>
  useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => down);
