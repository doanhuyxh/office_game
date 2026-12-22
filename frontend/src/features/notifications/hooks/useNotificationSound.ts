import { useSyncExternalStore } from 'react';
import { getSoundSnapshot, setSoundEnabled, subscribeSound } from '../utils/sound';

export function useNotificationSound(): [boolean, (on: boolean) => void] {
  const enabled = useSyncExternalStore(subscribeSound, getSoundSnapshot, getSoundSnapshot);
  return [enabled, setSoundEnabled];
}
