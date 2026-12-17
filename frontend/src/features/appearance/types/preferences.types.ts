import type { Theme } from '@/context/theme-provider';
import type { PaletteSeeds } from '@/utils/theme-palette';

/** Theme lưu theo tài khoản — khớp `ThemePreference` ở BE (`identity.user_preferences`, TEST-317). */
export interface IThemePreference {
  mode: Theme;
  palette: string;
  custom: { name: string; seeds: PaletteSeeds } | null;
}

/** `GET` / `PUT /api/me/preferences`. `theme` null = chưa lưu. */
export interface IPreferences {
  theme: IThemePreference | null;
}
