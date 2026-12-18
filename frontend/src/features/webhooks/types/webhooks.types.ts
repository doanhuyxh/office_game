/** Khớp `WebhookCatalogDto` ở BE (`GET /api/system/webhooks`, chỉ quản trị viên). */
export type WebhookHost = 'Api' | 'Realtime' | 'Mcp';

export interface IWebhookParam {
  name: string;
  /** path | query | header | body | form */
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
  /** Ai gọi vào (trình duyệt, bot runner, host Realtime…). */
  caller: string;
  /** Công khai qua nginx hay chỉ mạng nội bộ. */
  exposure: string;
  auth: string;
  authHeader: string | null;
  /** Tên biến `.env` chứa khoá (không bao giờ có giá trị). */
  authSettings: string[];
  params: IWebhookParam[];
  response: string;
  limits: string | null;
  /** File khai báo endpoint, tương đối `backend/src`. */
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
