import { ApiError, http, httpPost } from '@/services/api-client';
import type {
  IChangePasswordRequest, ILoginRequest, IPasswordPolicy, ISessionList, ILoginTwoFactorRequest, IMe, IRecoveryCodes, IResetPasswordRequest, ITwoFactorSetup, ITwoFactorStatus,
} from '../types/auth.types';
import { signedInMarker } from '../utils/signedInMarker';

export const authKeys = {
  me: ['auth', 'me'] as const,
  twoFactor: ['auth', '2fa'] as const,
  passwordPolicy: ['auth', 'password-policy'] as const,
  sessions: ['sessions'] as const,
};

const remember = (me: IMe) => {
  signedInMarker.set();
  return me;
};

export const authApi = {
  me: async (): Promise<IMe | null> => {
    try {
      return remember(await http<IMe>('/api/auth/me'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  },
  login: (body: ILoginRequest) => httpPost<IMe>('/api/auth/login', { rememberMe: true, ...body }).then(remember),
  loginTwoFactor: (body: ILoginTwoFactorRequest) => httpPost<IMe>('/api/auth/login/2fa', { rememberMe: true, ...body }).then(remember),
  logout: () => {
    signedInMarker.clear();
    return httpPost<void>('/api/auth/logout');
  },
  changePassword: (body: IChangePasswordRequest) => httpPost<void>('/api/auth/change-password', body),
  forgotPassword: (email: string) => httpPost<void>('/api/auth/forgot-password', { email }),
  resetPassword: (body: IResetPasswordRequest) => httpPost<void>('/api/auth/reset-password', body),
  passwordPolicy: () => http<IPasswordPolicy>('/api/auth/password-policy'),
};

export const twoFactorApi = {
  status: () => http<ITwoFactorStatus>('/api/auth/2fa/status'),
  setup: (reset = false) => httpPost<ITwoFactorSetup>('/api/auth/2fa/setup', { reset }),
  enable: (code: string) => httpPost<IRecoveryCodes>('/api/auth/2fa/enable', { code }),
  disable: (currentPassword: string, code: string) => httpPost<void>('/api/auth/2fa/disable', { currentPassword, code }),
  regenerateRecoveryCodes: (code: string) => httpPost<IRecoveryCodes>('/api/auth/2fa/recovery-codes', { code }),
};

export const sessionApi = {
  list: () => http<ISessionList>('/api/auth/sessions'),
  revoke: (id: string, confirm?: string) => http<void>(`/api/auth/sessions/${id}`, { method: 'DELETE', body: JSON.stringify({ confirm }) }),
  revokeOthers: (confirm?: string) => httpPost<{ revoked: number }>('/api/auth/sessions/revoke-others', { confirm }),
};
