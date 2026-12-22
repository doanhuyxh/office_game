export type AccessTokenStatus = 'Active' | 'Expired' | 'Revoked';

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
  confirm?: string;
}

export interface IAccessTokenCreated {
  accessToken: IAccessToken;
  token: string;
}

export interface IGrant {
  id: string;
  clientName: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
  status: AccessTokenStatus;
  createdDevice?: string | null;
  createdIp?: string | null;
  createdUserAgent?: string | null;
  lastDevice?: string | null;
  lastIp?: string | null;
  lastUserAgent?: string | null;
}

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
  ip?: string | null;
  device?: string | null;
  userAgent?: string | null;
  requestSummary?: string | null;
}

export interface IAuthorizeInfo {
  clientId: string;
  clientName: string;
  redirectUri: string;
  redirectHost: string;
  clientCreatedAt: string;
}

export interface IAuthorizeError {
  error: string;
  message: string;
  redirectTo: string | null;
}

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
