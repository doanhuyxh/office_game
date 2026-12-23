import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi, authKeys, twoFactorApi } from '../api/auth.api';
import type { ILoginTwoFactorRequest } from '../types/auth.types';

export function useLoginTwoFactor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ILoginTwoFactorRequest) => authApi.loginTwoFactor(body),
    onSuccess: (me) => qc.setQueryData(authKeys.me, me),
  });
}

export const useTwoFactorStatus = () => useQuery({ queryKey: authKeys.twoFactor, queryFn: twoFactorApi.status });

export const useTwoFactorSetup = () => useMutation({ mutationFn: (reset: boolean) => twoFactorApi.setup(reset) });

function useInvalidateAuth() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: authKeys.me }), qc.invalidateQueries({ queryKey: authKeys.twoFactor }), qc.invalidateQueries({ queryKey: ['org'] })]);
}

export function useEnableTwoFactor() {
  const invalidate = useInvalidateAuth();
  return useMutation({ mutationFn: (code: string) => twoFactorApi.enable(code), onSuccess: invalidate });
}

export function useDisableTwoFactor() {
  const invalidate = useInvalidateAuth();
  return useMutation({
    mutationFn: (v: { currentPassword: string; code: string }) => twoFactorApi.disable(v.currentPassword, v.code),
    onSuccess: invalidate,
  });
}

export function useRegenerateRecoveryCodes() {
  const invalidate = useInvalidateAuth();
  return useMutation({ mutationFn: (code: string) => twoFactorApi.regenerateRecoveryCodes(code), onSuccess: invalidate });
}
