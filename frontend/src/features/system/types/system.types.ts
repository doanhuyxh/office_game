export interface ISystemLink {
  key: 'docs' | 'logs' | 'mail' | string; name: string; url: string | null; note: string;
  /** Nhúng được vào trang (iframe): true / false / null = chưa kiểm tra được. */
  embeddable: boolean | null;
  embedNote: string | null;
}
export interface IHealthItem { name: string; status: 'Healthy' | 'Degraded' | 'Unhealthy' | string; detail: string | null; durationMs: number }
export interface ISmtpInfo { host: string; port: number; useSsl: boolean; username: string | null; fromEmail: string; fromName: string }
export interface ISystemInfo {
  environment: string; version: string; serverTime: string; timeZone: string; startedAt: string;
  seqEnabled: boolean; sentryEnabled: boolean; links: ISystemLink[]; smtp: ISmtpInfo; health: IHealthItem[];
  resources: IServerResources;
}

/** Mức cảnh báo do back-end tính: < 80% ok, 80–90% warn, ≥ 90% danger. */
export type ResourceLevel = 'ok' | 'warn' | 'danger';
/** CPU / RAM / ổ cứng của máy chạy container Api (TEST-124); null = không đọc được (dev Windows / macOS…). Byte. */
export interface IServerResources {
  cpu: { cores: number; percent: number | null; level: ResourceLevel | null; load: number[] | null };
  memory: {
    totalBytes: number | null; usedBytes: number | null; availableBytes: number | null; percent: number | null; level: ResourceLevel | null;
    processBytes: number; containerLimitBytes: number | null;
  };
  disks: { path: string; totalBytes: number; usedBytes: number; freeBytes: number; percent: number; level: ResourceLevel }[];
}

/** Báo cáo dung lượng S3 (GET /api/system/storage). Bytes = byte; prefix nhóm tính sau KeyPrefix. */
export interface IStorageGroup { bucket: string; prefix: string; label: string; objects: number; bytes: number; lastModified: string | null }
export interface IStorageObject { bucket: string; key: string; bytes: number; lastModified: string | null; storageClass: string }
export interface IStorageCount { key: string; label: string; objects: number; bytes: number }
export interface IStorageReport {
  generatedAt: string; keyPrefix: string; buckets: string[]; totalObjects: number; totalBytes: number; truncated: boolean;
  estimatedUsdPerMonth: number; groups: IStorageGroup[]; byClass: IStorageCount[]; monthly: IStorageCount[]; largest: IStorageObject[];
}

/** Tab Vận hành (GET /api/system/ops). */
/** timeZone = múi giờ nghiệp vụ của server (Office__TimeZone); utcOffset vd "+07:00". */
export interface IBuildInfo {
  commit: string | null; builtAt: string | null; assemblyVersion: string; startedAt: string; environment: string; timeZone?: string; utcOffset?: string; version?: string;
}
export interface IBackupItem { kind: 'db' | 'keys' | string; latestKey: string | null; latestAt: string | null; latestBytes: number | null; count: number; totalBytes: number }
export interface IBackupStatus {
  status: 'ok' | 'stale' | 'missing' | 'unconfigured' | 'error' | string; bucket: string | null; prefix: string | null; message: string | null; items: IBackupItem[];
}
export interface IEmailFailure { id: string; to: string | null; title: string; category: string; attempts: number; error: string | null; createdAt: string; gaveUp: boolean }
export interface IEmailQueue {
  pending: number; oldestPendingAt: string | null; retrying: number; sent24h: number; failed: number; skipped30d: number; lastSentAt: string | null;
  recentFailures: IEmailFailure[];
}
export interface IJobStatus {
  key: string; name: string; intervalMinutes: number; lastStartedAt: string | null; lastFinishedAt: string | null; lastDurationMs: number | null;
  lastSucceeded: boolean | null; lastError: string | null; lastErrorAt: string | null; runs: number; failures: number; running: boolean;
  status: 'ok' | 'late' | 'failing' | 'waiting' | string;
}
export interface IOpsReport { generatedAt: string; build: IBuildInfo; backup: IBackupStatus; email: IEmailQueue; jobs: IJobStatus[] }

