import type { CustomPalette, Theme } from '@/context/theme-provider';
import type { ToastPosition } from '@/utils/toast-preference';
import type { IDisplayPreference, IThemePreference } from '../types/preferences.types';

/** Bản theme dạng chuẩn (thứ tự khoá cố định) — so chuỗi JSON để biết có cần lưu lên server không. */
export const toThemePreference = (mode: Theme, palette: string, custom: CustomPalette | null): IThemePreference => ({
  mode,
  palette,
  custom: custom
    ? { name: custom.name, seeds: { primary: custom.seeds.primary, surface: custom.seeds.surface, tint: custom.seeds.tint, radius: custom.seeds.radius } }
    : null,
});

export const themeKey = (t: IThemePreference) => JSON.stringify(toThemePreference(t.mode, t.palette, t.custom));

/** Bản display dạng chuẩn (TEST-332) — như `toThemePreference`, để so chuỗi JSON. */
export const toDisplayPreference = (toastPosition: ToastPosition, sheetCloseOutside: boolean): IDisplayPreference => ({
  toastPosition,
  sheetCloseOutside,
});

export const displayKey = (d: IDisplayPreference) => JSON.stringify(toDisplayPreference(d.toastPosition, d.sheetCloseOutside));
