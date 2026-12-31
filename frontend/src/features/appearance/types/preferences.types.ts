import type { Theme } from '@/context/theme-provider';
import type { CustomPalette } from '@/utils/theme-palette';
import type { ToastPosition } from '@/utils/toast-preference';

export interface IThemePreference {
  mode: Theme;
  palette: string;
  customs: CustomPalette[];
}

export interface IDisplayPreference {
  toastPosition: ToastPosition;
  sheetCloseOutside: boolean;
}

export interface IPreferences {
  theme: IThemePreference | null;
  display: IDisplayPreference | null;
}

export interface IPreferencesUpdate {
  theme?: (Omit<IThemePreference, 'customs'> & Partial<Pick<IThemePreference, 'customs'>>) | null;
  display?: IDisplayPreference | null;
}
