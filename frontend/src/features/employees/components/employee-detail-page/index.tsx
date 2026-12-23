import { Component, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { AlertTriangle, ArrowLeft, Mail, MessageSquare, MoreHorizontal, Pencil, SearchX } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/common/badge';
import { Button } from '@/components/common/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/card';
import { PersonAvatar } from '@/components/common/PersonAvatar';
import { PhoneText } from '@/components/common/phone-text';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/common/tabs';
import { Spinner } from '@/components/feedback/Spinner';
import { PageHeader, PageToolbar } from '@/components/layout/PageHeader';
import { PATHS } from '@/config/paths';
import { EmployeeHoldings, useHoldings } from '@/features/assets';
import { EmployeeTimesheet, useEmployeeMonth } from '@/features/attendance';
import { EmployeeHistory } from '@/features/audit';
import { useMe } from '@/features/auth';
import { useOpenDirect } from '@/features/chat';
import { EmployeeContracts, isContractExpiring, useEmployeeContracts } from '@/features/contracts';
import { EmployeeLeaveBalance, EmployeeLeaves, useEmployeeBalance } from '@/features/leave';
import { EmployeePayroll } from '@/features/payroll';
import { EmployeePrivateCard, usePendingProfileRequest } from '@/features/profile';
import { EmployeeProjects, useEmployeeProjects } from '@/features/projects';
import { useTabParam } from '@/hooks/useTabParam';
import { currentMonthVn, formatDate, formatDateTime } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { useEmployee } from '../../hooks/useOrg';
import type { IEmployee, IEmployeeDetail } from '../../types/employee.types';
import { ROLE_LABEL, STATUS_LABEL, STATUS_VARIANT } from '../../utils/labels';
import { AccountBadge } from '../account-badge';
import { useEmployeeActions } from '../employee-actions';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class TabBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) { return { error: error ?? new Error('Lỗi không xác định') }; }
  render() {
    return this.state.error
      ? <p className="py-8 text-center text-sm text-destructive" data-testid="tab-error">Không hiển thị được mục này: {errorMessage(this.state.error)}</p>
      : this.props.children;
  }
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-2 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children ?? <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

function PersonLink({ id, name }: { id: string | null; name: string | null }) {
  if (!name) return null;
  return id ? <Link to={PATHS.employeeDetail} params={{ employeeId: id }} className="text-primary hover:underline">{name}</Link> : <>{name}</>;
}

function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-center" data-testid="employee-not-found">
      <SearchX className="size-12 text-muted-foreground" />
      <div className="text-lg font-semibold">Không tìm thấy nhân viên</div>
      <p className="text-sm text-muted-foreground">Nhân viên không tồn tại hoặc bạn không có quyền xem.</p>
      <Button asChild variant="outline"><Link to={PATHS.employees}>Về danh sách nhân viên</Link></Button>
    </div>
  );
}

function Stat({ label, value, sub, onClick }: { label: string; value: ReactNode; sub?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="min-w-0 bg-card px-4 py-3 text-start hover:bg-accent">
      <div className="truncate text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 truncate text-lg font-semibold tabular-nums leading-tight">{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</div>}
    </button>
  );
}

function QuickStats({ id, onTab }: { id: string; onTab: (t: string) => void }) {
  const month = useEmployeeMonth(id, currentMonthVn());
  const balance = useEmployeeBalance(id);
  const holdings = useHoldings(id);
  const projects = useEmployeeProjects(id);
  const s = month.data?.summary;
  const h = holdings.data;
  const held = h ? h.devices.length + h.seats.length + (h.socials?.length ?? 0) : null;
  const active = projects.data?.filter((p) => p.status === 'Active');
  const dash = (loading: boolean) => (loading ? '…' : '—');
  return (
    <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-4" data-testid="employee-stats">
      <Stat label="Công tháng này" value={s ? `${s.presentDays} / ${s.workDays}` : dash(month.isLoading)} sub="có mặt / phải làm" onClick={() => onTab('attendance')} />
      <Stat label="Phép năm còn lại" value={balance.data ? `${Math.round(balance.data.available * 10) / 10} ngày` : dash(balance.isLoading)} onClick={() => onTab('attendance')} />
      <Stat label="Tài sản đang giữ" value={held ?? dash(holdings.isLoading)} sub={h ? `${h.devices.length} thiết bị · ${h.seats.length} tài khoản` : undefined} onClick={() => onTab('assets')} />
      <Stat label="Dự án đang tham gia" value={active ? active.length : dash(projects.isLoading)}
        sub={active ? `${active.reduce((n, p) => n + p.openTasks, 0)} việc chưa xong` : undefined} onClick={() => onTab('projects')} />
    </div>
  );
}

