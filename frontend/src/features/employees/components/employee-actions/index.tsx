import { Suspense, lazy, useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/common/alert-dialog';
import { Button } from '@/components/common/button';
import { confirmDialog } from '@/components/common/confirm-dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/common/dropdown-menu';
import { hasRole, useMe } from '@/features/auth';
import { EmployeePrivateDialog } from '@/features/profile';
import { errorMessage } from '@/utils/errors';
import {
  useReactivateEmployee, useResendInvite, useResetAccountPassword, useResetTwoFactor, useResignEmployee, useSetBot,
  useSignOutAllDevices,
} from '../../hooks/useOrg';
import type { IEmployee } from '../../types/employee.types';
import { CreateAccountDialog, ResignDialog, RolesDialog, TempPasswordDialog } from '../account-dialogs';
import { EmployeeFormDialog } from '../employee-form-dialog';

const EmployeeHoldingsDialog = lazy(() => import('@/features/assets').then((m) => ({ default: m.EmployeeHoldingsDialog })));

type DialogState =
  | { kind: 'form'; employee: IEmployee | null }
  | { kind: 'account' | 'roles' | 'resign' | 'private' | 'reset2fa' | 'holdings'; employee: IEmployee }
  | { kind: 'temp'; userName: string; password: string }
  | null;

function canResetTwoFactor(e: IEmployee, meId: string | undefined, isAdmin: boolean) {
  const a = e.account;
  return !!a?.twoFactorEnabled && e.userId !== meId && (isAdmin || !a.roles.includes('admin'));
}

function canSignOutDevices(e: IEmployee, meId: string | undefined, isAdmin: boolean) {
  return !!e.account && !e.account.invitePending && e.userId !== meId && (isAdmin || !e.account.roles.includes('admin'));
}

export function useEmployeeActions() {
  const [dialog, setDialog] = useState<DialogState>(null);
  const close = () => setDialog(null);
  const resign = useResignEmployee();
  const reactivate = useReactivateEmployee();
  const resend = useResendInvite();
  const resetPw = useResetAccountPassword();
  const reset2fa = useResetTwoFactor();
  const setBot = useSetBot();
  const signOutAll = useSignOutAllDevices();
  const { data: me } = useMe();
  const isAdmin = hasRole(me, 'admin');
  const onError = (err: unknown) => toast.error(errorMessage(err));

  const askSignOutAll = async (e: IEmployee) => {
    const done = await confirmDialog({
      title: `Đăng xuất mọi thiết bị của ${e.fullName}?`,
      description: 'Mọi phiên đăng nhập trên web bị đăng xuất, nhân viên đăng nhập lại bằng mật khẩu hiện tại. Kết nối AI vẫn giữ nguyên.',
      confirmText: 'Đăng xuất',
      destructive: true,
      onConfirm: () => signOutAll.mutateAsync(e.id),
    });
    if (done) toast.success(`Đã đăng xuất mọi thiết bị của ${e.fullName}`);
  };

  const menu = (e: IEmployee, trigger?: ReactNode) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {trigger ?? <Button variant="ghost" size="icon" aria-label={`Thao tác ${e.code}`}><MoreHorizontal /></Button>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{e.code}</DropdownMenuLabel>
        <DropdownMenuItem onClick={() => setDialog({ kind: 'form', employee: e })}>Sửa hồ sơ</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setDialog({ kind: 'private', employee: e })}>Thông tin cá nhân (CCCD, ngân hàng…)</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setDialog({ kind: 'holdings', employee: e })}>Tài sản đang giữ</DropdownMenuItem>
        <DropdownMenuSeparator />
        {!e.userId && e.status !== 'Resigned' && (
          <DropdownMenuItem onClick={() => setDialog({ kind: 'account', employee: e })}>Cấp tài khoản</DropdownMenuItem>
        )}
        {e.account?.invitePending && (
          <DropdownMenuItem onClick={() => resend.mutate(e.id, { onSuccess: () => toast.success(`Đã gửi lại lời mời tới ${e.email}`), onError })}>
            Gửi lại lời mời
          </DropdownMenuItem>
        )}
        {e.userId && e.status !== 'Resigned' && (
          <>
            <DropdownMenuItem onClick={() => setDialog({ kind: 'roles', employee: e })}>Đổi vai trò</DropdownMenuItem>
            <DropdownMenuItem onClick={() => resetPw.mutate(e.id, {
              onSuccess: (r) => setDialog({ kind: 'temp', userName: e.account?.userName ?? e.code, password: r.tempPassword }), onError,
            })}>
              Cấp lại mật khẩu tạm
            </DropdownMenuItem>
            {canResetTwoFactor(e, me?.id, isAdmin) && (
              <DropdownMenuItem onClick={() => setDialog({ kind: 'reset2fa', employee: e })}>Đặt lại 2FA</DropdownMenuItem>
            )}
            {canSignOutDevices(e, me?.id, isAdmin) && (
              <DropdownMenuItem onClick={() => askSignOutAll(e)}>Đăng xuất mọi thiết bị</DropdownMenuItem>
            )}
            {e.account && (
              <DropdownMenuItem onClick={() => setBot.mutate({ id: e.id, isBot: !e.account?.isBot }, {
                onSuccess: () => toast.success(e.account?.isBot
                  ? 'Đã bỏ đánh dấu bot'
                  : 'Đã đánh dấu là bot — sẽ hiện trong văn phòng 3D khi làm việc qua MCP'),
                onError,
              })}>
                {e.account.isBot ? 'Bỏ đánh dấu bot' : 'Đánh dấu là bot (AI)'}
              </DropdownMenuItem>
            )}
          </>
        )}
        <DropdownMenuSeparator />
        {e.status === 'Resigned' ? (
          <DropdownMenuItem onClick={() => reactivate.mutate(e.id, { onSuccess: () => toast.success('Đã khôi phục'), onError })}>
            Khôi phục (đi làm lại)
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem variant="destructive" onClick={() => setDialog({ kind: 'resign', employee: e })}>Nghỉ việc</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const dialogs = (
    <>
      <EmployeeFormDialog open={dialog?.kind === 'form'} onOpenChange={close} employee={dialog?.kind === 'form' ? dialog.employee : null} />
      <CreateAccountDialog open={dialog?.kind === 'account'} onOpenChange={close} employee={dialog?.kind === 'account' ? dialog.employee : null}
        onTempPassword={(userName, password) => setDialog({ kind: 'temp', userName, password })} />
      <EmployeePrivateDialog employeeId={dialog?.kind === 'private' ? dialog.employee.id : null} name={dialog?.kind === 'private' ? dialog.employee.fullName : ''} onClose={close} />
      {dialog?.kind === 'holdings' && (
        <Suspense fallback={null}>
          <EmployeeHoldingsDialog employeeId={dialog.employee.id} name={dialog.employee.fullName} onClose={close} />
        </Suspense>
      )}
      <RolesDialog open={dialog?.kind === 'roles'} onOpenChange={close} employee={dialog?.kind === 'roles' ? dialog.employee : null} />
      <ResignDialog open={dialog?.kind === 'resign'} onOpenChange={close} employee={dialog?.kind === 'resign' ? dialog.employee : null}
        pending={resign.isPending}
        onConfirm={(leftAt) => dialog?.kind === 'resign' && resign.mutate({ id: dialog.employee.id, leftAt }, {
          onSuccess: () => { toast.success('Đã cho nghỉ việc và khoá tài khoản'); close(); }, onError,
        })} />
      <AlertDialog open={dialog?.kind === 'reset2fa'} onOpenChange={(o) => !o && close()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Đặt lại xác thực 2 lớp của {dialog?.kind === 'reset2fa' ? dialog.employee.fullName : ''}?</AlertDialogTitle>
            <AlertDialogDescription>
              Dùng khi nhân viên mất điện thoại. 2FA bị tắt, mọi phiên đăng nhập bị đăng xuất; nhân viên nhận email thông báo.
              Tài khoản admin / HR sẽ phải bật lại ở lần đăng nhập tới.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={reset2fa.isPending}>Huỷ</AlertDialogCancel>
            <Button loading={reset2fa.isPending} loadingText="Đang xử lý…" onClick={() => dialog?.kind === 'reset2fa' && reset2fa.mutate(dialog.employee.id, {
              onSuccess: () => { toast.success('Đã đặt lại xác thực 2 lớp'); close(); }, onError,
            })}>Đặt lại</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {dialog?.kind === 'temp' && <TempPasswordDialog open onOpenChange={close} userName={dialog.userName} password={dialog.password} />}
    </>
  );

  return { menu, dialogs, edit: (e: IEmployee | null) => setDialog({ kind: 'form', employee: e }) };
}