/**
 * Nhóm cấu hình hệ thống (GET /api/system/settings, TEST-41). source = 'db' (lưu trên trang) | 'env' (chưa lưu, đọc .env)
 * | 'default' (chưa lưu, nhóm không có .env — bảo mật: giá trị mặc định). secrets: chỉ cho biết đã đặt chưa.
 */
export type SettingsGroupKey = 's3' | 'smtp' | 'fcm' | 'office_ips' | 'telegram' | 'youtube' | 'two_factor' | 'session' | 'password' | 'company';
export type SettingsValue = string | number | boolean | null | ISettingsIpRange[];
export interface ISettingsIpRange { cidr: string; note: string | null }
export interface ISettingsGroup {
  group: SettingsGroupKey; name: string; source: 'db' | 'env' | 'default'; updatedAt: string | null; updatedBy: string | null;
  values: Record<string, SettingsValue>; secrets: Record<string, boolean>;
}
/** secrets: để trống / bỏ qua = giữ giá trị cũ; clearSecrets: xoá hẳn. */
export interface ISaveSettingsRequest { values: Record<string, SettingsValue>; secrets?: Record<string, string>; clearSecrets?: string[] }
/** TEST-299: kết quả dò quyền hạn của khoá YouTube (gọi thử từng API — không phải cấu hình đầy đủ của khoá). */
export type YouTubeKeyProbeStatus = 'Allowed' | 'KeyBlocked' | 'ServiceDisabled' | 'IpBlocked' | 'RefererBlocked' | 'AppBlocked' | 'Unknown';
export interface IYouTubeKeyApiProbe { api: string; name: string; call: string; status: YouTubeKeyProbeStatus; label: string; note: string | null }
export interface IYouTubeKeyScope {
  apis: IYouTubeKeyApiProbe[]; verdict: 'warning' | 'ok' | 'info'; summary: string; notes: string[]; consoleUrl: string;
}
/** keyScope: chỉ nhóm YouTube khi kiểm tra đạt (TEST-299). */
export interface ISettingsTestResult { ok: boolean; message: string; keyScope?: IYouTubeKeyScope | null }
/** to: SMTP — email nhận thư thử (trống = email của bạn). */
export interface ISettingsTestRequest { to?: string }

/** Kênh thông báo (GET /api/system/notification-channels, TEST-43). Không có giá trị bí mật. */
export interface IChannelUse { key: string; label: string }
export interface INotificationChannel {
  key: 'bell' | 'email' | 'push' | 'webhook' | 'telegram' | string;
  name: string; description: string; configured: boolean; enabled: boolean;
  /** builtin · db · env · user (mỗi người tự cài) · none */
  source: 'builtin' | 'db' | 'env' | 'user' | 'none' | string;
  /** Khung ở tab Cấu hình (s3 / smtp / fcm / telegram); null = không có. */
  configGroup: SettingsGroupKey | null;
  health: 'ok' | 'error' | 'off' | string;
  usedBy: IChannelUse[];
  lastSuccessAt: string | null; lastFailureAt: string | null; lastError: string | null; detail: string | null;
  /** Số liệu chỉ trong RAM, tính từ lúc này (Api khởi động). */
  statsSince: string | null;
}

/** Danh mục sự kiện thông báo theo nhóm (GET /api/system/notification-channels/events, TEST-59) — back-end giữ danh mục duy nhất. */
export type NotificationChannelKey = 'bell' | 'email' | 'push' | 'webhook' | 'telegram';
/** note: điều kiện gửi qua kênh này (vd email chỉ khi duyệt bước cuối). */
export interface IEventChannel { channel: NotificationChannelKey | string; note: string | null }
export interface INotificationEvent { key: string; title: string; description: string; category: string | null; channels: IEventChannel[] }
export interface INotificationEventGroup { key: string; name: string; events: INotificationEvent[] }
