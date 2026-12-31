import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authKeys, sessionApi } from '../api/auth.api';

export const useSessions = () => useQuery({ queryKey: authKeys.sessions, queryFn: sessionApi.list, refetchOnMount: 'always' });

export function useRevokeSessions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, confirm }: { id: string | null; confirm?: string }) => {
      if (id === null) return (await sessionApi.revokeOthers(confirm)).revoked;
      await sessionApi.revoke(id, confirm);
      return 1;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: authKeys.sessions }),
  });
}