function HrAlerts({ id }: { id: string }) {
  const contracts = useEmployeeContracts(id);
  const pending = usePendingProfileRequest(id, true);
  const expiring = (contracts.data ?? []).filter(isContractExpiring);
  if (!expiring.length && !pending) return null;
  return (
    <div className="grid gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm" data-testid="employee-alerts">
      {expiring.map((c) => (
        <p key={c.id} className="flex items-center gap-2 text-warning"><AlertTriangle className="size-4 shrink-0" />
          Hợp đồng {c.number} hết hạn {c.endDate && formatDate(c.endDate)} (còn {c.daysLeft} ngày)</p>
      ))}
      {pending && (
        <p className="flex items-center gap-2 text-warning"><AlertTriangle className="size-4 shrink-0" />
          Có yêu cầu cập nhật hồ sơ chờ duyệt từ {formatDate(pending.createdAt)} — xem tab "Yêu cầu cập nhật" ở trang Nhân viên.</p>
      )}
    </div>
  );
}

function AccountCard({ e }: { e: IEmployee }) {
  const a = e.account;
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Tài khoản</CardTitle></CardHeader>
      <CardContent>
        <dl>
          <Field label="Trạng thái"><AccountBadge e={e} /></Field>
          {a && <>
            <Field label="Tên đăng nhập"><span className="font-mono text-xs">{a.userName}</span></Field>
            <Field label="Vai trò">{a.roles.filter((r) => r !== 'employee').map((r) => ROLE_LABEL[r] ?? r).join(', ') || 'Nhân viên'}</Field>
            <Field label="Đăng nhập gần nhất">{a.lastLoginAt ? formatDateTime(a.lastLoginAt) : 'Chưa đăng nhập'}</Field>
            <Field label="Bảo mật">{[a.twoFactorEnabled ? 'Đã bật 2FA' : 'Chưa bật 2FA', a.isBot && 'Bot (AI)'].filter(Boolean).join(' · ')}</Field>
          </>}
        </dl>
      </CardContent>
    </Card>
  );
}

function Overview({ d, onTab }: { d: IEmployeeDetail; onTab: (t: string) => void }) {
  const e = d.employee;
  return (
    <div className="grid grid-cols-1 gap-4" data-testid="employee-overview">
      <HrAlerts id={e.id} />
      <QuickStats id={e.id} onTab={onTab} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Công việc</CardTitle></CardHeader>
          <CardContent>
            <dl>
              <Field label="Mã nhân viên"><span className="font-mono text-xs">{e.code}</span></Field>
              <Field label="Phòng ban">{e.departmentName}</Field>
              <Field label="Chức vụ">{e.positionName}</Field>
              <Field label="Chức danh">{e.jobTitle}</Field>
              <Field label="Quản lý trực tiếp"><PersonLink id={e.managerId} name={e.managerName} /></Field>
              {d.subordinateCount > 0 && <Field label="Cấp dưới trực tiếp">{d.subordinateCount} người</Field>}
              {e.joinedAt && <Field label="Ngày vào làm">{formatDate(e.joinedAt)}</Field>}
              {e.leftAt && <Field label="Ngày nghỉ việc">{formatDate(e.leftAt)}</Field>}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Liên hệ</CardTitle></CardHeader>
          <CardContent>
            <dl>
              <Field label="Email">{e.email && <a href={`mailto:${e.email}`} className="hover:underline">{e.email}</a>}</Field>
              <Field label="Điện thoại">{e.phone && <PhoneText value={e.phone} zalo />}</Field>
              {d.dateOfBirth && <Field label="Ngày sinh">{formatDate(d.dateOfBirth)}</Field>}
            </dl>
          </CardContent>
        </Card>
        <AccountCard e={e} />
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">Thay đổi gần đây</CardTitle>
            <Button size="sm" variant="ghost" onClick={() => onTab('history')}>Xem tất cả</Button>
          </CardHeader>
          <CardContent><EmployeeHistory employeeId={e.id} recent /></CardContent>
        </Card>
      </div>
    </div>
  );
}

