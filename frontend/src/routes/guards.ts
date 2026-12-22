import type { QueryClient } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';
import { meQuery, type IMe } from '@/features/auth';
import { PATHS } from '@/config/paths';

export async function requireAuth(queryClient: QueryClient, href: string): Promise<IMe> {
  const me = await queryClient.fetchQuery(meQuery);
  if (!me) throw redirect({ to: PATHS.login, search: { returnUrl: href } });
  if (me.mustChangePassword) throw redirect({ to: PATHS.changePassword, search: { returnUrl: href } });
  if (me.mustSetupTwoFactor) throw redirect({ to: PATHS.setupTwoFactor, search: { returnUrl: href } });
  return me;
}

export async function requireTwoFactorSetup(queryClient: QueryClient, href: string): Promise<IMe> {
  const me = await requireSession(queryClient);
  if (me.mustChangePassword) throw redirect({ to: PATHS.changePassword, search: { returnUrl: href } });
  return me;
}

export async function requireSession(queryClient: QueryClient): Promise<IMe> {
  const me = await queryClient.fetchQuery(meQuery);
  if (!me) throw redirect({ to: PATHS.login });
  return me;
}

export async function guestOnly(queryClient: QueryClient) {
  const me = await queryClient.fetchQuery(meQuery);
  if (me && !me.mustChangePassword && !me.mustSetupTwoFactor) throw redirect({ to: PATHS.dashboard });
}
