import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { useTheme } from '@/context/theme-provider';
import { setSheetCloseOnOutside, useSheetCloseOnOutside } from '@/utils/sheet-preference';
import { setToastPosition, useToastPosition } from '@/utils/toast-preference';
import { preferencesApi, preferencesKeys } from '../../api/preferences.api';
import type { IDisplayPreference, IPreferences, IPreferencesUpdate, IThemePreference } from '../../types/preferences.types';
import { displayKey, themeKey, toDisplayPreference, toThemePreference, toThemeUpdate } from '../../utils/themeSnapshot';

const SAVE_DELAY_MS = 1000;

function useSyncPart<K extends 'theme' | 'display'>(
  q: UseQueryResult<IPreferences>,
  part: K,
  current: NonNullable<IPreferences[K]>,
  keyOf: (v: NonNullable<IPreferences[K]>) => string,
  apply: (v: NonNullable<IPreferences[K]>) => void,
  toBody: (v: NonNullable<IPreferences[K]>, syncedKey: string) => IPreferencesUpdate[K] = (v) => v,
) {
  const qc = useQueryClient();
  const synced = useRef<string | null>(null);
  const key = keyOf(current);
  const latest = useRef(key);
  latest.current = key;

  useEffect(() => {
    if (!q.isSuccess || synced.current !== null) return;
    const saved = q.data[part] as IPreferences[K];
    if (saved) {
      synced.current = keyOf(saved);
      apply(saved);
    } else {
      synced.current = '';
    }
  }, [q.isSuccess, q.data, part, keyOf, apply]);

  useEffect(() => {
    if (synced.current === null || key === synced.current) return;
    const body = toBody(current, synced.current);
    const id = window.setTimeout(() => {
      preferencesApi.save({ [part]: body }).then(
        (r) => {
          const saved = r[part] as IPreferences[K];
          synced.current = saved ? keyOf(saved) : '';
          qc.setQueryData(preferencesKeys.all, r);
          if (saved && latest.current === key && synced.current !== key) apply(saved);
        },
        () => { },
      );
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [key, q.isSuccess]);
}

export function ThemeAccountSync() {
  const { theme, palette, customs, replace } = useTheme();
  const [toastPosition] = useToastPosition();
  const [sheetCloseOutside] = useSheetCloseOnOutside();
  const q = useQuery({ queryKey: preferencesKeys.all, queryFn: preferencesApi.get, staleTime: Infinity, retry: false });

  const applyTheme = useCallback(
    (t: IThemePreference) => replace({ theme: t.mode, palette: t.palette, customs: t.customs }),
    [replace],
  );
  useSyncPart(q, 'theme', toThemePreference(theme, palette, customs), themeKey, applyTheme, toThemeUpdate);
  useSyncPart(q, 'display', toDisplayPreference(toastPosition, sheetCloseOutside), displayKey, applyDisplay);

  return null;
}

function applyDisplay(d: IDisplayPreference) {
  setToastPosition(d.toastPosition);
  setSheetCloseOnOutside(d.sheetCloseOutside);
}
