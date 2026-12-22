export interface ISystemLink {
  key: 'docs' | 'logs' | 'mail' | string; name: string; url: string | null; note: string;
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

export type ResourceLevel = 'ok' | 'warn' | 'danger';
export interface IServerResources {
  cpu: { cores: number; percent: number | null; level: ResourceLevel | null; load: number[] | null };
  memory: {
    totalBytes: number | null; usedBytes: number | null; availableBytes: number | null; percent: number | null; level: ResourceLevel | null;
    processBytes: number; containerLimitBytes: number | null;
  };
  disks: { path: string; totalBytes: number; usedBytes: number; freeBytes: number; percent: number; level: ResourceLevel }[];
}

export interface IStorageGroup { bucket: string; prefix: string; label: string; objects: number; bytes: number; lastModified: string | null }
export interface IStorageObject { bucket: string; key: string; bytes: number; lastModified: string | null; storageClass: string }
export interface IStorageCount { key: string; label: string; objects: number; bytes: number }
export interface IStorageReport {
  generatedAt: string; keyPrefix: string; buckets: string[]; totalObjects: number; totalBytes: number; truncated: boolean;
  estimatedUsdPerMonth: number; groups: IStorageGroup[]; byClass: IStorageCount[]; monthly: IStorageCount[]; largest: IStorageObject[];
}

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

export type SettingsGroupKey = 's3' | 'smtp' | 'fcm' | 'office_ips' | 'telegram' | 'youtube' | 'two_factor' | 'session' | 'password' | 'company';
export type SettingsValue = string | number | boolean | null | ISettingsIpRange[];
export interface ISettingsIpRange { cidr: string; note: string | null }
export interface ISettingsGroup {
  group: SettingsGroupKey; name: string; source: 'db' | 'env' | 'default'; updatedAt: string | null; updatedBy: string | null;
  values: Record<string, SettingsValue>; secrets: Record<string, boolean>;
}
export interface ISaveSettingsRequest { values: Record<string, SettingsValue>; secrets?: Record<string, string>; clearSecrets?: string[] }
export type YouTubeKeyProbeStatus = 'Allowed' | 'KeyBlocked' | 'ServiceDisabled' | 'IpBlocked' | 'RefererBlocked' | 'AppBlocked' | 'Unknown';
export interface IYouTubeKeyApiProbe { api: string; name: string; call: string; status: YouTubeKeyProbeStatus; label: string; note: string | null }
export interface IYouTubeKeyScope {
  apis: IYouTubeKeyApiProbe[]; verdict: 'warning' | 'ok' | 'info'; summary: string; notes: string[]; consoleUrl: string;
}
export interface ISettingsTestResult { ok: boolean; message: string; keyScope?: IYouTubeKeyScope | null }
export interface ISettingsTestRequest { to?: string }

export interface IChannelUse { key: string; label: string }
export interface INotificationChannel {
  key: 'bell' | 'email' | 'push' | 'webhook' | 'telegram' | string;
  name: string; description: string; configured: boolean; enabled: boolean;
  source: 'builtin' | 'db' | 'env' | 'user' | 'none' | string;
  configGroup: SettingsGroupKey | null;
  health: 'ok' | 'error' | 'off' | string;
  usedBy: IChannelUse[];
  lastSuccessAt: string | null; lastFailureAt: string | null; lastError: string | null; detail: string | null;
  statsSince: string | null;
}

export type NotificationChannelKey = 'bell' | 'email' | 'push' | 'webhook' | 'telegram';
export interface IEventChannel { channel: NotificationChannelKey | string; note: string | null }
export interface INotificationEvent { key: string; title: string; description: string; category: string | null; channels: IEventChannel[] }
export interface INotificationEventGroup { key: string; name: string; events: INotificationEvent[] }
