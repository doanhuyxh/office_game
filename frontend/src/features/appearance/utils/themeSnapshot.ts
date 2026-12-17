import type { CustomPalette, Theme } from '@/context/theme-provider';
import type { IThemePreference } from '../types/preferences.types';

/** Bản theme dạng chuẩn (thứ tự khoá cố định) — so chuỗi JSON để biết có cần lưu lên server không. */
export const toThemePreference = (mode: Theme, palette: string, custom: CustomPalette | null): IThemePreference => ({
  mode,
  palette,
  custom: custom
    ? { name: custom.name, seeds: { primary: custom.seeds.primary, surface: custom.seeds.surface, tint: custom.seeds.tint, radius: custom.seeds.radius } }
    : null,
});

export const themeKey = (t: IThemePreference) => JSON.stringify(toThemePreference(t.mode, t.palette, t.custom));
