import type { Theme } from '@/context/theme-provider';
import type { PaletteSeeds } from '@/utils/theme-palette';
import type { ToastPosition } from '@/utils/toast-preference';

export interface IThemePreference {
  mode: Theme;
  palette: string;
  custom: { name: string; seeds: PaletteSeeds } | null;
}

export interface IDisplayPreference {
  toastPosition: ToastPosition;
  sheetCloseOutside: boolean;
}

export interface IPreferences {
  theme: IThemePreference | null;
  display: IDisplayPreference | null;
}

export type IPreferencesUpdate = Partial<IPreferences>;
