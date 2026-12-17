import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTheme } from '@/context/theme-provider';
import { preferencesApi, preferencesKeys } from '../../api/preferences.api';
import { themeKey, toThemePreference } from '../../utils/themeSnapshot';

const SAVE_DELAY_MS = 1000;

/**
 * Đồng bộ theme với tài khoản (TEST-317) — chỉ gắn trong vùng đã đăng nhập (trang công khai / đăng nhập chỉ dùng localStorage).
 * Lần đầu: server có → dùng bản server (ghi đè localStorage); chưa có → đẩy bản localStorage lên.
 * Sau đó mỗi lần đổi → localStorage ngay (ThemeProvider) + PUT sau ~1 giây. Lỗi mạng / 400 → giữ bản local, không toast.
 */
export function ThemeAccountSync() {
  const { theme, palette, custom, replace } = useTheme();
  const q = useQuery({ queryKey: preferencesKeys.all, queryFn: preferencesApi.get, staleTime: Infinity, retry: false });
  /** JSON bản đang khớp server; null = chưa tải xong lần đầu. */
  const synced = useRef<string | null>(null);
  const current = toThemePreference(theme, palette, custom);
  const key = themeKey(current);

  useEffect(() => {
    if (!q.isSuccess || synced.current !== null) return;
    const saved = q.data.theme;
    if (saved) {
      synced.current = themeKey(saved);
      replace({ theme: saved.mode, palette: saved.palette, custom: saved.custom });
    } else {
      synced.current = ''; // chưa có trên server → effect dưới đẩy bản local lên
    }
  }, [q.isSuccess, q.data, replace]);

  // q.isSuccess trong deps: lần đầu server chưa có bản lưu thì key không đổi mà vẫn phải đẩy bản local lên.
  // Server có bản lưu: lượt này còn key cũ (replace chưa áp) → hẹn giờ bị huỷ ngay khi key đổi sang bản server.
  useEffect(() => {
    if (synced.current === null || key === synced.current) return;
    const body = current;
    const id = window.setTimeout(() => {
      preferencesApi.save({ theme: body }).then(
        (r) => { synced.current = r.theme ? themeKey(r.theme) : ''; },
        () => { /* giữ bản local; lần đổi sau thử lại */ },
      );
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- current đổi mỗi lượt render; key là bản JSON của nó
  }, [key, q.isSuccess]);

  return null;
}
