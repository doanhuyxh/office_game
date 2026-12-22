import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { clearPushToken, currentPushTokenIfGranted, onForegroundPush, pushAvailable, requestPushToken } from '@/services/firebase';
import { useQueryClient } from '@tanstack/react-query';
import { notificationApi, notificationKeys } from '../api/notification.api';
import { pushRoute } from '../utils/target';
import { playNotificationSound } from '../utils/sound';
import { getPushSnapshot, setPushEnabledFlag, subscribePush } from '../utils/push';

export function usePush() {
  const enabled = useSyncExternalStore(subscribePush, getPushSnapshot, getPushSnapshot);

  const enable = useCallback(async () => {
    const token = await requestPushToken();
    if (!token) return false;
    await notificationApi.registerPushToken(token);
    setPushEnabledFlag(true);
    return true;
  }, []);

  const disable = useCallback(async () => {
    const token = await requestPushToken().catch(() => null);
    setPushEnabledFlag(false);
    await clearPushToken();
    if (token) await notificationApi.unregisterPushToken(token).catch(() => {});
  }, []);

  return { enabled, supported: pushAvailable(), enable, disable } as const;
}

export async function syncPushTokenIfEnabled() {
  if (!getPushSnapshot()) return;
  const token = await currentPushTokenIfGranted();
  if (token) await notificationApi.registerPushToken(token).catch(() => {});
}

export function usePushForeground({ quiet = false }: { quiet?: boolean } = {}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  useEffect(() => {
    void syncPushTokenIfEnabled();
    let unsub: (() => void) | undefined;
    void onForegroundPush((title, body, data) => {
      if (quiet) { void qc.invalidateQueries({ queryKey: notificationKeys.list }); return; }
      playNotificationSound();
      const route = pushRoute(data);
      toast.info(title, { description: body, action: { label: 'Xem', onClick: () => void navigate(route) } });
    }).then((u) => (unsub = u));
    return () => unsub?.();
  }, [navigate, qc, quiet]);
}
