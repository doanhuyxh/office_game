export type WebhookHost = 'Api' | 'Realtime' | 'Mcp';

export interface IWebhookParam {
  name: string;
  in: string;
  type: string;
  required: boolean;
  description: string;
}

export interface IWebhook {
  id: string;
  group: string;
  title: string;
  description: string;
  host: WebhookHost;
  method: string;
  path: string;
  caller: string;
  exposure: string;
  auth: string;
  authHeader: string | null;
  authSettings: string[];
  params: IWebhookParam[];
  response: string;
  limits: string | null;
  sources: string[];
}

export interface IWebhookExcluded {
  path: string;
  reason: string;
  sources: string[];
}

export interface IWebhookCatalog {
  items: IWebhook[];
  excluded: IWebhookExcluded[];
}
