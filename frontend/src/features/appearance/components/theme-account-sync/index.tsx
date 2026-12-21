import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { useTheme } from '@/context/theme-provider';
import { setSheetCloseOnOutside, useSheetCloseOnOutside } from '@/utils/sheet-preference';
import { setToastPosition, useToastPosition } from '@/utils/toast-preference';
import { preferencesApi, preferencesKeys } from '../../api/preferences.api';
import type { IDisplayPreference, IPreferences, IThemePreference } from '../../types/preferences.types';
import { displayKey, themeKey, toDisplayPreference, toThemePreference } from '../../utils/themeSnapshot';

const SAVE_DELAY_MS = 1000;

/**
 * Đồng bộ một phần của tuỳ chọn (`theme` hoặc `display`) với server.
 * Lần đầu: server có → áp bản server (ghi đè localStorage); chưa có → đẩy bản local lên.
 * Sau đó mỗi lần đổi → PUT riêng khoá đó sau ~1 giây (server giữ nguyên khoá không gửi). Lỗi → giữ bản local, không toast.
 */
function useSyncPart<K extends 'theme' | 'display'>(
  q: UseQueryResult<IPreferences>,
  part: K,
  current: NonNullable<IPreferences[K]>,
  keyOf: (v: NonNullable<IPreferences[K]>) => string,
  apply: (v: NonNullable<IPreferences[K]>) => void,
) {
  const qc = useQueryClient();
  /** JSON bản đang khớp server; null = chưa tải xong lần đầu, '' = server chưa có. */
  const synced = useRef<string | null>(null);
  const key = keyOf(current);

  useEffect(() => {
    if (!q.isSuccess || synced.current !== null) return;
    const saved = q.data[part] as IPreferences[K];
    if (saved) {
      synced.current = keyOf(saved);
      apply(saved);
    } else {
      synced.current = ''; // chưa có trên server → effect dưới đẩy bản local lên
    }
  }, [q.isSuccess, q.data, part, keyOf, apply]);

  // q.isSuccess trong deps: lần đầu server chưa có bản lưu thì key không đổi mà vẫn phải đẩy bản local lên.
  // Server có bản lưu: lượt này còn key cũ (apply chưa áp) → hẹn giờ bị huỷ ngay khi key đổi sang bản server.
  useEffect(() => {
    if (synced.current === null || key === synced.current) return;
    const body = current;
    const id = window.setTimeout(() => {
      preferencesApi.save({ [part]: body }).then(
        (r) => {
          const saved = r[part] as IPreferences[K];
          synced.current = saved ? keyOf(saved) : '';
          qc.setQueryData(preferencesKeys.all, r); // gắn lại component trong phiên không áp bản server cũ
        },
        () => { /* giữ bản local; lần đổi sau thử lại */ },
      );
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- current đổi mỗi lượt render; key là bản JSON của nó
  }, [key, q.isSuccess]);
}

/**
 * Đồng bộ tuỳ chọn hiển thị với tài khoản — theme (TEST-317) + vị trí toast, đóng bảng bên khi nhấn ra ngoài (TEST-332).
 * Chỉ gắn trong vùng đã đăng nhập (trang công khai / đăng nhập chỉ dùng localStorage).
 */
export function ThemeAccountSync() {
  const { theme, palette, custom, replace } = useTheme();
  const [toastPosition] = useToastPosition();
  const [sheetCloseOutside] = useSheetCloseOnOutside();
  const q = useQuery({ queryKey: preferencesKeys.all, queryFn: preferencesApi.get, staleTime: Infinity, retry: false });

  const applyTheme = useCallback(
    (t: IThemePreference) => replace({ theme: t.mode, palette: t.palette, custom: t.custom }),
    [replace],
  );
  useSyncPart(q, 'theme', toThemePreference(theme, palette, custom), themeKey, applyTheme);
  useSyncPart(q, 'display', toDisplayPreference(toastPosition, sheetCloseOutside), displayKey, applyDisplay);

  return null;
}

function applyDisplay(d: IDisplayPreference) {
  setToastPosition(d.toastPosition);
  setSheetCloseOnOutside(d.sheetCloseOutside);
}
