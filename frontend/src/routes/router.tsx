import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  notFound,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import { guestOnly, requireAuth, requireSession, requireTwoFactorSetup } from '@/routes/guards';
import { MainLayout } from '@/components/layout/MainLayout';
import { Spinner } from '@/components/feedback/Spinner';
import { AcceptInviteForm, ChangePasswordForm, ForgotPasswordForm, LoginForm, ResetPasswordForm, TwoFactorSetupPage } from '@/features/auth';
import { ThemeAccountSync } from '@/features/appearance';
import { PATHS } from '@/config/paths';
import { Forbidden } from '@/components/feedback/Forbidden';
import { NotFoundPage } from '@/components/feedback/NotFoundPage';
import { ErrorPage } from '@/components/feedback/error-page';
import { canAccessPage, PAGE_ROLES } from '@/config/access';

const root = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet });

const returnUrlSearch = (s: Record<string, unknown>): { returnUrl?: string } => ({
  returnUrl: typeof s.returnUrl === 'string' ? s.returnUrl : undefined,
});

const login = createRoute({
  getParentRoute: () => root,
  path: PATHS.login,
  validateSearch: returnUrlSearch,
  beforeLoad: ({ context }) => guestOnly(context.queryClient),
  component: LoginForm,
});

const changePassword = createRoute({
  getParentRoute: () => root,
  path: PATHS.changePassword,
  validateSearch: returnUrlSearch,
  beforeLoad: ({ context }) => requireSession(context.queryClient),
  component: ChangePasswordForm,
});

const setupTwoFactor = createRoute({
  getParentRoute: () => root,
  path: PATHS.setupTwoFactor,
  validateSearch: returnUrlSearch,
  beforeLoad: ({ context, location }) => requireTwoFactorSetup(context.queryClient, location.href),
  component: TwoFactorSetupPage,
});

const forgotPassword = createRoute({
  getParentRoute: () => root,
  path: PATHS.forgotPassword,
  beforeLoad: ({ context }) => guestOnly(context.queryClient),
  component: ForgotPasswordForm,
});

const tokenSearch = (s: Record<string, unknown>): { uid?: string; token?: string } => ({
  uid: typeof s.uid === 'string' ? s.uid : undefined,
  token: typeof s.token === 'string' ? s.token : undefined,
});
const acceptInvite = createRoute({ getParentRoute: () => root, path: PATHS.acceptInvite, validateSearch: tokenSearch, component: AcceptInviteForm });
const resetPassword = createRoute({ getParentRoute: () => root, path: PATHS.resetPassword, validateSearch: tokenSearch, component: ResetPasswordForm });
const uploadLink = createRoute({
  getParentRoute: () => root,
  path: PATHS.uploadLink,
  component: lazyRouteComponent(() => import('@/features/upload-link/page'), 'UploadLinkPage'),
});

const wikiShare = createRoute({
  getParentRoute: () => root,
  path: PATHS.wikiShare,
  validateSearch: (s: Record<string, unknown>): { page?: string } => ({ page: typeof s.page === 'string' && s.page ? s.page : undefined }),
  component: lazyRouteComponent(() => import('@/features/wiki-share/page'), 'WikiSharePage'),
});

const protectedRoute = createRoute({
  getParentRoute: () => root,
  id: 'protected',
  beforeLoad: async ({ context, location }) => ({ me: await requireAuth(context.queryClient, location.href) }),
  component: () => (
    <>
      <ThemeAccountSync />
      <Outlet />
    </>
  ),
});

const office = createRoute({
  getParentRoute: () => protectedRoute,
  path: PATHS.office,
  component: lazyRouteComponent(() => import('@/features/office/page'), 'OfficePage'),
});

const oauthAuthorize = createRoute({
  getParentRoute: () => protectedRoute,
  path: PATHS.oauthAuthorize,
  component: lazyRouteComponent(() => import('@/features/ai-access/page'), 'OAuthConsentPage'),
});

const main = createRoute({
  getParentRoute: () => protectedRoute, id: 'main', component: MainLayout,
  errorComponent: ({ error }) => <ErrorPage error={error} />,
  notFoundComponent: ({ data }) => ((data as { forbidden?: boolean } | undefined)?.forbidden ? <Forbidden /> : <NotFoundPage />),
});

const page = <const P extends string>(path: P, load: Parameters<typeof lazyRouteComponent>[0], exportName: string) =>
  createRoute({
    getParentRoute: () => main, path,
    component: lazyRouteComponent(load, exportName),
    ...(PAGE_ROLES[path] && {
      beforeLoad: ({ context }: { context: { me: { roles: string[] } } }) => {
        if (!canAccessPage(context.me.roles, path)) throw notFound({ data: { forbidden: true } });
      },
    }),
  });

const newsPost = createRoute({
  getParentRoute: () => main,
  path: '/news/$postId',
  validateSearch: (s: Record<string, unknown>): { comment?: string } => ({ comment: typeof s.comment === 'string' ? s.comment : undefined }),
  component: lazyRouteComponent(() => import('@/features/news/page'), 'PostPage'),
});

const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
const projectDetail = createRoute({
  getParentRoute: () => main,
  path: '/projects/$projectId',
  validateSearch: (s: Record<string, unknown>): { tab?: string; task?: string; comment?: string } => ({ tab: str(s.tab), task: str(s.task), comment: str(s.comment) }),
  loader: ({ context, params, location }) => {
    const search = location.search as { tab?: string; task?: string };
    const tasks = !search.tab || search.tab === 'tasks' || !!search.task;
    void import('@/features/projects').then((m) => m.prefetchProject(context.queryClient, params.projectId, tasks)).catch(() => undefined);
  },
  component: lazyRouteComponent(() => import('@/features/projects/page'), 'ProjectDetailPage'),
});

