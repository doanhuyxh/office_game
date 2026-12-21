import type { Theme } from '@/context/theme-provider';
import type { PaletteSeeds } from '@/utils/theme-palette';
import type { ToastPosition } from '@/utils/toast-preference';

/** Theme lưu theo tài khoản — khớp `ThemePreference` ở BE (`identity.user_preferences`, TEST-317). */
export interface IThemePreference {
  mode: Theme;
  palette: string;
  custom: { name: string; seeds: PaletteSeeds } | null;
}

/** Tuỳ chọn hiển thị khác — khớp `DisplayPreference` ở BE (TEST-332). */
export interface IDisplayPreference {
  toastPosition: ToastPosition;
  sheetCloseOutside: boolean;
}

/** `GET /api/me/preferences`. Phần null = chưa lưu. */
export interface IPreferences {
  theme: IThemePreference | null;
  display: IDisplayPreference | null;
}

/** `PUT /api/me/preferences`: khoá có mặt → ghi đè phần đó (null = xoá); khoá vắng → server giữ nguyên. */
export type IPreferencesUpdate = Partial<IPreferences>;