function Header({ d, isSelf, actions }: { d: IEmployeeDetail; isSelf: boolean; actions: ReturnType<typeof useEmployeeActions> }) {
  const e = d.employee;
  const navigate = useNavigate();
  const openDirect = useOpenDirect();
  const chat = () => e.userId && openDirect.mutate(e.userId, {
    onSuccess: (c) => void navigate({ to: PATHS.chat, search: { c: c.id } as never }),
    onError: (err) => toast.error(errorMessage(err, 'Không mở được cuộc trò chuyện')),
  });
  const role = [e.positionName, e.jobTitle, e.departmentName].filter(Boolean).join(' · ');
  return (
    <div className="grid gap-3">
      <Link to={PATHS.employees} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="employee-back">
        <ArrowLeft className="size-4" /> Nhân viên
      </Link>
      <div className="flex flex-wrap items-start gap-4">
        <PersonAvatar name={e.fullName} url={e.avatarUrl} className="size-16" fallbackClassName="text-lg" />
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold" data-testid="employee-name">{e.fullName}</h2>
            {e.status && <Badge variant={STATUS_VARIANT[e.status]}>{STATUS_LABEL[e.status]}</Badge>}
            {e.account?.isBot && <Badge variant="outline">Bot</Badge>}
          </div>
          {role && <p className="text-sm text-muted-foreground">{role}</p>}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {e.email && <a href={`mailto:${e.email}`} className="inline-flex min-w-0 items-center gap-1 hover:underline"><Mail className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{e.email}</span></a>}
            {e.phone && <PhoneText value={e.phone} />}
            {e.managerName && <span><span className="text-muted-foreground">Quản lý: </span><PersonLink id={e.managerId} name={e.managerName} /></span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {e.userId && !isSelf && e.status !== 'Resigned' && (
            <Button variant="outline" loading={openDirect.isPending} loadingText="Đang mở…" onClick={chat} data-testid="employee-chat"><MessageSquare /> Nhắn tin</Button>
          )}
          <Button variant="outline" onClick={() => actions.edit(e)} data-testid="employee-edit"><Pencil /> Sửa hồ sơ</Button>
          {actions.menu(e, <Button variant="outline" size="icon" aria-label={`Thao tác ${e.code}`} data-testid="employee-menu"><MoreHorizontal /></Button>)}
        </div>
      </div>
    </div>
  );
}

const TABS = ['overview', 'personal', 'contracts', 'attendance', 'payroll', 'projects', 'assets', 'history'];

export function EmployeeDetailPage() {
  const { employeeId } = useParams({ strict: false }) as { employeeId: string };
  const valid = GUID.test(employeeId);
  const { data: me } = useMe();
  const { data, isLoading, isError, error } = useEmployee(valid ? employeeId : '');
  const actions = useEmployeeActions();
  const [tab, setTab] = useTabParam('overview', TABS);
  const e = data?.employee;

  if (!valid) return <NotFound />;
  if (isLoading) return <Spinner />;
  if (isError) return <p className="py-16 text-center text-sm text-destructive">{errorMessage(error)}</p>;
  if (!data || !e) return <NotFound />;

  return (
    <div className="grid grid-cols-1 gap-6" data-testid="employee-detail">
      <PageHeader title={`Nhân viên ${e.fullName}`} />
      <Header d={data} isSelf={!!e.userId && e.userId === me?.id} actions={actions} />
      <Tabs value={tab} onValueChange={setTab}>
        <PageToolbar>
          <TabsList data-testid="employee-tabs">
            <TabsTrigger value="overview">Tổng quan</TabsTrigger>
            <TabsTrigger value="personal">Thông tin cá nhân</TabsTrigger>
            <TabsTrigger value="contracts">Hợp đồng</TabsTrigger>
            <TabsTrigger value="attendance">Công & phép</TabsTrigger>
            <TabsTrigger value="payroll">Lương</TabsTrigger>
            <TabsTrigger value="projects">Dự án</TabsTrigger>
            <TabsTrigger value="assets">Tài sản</TabsTrigger>
            <TabsTrigger value="history">Lịch sử</TabsTrigger>
          </TabsList>
        </PageToolbar>
        <TabsContent value="overview" className="mt-4"><TabBoundary><Overview d={data} onTab={setTab} /></TabBoundary></TabsContent>
        <TabsContent value="personal" className="mt-4"><TabBoundary><EmployeePrivateCard employeeId={e.id} name={e.fullName} note={data.note} /></TabBoundary></TabsContent>
        <TabsContent value="contracts" className="mt-4"><TabBoundary><EmployeeContracts employeeId={e.id} canEdit /></TabBoundary></TabsContent>
        <TabsContent value="attendance" className="mt-4">
          <TabBoundary>
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
              <EmployeeTimesheet employeeId={e.id} />
              <div className="xl:pt-11"><EmployeeLeaveBalance employeeId={e.id} /></div>
            </div>
            {e.status !== 'Resigned' && <div className="mt-6"><EmployeeLeaves employeeId={e.id} /></div>}
          </TabBoundary>
        </TabsContent>
        <TabsContent value="payroll" className="mt-4"><TabBoundary><EmployeePayroll employeeId={e.id} /></TabBoundary></TabsContent>
        <TabsContent value="projects" className="mt-4">
          <TabBoundary><Card><CardContent><EmployeeProjects employeeId={e.id} /></CardContent></Card></TabBoundary>
        </TabsContent>
        <TabsContent value="assets" className="mt-4">
          <TabBoundary>
            <Card>
              <CardHeader><CardTitle className="text-base">Thiết bị, dịch vụ và tài khoản MXH đang giữ</CardTitle></CardHeader>
              <CardContent><EmployeeHoldings employeeId={e.id} /></CardContent>
            </Card>
          </TabBoundary>
        </TabsContent>
        <TabsContent value="history" className="mt-4">
          <TabBoundary><Card><CardContent><EmployeeHistory employeeId={e.id} /></CardContent></Card></TabBoundary>
        </TabsContent>
      </Tabs>
      {actions.dialogs}
    </div>
  );
}
