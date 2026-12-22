import { http } from '@/services/api-client';
import type { IWebhookCatalog } from '../types/webhooks.types';

export const webhookKeys = { catalog: ['webhooks', 'catalog'] as const };

export const webhooksApi = {
  catalog: () => http<IWebhookCatalog>('/api/system/webhooks'),
};
