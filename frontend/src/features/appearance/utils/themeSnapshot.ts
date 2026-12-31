import type { Theme } from '@/context/theme-provider';
import type { CustomPalette } from '@/utils/theme-palette';
import type { ToastPosition } from '@/utils/toast-preference';
import type { IDisplayPreference, IPreferencesUpdate, IThemePreference } from '../types/preferences.types';

export const toThemePreference = (mode: Theme, palette: string, customs: CustomPalette[] = []): IThemePreference => ({
  mode,
  palette,
  customs: customs.map(({ id, name, seeds: { primary, surface, tint, radius, darkDepth, darkButton } }) => ({
    id,
    name,
    seeds: { primary, surface, tint, radius, darkDepth, darkButton },
  })),
});

export const themeKey = (t: IThemePreference) => JSON.stringify(toThemePreference(t.mode, t.palette, t.customs));

export function toThemeUpdate(theme: IThemePreference, syncedKey: string): NonNullable<IPreferencesUpdate['theme']> {
  if (!syncedKey) return theme;
  const synced = JSON.parse(syncedKey) as IThemePreference;
  if (JSON.stringify(synced.customs) !== JSON.stringify(theme.customs)) return theme;
  return { mode: theme.mode, palette: theme.palette };
}

export const toDisplayPreference = (toastPosition: ToastPosition, sheetCloseOutside: boolean): IDisplayPreference => ({
  toastPosition,
  sheetCloseOutside,
});

export const displayKey = (d: IDisplayPreference) => JSON.stringify(toDisplayPreference(d.toastPosition, d.sheetCloseOutside));
