import { http } from '@/services/api-client';
import type { IPreferences, IPreferencesUpdate } from '../types/preferences.types';

export const preferencesKeys = {
  all: ['preferences'] as const,
};

export const preferencesApi = {
  get: () => http<IPreferences>('/api/me/preferences'),
  save: (body: IPreferencesUpdate) => http<IPreferences>('/api/me/preferences', { method: 'PUT', body: JSON.stringify(body) }),
};
