import { http, httpPost, httpUpload } from '@/services/api-client';
import type { INotificationChannel, INotificationEventGroup, IOpsReport, ISaveSettingsRequest, ISettingsGroup, ISettingsTestRequest, ISettingsTestResult, IStorageReport, ISystemInfo, SettingsGroupKey } from '../types/system.types';

export const systemKeys = { info: ['system', 'info'] as const, storage: ['system', 'storage'] as const, ops: ['system', 'ops'] as const, settings: ['system', 'settings'] as const, channels: ['system', 'channels'] as const, events: ['system', 'channels', 'events'] as const };

export const systemApi = {
  info: () => http<ISystemInfo>('/api/system/info'),
  storage: (refresh = false) => http<IStorageReport>(`/api/system/storage${refresh ? '?refresh=true' : ''}`),
  ops: () => http<IOpsReport>('/api/system/ops'),
  retryEmails: () => httpPost<{ count: number }>('/api/system/ops/email/retry'),
  channels: () => http<INotificationChannel[]>('/api/system/notification-channels'),
  notificationEvents: () => http<INotificationEventGroup[]>('/api/system/notification-channels/events'),
  settings: () => http<ISettingsGroup[]>('/api/system/settings'),
  saveSettings: (group: SettingsGroupKey, body: ISaveSettingsRequest) =>
    http<ISettingsGroup>(`/api/system/settings/${group}`, { method: 'PUT', body: JSON.stringify(body) }),
  resetSettings: (group: SettingsGroupKey) => http<ISettingsGroup>(`/api/system/settings/${group}`, { method: 'DELETE' }),
  testSettings: (group: SettingsGroupKey, body: ISettingsTestRequest = {}) => httpPost<ISettingsTestResult>(`/api/system/settings/${group}/test`, body),
  uploadCompanyLogo: (file: File) => httpUpload<ISettingsGroup>('/api/system/settings/company/logo', file),
  deleteCompanyLogo: () => http<ISettingsGroup>('/api/system/settings/company/logo', { method: 'DELETE' }),
};