const employeeDetail = createRoute({
  getParentRoute: () => main,
  path: PATHS.employeeDetail,
  validateSearch: (s: Record<string, unknown>): { tab?: string } => ({ tab: str(s.tab) }),
  beforeLoad: ({ context }) => {
    if (!canAccessPage(context.me.roles, PATHS.employeeDetail)) throw notFound({ data: { forbidden: true } });
  },
  component: lazyRouteComponent(() => import('@/features/employees/page'), 'EmployeeDetailPage'),
});

const socialLegacy = createRoute({
  getParentRoute: () => main,
  path: PATHS.social,
  beforeLoad: () => { throw redirect({ to: PATHS.socialFacebook, replace: true }); },
});

const SALES_TABS: Record<string, string> = {
  customers: PATHS.salesCustomers, opportunities: PATHS.salesOpportunities, quotes: PATHS.salesQuotes,
  contracts: PATHS.salesContracts, receivables: PATHS.salesReceivables,
};
const salesLegacy = createRoute({
  getParentRoute: () => main,
  path: PATHS.sales,
  validateSearch: (s: Record<string, unknown>): { tab?: string; customer?: string } => ({ tab: str(s.tab), customer: str(s.customer) }),
  beforeLoad: ({ search }) => {
    const to = (search.tab && SALES_TABS[search.tab]) || PATHS.salesCustomers;
    throw redirect({ to, search: (search.customer ? { customer: search.customer } : {}) as never, replace: true });
  },
});

const routeTree = root.addChildren([
  login,
  changePassword,
  setupTwoFactor,
  forgotPassword,
  acceptInvite,
  resetPassword,
  uploadLink,
  wikiShare,
  protectedRoute.addChildren([
    office,
    oauthAuthorize,
    main.addChildren([
      page(PATHS.dashboard, () => import('@/features/dashboard/page'), 'Dashboard'),
      page(PATHS.attendance, () => import('@/features/attendance/page'), 'AttendancePage'),
      page(PATHS.leave, () => import('@/features/leave/page'), 'LeavePage'),
      page(PATHS.approvals, () => import('@/features/approvals/page'), 'ApprovalsPage'),
      page(PATHS.meetings, () => import('@/features/meetings/page'), 'MeetingsPage'),
      page(PATHS.documents, () => import('@/features/documents/page'), 'DocumentsPage'),
      page(PATHS.assets, () => import('@/features/assets/page'), 'AssetsPage'),
      page(PATHS.assetsYoutubeChannel, () => import('@/features/assets/page'), 'YouTubeChannelPage'),
      socialLegacy,
      page(PATHS.socialFacebook, () => import('@/features/social/page'), 'FacebookPostsPage'),
      page(PATHS.socialFacebookPage, () => import('@/features/social/page'), 'FacebookPageDetailPage'),
      page(PATHS.socialZaloOa, () => import('@/features/social/page'), 'ZaloOaPage'),
      page(PATHS.socialTiktok, () => import('@/features/social/page'), 'TiktokPage'),
      page(PATHS.socialYoutube, () => import('@/features/social/page'), 'YouTubeChannelsPage'),
      page(PATHS.finance, () => import('@/features/finance/page'), 'FinancePage'),
      salesLegacy,
      page(PATHS.salesCustomers, () => import('@/features/sales/page'), 'SalesCustomersPage'),
      page(PATHS.salesOpportunities, () => import('@/features/sales/page'), 'SalesOpportunitiesPage'),
      page(PATHS.salesQuotes, () => import('@/features/sales/page'), 'SalesQuotesPage'),
      page(PATHS.salesContracts, () => import('@/features/sales/page'), 'SalesContractsPage'),
      page(PATHS.salesReceivables, () => import('@/features/sales/page'), 'SalesReceivablesPage'),
      page(PATHS.projects, () => import('@/features/projects/page'), 'ProjectsPage'),
      page(PATHS.employees, () => import('@/features/employees/page'), 'EmployeesPage'),
      employeeDetail,
      page(PATHS.contracts, () => import('@/features/contracts/page'), 'ContractsPage'),
      page(PATHS.reports, () => import('@/features/reports/page'), 'ReportsPage'),
      page(PATHS.audit, () => import('@/features/audit/page'), 'AuditPage'),
      page(PATHS.payroll, () => import('@/features/payroll/page'), 'PayrollPage'),
      page(PATHS.payslips, () => import('@/features/payroll/page'), 'PayslipsPage'),
      page(PATHS.profile, () => import('@/features/profile/page'), 'ProfilePage'),
      page(PATHS.notifications, () => import('@/features/notifications/page'), 'NotificationsPage'),
      page(PATHS.chat, () => import('@/features/chat/page'), 'ChatPage'),
      page(PATHS.news, () => import('@/features/news/page'), 'NewsPage'),
      newsPost,
      projectDetail,
      page(PATHS.aiAccess, () => import('@/features/ai-access/page'), 'AiAccessPage'),
      page(PATHS.mcpTools, () => import('@/features/mcp-tools/page'), 'McpToolsPage'),
      page(PATHS.salesWebhooks, () => import('@/features/sales/page'), 'SalesWebhooksPage'),
      page(PATHS.system, () => import('@/features/system/page'), 'SystemPage'),
      page(PATHS.webhooks, () => import('@/features/webhooks/page'), 'WebhooksPage'),
    ]),
  ]),
]);

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    defaultPendingComponent: Spinner,
    defaultPendingMs: 200,
    defaultNotFoundComponent: NotFoundPage,
    defaultErrorComponent: ({ error }) => <ErrorPage error={error} fullScreen />,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
