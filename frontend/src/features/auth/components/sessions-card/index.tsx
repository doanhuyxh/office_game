import { useEffect, useRef, useState } from 'react';
import { useSearch } from '@tanstack/react-router';
import { LogOut, Monitor, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/common/card';
import { confirmDialog } from '@/components/common/confirm-dialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Spinner } from '@/components/feedback/Spinner';
import { ApiError } from '@/services/api-client';
import { formatDateTime } from '@/utils/date';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { useRevokeSessions, useSessions } from '../../hooks/useSessions';
import type { ISession } from '../../types/auth.types';
import { SessionConfirmDialog, type ISessionRevokeTarget } from '../session-confirm-dialog';

const deviceName = (s: ISession) => [s.browser, s.os].filter(Boolean).join(' · ') || 'Thiết bị không xác định';
const isMobile = (s: ISession) => s.os === 'Android' || s.os === 'iOS';

const done = (id: string | null, revoked: number) =>
  toast.success(id === null ? `Đã đăng xuất ${revoked} thiết bị khác` : 'Đã đăng xuất thiết bị');

function alreadyEnded(err: unknown) {
  if (!(err instanceof ApiError) || err.status !== 404) return false;
  toast.info('Phiên này đã kết thúc trước đó');
  return true;
}

export function SessionsCard() {
  const { data, error, isLoading, refetch } = useSessions();
  const revoke = useRevokeSessions();
  const [reauth, setReauth] = useState<ISessionRevokeTarget | null>(null);
  const { section } = useSearch({ strict: false }) as { section?: string };
  const card = useRef<HTMLDivElement>(null);
  const loaded = !!data;

  useEffect(() => {
    if (section === 'sessions' && loaded) card.current?.scrollIntoView({ block: 'start' });
  }, [section, loaded]);

  const ask = async (id: string | null, title: string, description: string) => {
    if (data?.confirmRequired) return setReauth({ id, title });
    await confirmDialog({
      title,
      description,
      confirmText: 'Đăng xuất',
      destructive: true,
      onConfirm: async () => {
        try {
          done(id, await revoke.mutateAsync({ id }));
        } catch (err) {
          if (fieldErrors(err).confirm) setReauth({ id, title });
          else if (!alreadyEnded(err)) throw err;
        }
      },
    });
  };

  return (
    <Card ref={card} className="scroll-mt-20" data-testid="sessions-card">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <CardTitle className="text-base">Thiết bị đăng nhập</CardTitle>
          <CardDescription>
            {data && <span data-testid="sessions-count">{data.sessions.length} / tối đa {data.maxDevices} thiết bị. </span>}
            Thấy thiết bị lạ thì đăng xuất nó và đổi mật khẩu.
          </CardDescription>
        </div>
        {data && data.sessions.length > 1 && (
          <Button variant="outline" className="text-destructive" data-testid="sessions-revoke-others"
            onClick={() => ask(null, 'Đăng xuất mọi thiết bị khác?', 'Chỉ thiết bị này còn đăng nhập.')}>
            <LogOut /> Đăng xuất mọi thiết bị khác
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {isLoading && <Spinner />}
        {error && !data && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-destructive">{errorMessage(error)}</span>
            <Button size="sm" variant="outline" onClick={() => refetch()}>Thử lại</Button>
          </div>
        )}
        <ul className="divide-y">
          {data?.sessions.map((s) => {
            const Icon = isMobile(s) ? Smartphone : Monitor;
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0" data-testid="session-row">
                <Icon className="size-5 shrink-0 text-muted-foreground" aria-label={isMobile(s) ? 'Điện thoại' : 'Máy tính'} />
                <div className="min-w-0 flex-1 basis-48">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    <span className="wrap-break-word" title={s.userAgent ?? undefined}>{deviceName(s)}</span>
                    {s.current && <StatusBadge tone="success">Thiết bị này</StatusBadge>}
                  </div>
                  <div className="text-xs wrap-break-word text-muted-foreground">
                    {s.ip && <>IP {s.ip} · </>}Đăng nhập {formatDateTime(s.signedInAt)} · Hoạt động gần nhất {formatDateTime(s.lastSeenAt)}
                  </div>
                </div>
                {!s.current && (
                  <Button size="sm" variant="outline" className="ms-auto"
                    onClick={() => ask(s.id, 'Đăng xuất thiết bị này?', `${deviceName(s)} sẽ phải đăng nhập lại.`)}>
                    Đăng xuất
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
      <SessionConfirmDialog target={reauth} onClose={() => setReauth(null)} onDone={done} onError={alreadyEnded} />
    </Card>
  );
}
