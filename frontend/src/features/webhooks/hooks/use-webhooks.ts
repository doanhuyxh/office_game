import { useQuery } from '@tanstack/react-query';
import { webhookKeys, webhooksApi } from '../api/webhooks.api';

export const useWebhookCatalog = () => useQuery({ queryKey: webhookKeys.catalog, queryFn: webhooksApi.catalog, staleTime: Infinity });
