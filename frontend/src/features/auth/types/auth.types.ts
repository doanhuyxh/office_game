export interface IMe {
  id: string;
  userName: string;
  email: string | null;
  fullName: string;
  roles: string[];
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  mustSetupTwoFactor: boolean;
  avatar?: unknown;
  isBot?: boolean;
}

export interface ILoginRequest {
  login: string;
  password: string;
  rememberMe?: boolean;
}

export interface IResetPasswordRequest {
  userId: string;
  token: string;
  newPassword: string;
}

export interface IChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface ILoginTwoFactorRequest {
  code: string;
  isRecoveryCode?: boolean;
  rememberMe?: boolean;
}

export interface ITwoFactorStatus {
  enabled: boolean;
  required: boolean;
  recoveryCodesLeft: number;
}

export interface ITwoFactorSetup {
  sharedKey: string;
  authenticatorUri: string;
}

export interface IRecoveryCodes {
  recoveryCodes: string[];
}

export interface IPasswordPolicy {
  minLength: number; requireDigit: boolean; requireLowercase: boolean; requireUppercase: boolean; requireNonAlphanumeric: boolean;
  description: string;
}

export interface ISession {
  id: string;
  browser: string | null;
  os: string | null;
  userAgent: string | null;
  ip: string | null;
  signedInAt: string;
  lastSeenAt: string;
  current: boolean;
}

export interface ISessionList {
  confirmRequired: boolean;
  maxDevices: number;
  sessions: ISession[];
}
