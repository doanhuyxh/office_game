import { useEffect, useRef } from 'react';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, useRouterState } from '@tanstack/react-router';
import { ThemeProvider } from '@/context/theme-provider';
import { toast } from 'sonner';
import { ConfirmHost } from '@/components/common/confirm-dialog';
import { Toaster } from '@/components/common/sonner';
import { authKeys } from '@/features/auth';
import { useBrandingTitle } from '@/features/branding';
import { PATHS } from '@/config/paths';
import { ApiError } from '@/services/api-client';
import { useApiDown } from '@/services/maintenance';
import { MaintenancePage } from '@/components/feedback/maintenance-page';
import { createAppRouter } from '@/routes/router';
import { useBlockContextMenu } from '@/hooks/useBlockContextMenu';
import { useToastPosition } from '@/utils/toast-preference';

function onUnauthorized(err: unknown) {
  if (!(err instanceof ApiError) || err.status !== 401) return;
  if (location.pathname === PATHS.login) return;
  queryClient.setQueryData(authKeys.me, null);
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== authKeys.me[0] });
  void router.navigate({ to: PATHS.login, search: { returnUrl: location.pathname + location.search } });
}

function onTwoFactorRequired(err: unknown) {
  if (!(err instanceof ApiError) || err.status !== 403) return false;
  const to = err.problem.title === '2fa_setup_required' ? PATHS.setupTwoFactor
    : err.problem.title === 'password_change_required' ? PATHS.changePassword : null;
  if (!to) return false;
  if (location.pathname !== to) {
    void queryClient.invalidateQueries({ queryKey: authKeys.me });
    void router.navigate({ to, search: { returnUrl: location.pathname + location.search } });
  }
  return true;
}

function onQueryError(err: unknown, query?: { meta?: Record<string, unknown> }) {
  onUnauthorized(err);
  if (onTwoFactorRequired(err)) return;
  if (query?.meta?.quiet) return;
  if (err instanceof ApiError && err.status === 403)
    toast.error(err.problem.detail ?? 'Bạn không có quyền xem dữ liệu này', { id: 'forbidden' });
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: (n, err) => !(err instanceof ApiError && (err.status === 401 || err.status === 403)) && n < 1, refetchOnWindowFocus: false } },
  queryCache: new QueryCache({ onError: (err, query) => onQueryError(err, query) }),
  mutationCache: new MutationCache({ onError: (err) => { onUnauthorized(err); onTwoFactorRequired(err); } }),
});
const router = createAppRouter(queryClient);

function MaintenanceGate() {
  const down = useApiDown();
  const wasDown = useRef(false);
  useEffect(() => {
    if (wasDown.current && !down) void queryClient.refetchQueries({ type: 'active' });
    wasDown.current = down;
  }, [down]);
  return down ? <MaintenancePage /> : null;
}

function BrandingTitle() {
  useBrandingTitle();
  return null;
}

function AppToaster() {
  const [position] = useToastPosition();
  const inOffice = useRouterState({ router, select: (s) => s.location.pathname === PATHS.office || s.location.pathname.startsWith(`${PATHS.office}/`) });
  const effective = inOffice ? (position.replace('bottom-', 'top-') as typeof position) : position;
  return <Toaster position={effective} richColors closeButton />;
}

export function App() {
  useBlockContextMenu();
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <AppToaster />
        <ConfirmHost />
        <MaintenanceGate />
        <BrandingTitle />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
