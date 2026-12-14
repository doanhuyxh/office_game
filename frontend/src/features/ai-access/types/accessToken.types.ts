export type AccessTokenStatus = 'Active' | 'Expired' | 'Revoked';

/** Khớp AccessTokenDto (back-end Identity). */
export interface IAccessToken {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  status: AccessTokenStatus;
}

export interface ICreateAccessToken {
  name: string;
  expiresInDays: number;
  /** Mật khẩu hiện tại hoặc mã 2FA 6 số (BE bỏ qua nếu vừa đăng nhập ≤ 10 phút). */
  confirm?: string;
}

/** `token` chỉ trả về MỘT lần lúc tạo. */
export interface IAccessTokenCreated {
  accessToken: IAccessToken;
  token: string;
}

/** Ứng dụng đã kết nối qua OAuth (GrantDto). */
export interface IGrant {
  id: string;
  clientName: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
  status: AccessTokenStatus;
  /** Thiết bị lúc bấm "Cho phép" (TEST-290): nhãn BE suy từ User-Agent + IP + UA đầy đủ; null = kết nối cũ. */
  createdDevice?: string | null;
  createdIp?: string | null;
  createdUserAgent?: string | null;
  /** Thiết bị lần dùng cuối (cập nhật tối đa mỗi 5 phút). */
  lastDevice?: string | null;
  lastIp?: string | null;
  lastUserAgent?: string | null;
}

/** HR: kết nối AI đang hoạt động của cả công ty (AiConnectionDto). */
export interface IAiConnection {
  kind: 'token' | 'app';
  id: string;
  userId: string;
  userName: string;
  fullName: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
}

/** Một request của trợ lý AI (AiRequestDto, module Audit). */
export interface IAiRequest {
  id: string;
  occurredAt: string;
  userId: string;
  userName: string | null;
  fullName: string | null;
  clientName: string;
  viaOAuth: boolean;
  tool: string | null;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  /** IP của client AI (Mcp chuyển tiếp qua X-Forwarded-For); null = bản ghi cũ / không xác định. */
  ip?: string | null;
  /** Nhãn thiết bị BE suy từ User-Agent (TEST-290) + UA đầy đủ (đã bóc phần bọc OfficeHub.Mcp); null = bản ghi cũ. */
  device?: string | null;
  userAgent?: string | null;
  /** JSON tóm tắt nội dung lệnh ghi (đã cắt + che trường nhạy cảm); chỉ có trong 7 ngày gần nhất. */
  requestSummary?: string | null;
}

export interface IAuthorizeInfo {
  clientId: string;
  clientName: string;
  redirectUri: string;
  redirectHost: string;
  clientCreatedAt: string;
}

/** Lỗi trang đồng ý: có `redirectTo` = trả lỗi về ứng dụng được. */
export interface IAuthorizeError {
  error: string;
  message: string;
  redirectTo: string | null;
}

/** Một lần gửi webhook (WebhookDeliveryDto, module Notification). */
export interface IWebhookDelivery {
  id: string;
  event: string;
  status: 'Pending' | 'Sent' | 'Failed';
  attempts: number;
  responseStatus: number | null;
  error: string | null;
  createdAt: string;
  sentAt: string | null;
}

/** Webhook cá nhân (WebhookDto): configured = false → chưa đặt. */
export interface IWebhook {
  configured: boolean;
  url: string | null;
  enabled: boolean;
  createdAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  consecutiveFailures: number;
  recent: IWebhookDelivery[];
}
