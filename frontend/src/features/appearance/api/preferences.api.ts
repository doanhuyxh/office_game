import { http } from '@/services/api-client';
import type { IPreferences, IPreferencesUpdate } from '../types/preferences.types';

export const preferencesKeys = {
  /** Không bắt đầu bằng 'auth' → bị xoá khi đăng xuất (useLogout), không lọt sang tài khoản khác. */
  all: ['preferences'] as const,
};

export const preferencesApi = {
  get: () => http<IPreferences>('/api/me/preferences'),
  save: (body: IPreferencesUpdate) => http<IPreferences>('/api/me/preferences', { method: 'PUT', body: JSON.stringify(body) }),
};
