import { http } from '@/services/api-client';
import type { IWebhookCatalog } from '../types/webhooks.types';

export const webhookKeys = { catalog: ['webhooks', 'catalog'] as const };

export const webhooksApi = {
  /** Chỉ quản trị viên (back-end kiểm tra). Danh mục tĩnh — không đổi trong lúc chạy. */
  catalog: () => http<IWebhookCatalog>('/api/system/webhooks'),
};
