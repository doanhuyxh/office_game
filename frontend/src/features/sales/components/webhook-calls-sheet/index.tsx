import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/common/button';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/common/sheet';
import { StatusBadge } from '@/components/common/StatusBadge';
import { formatDateTime } from '@/utils/date';
import { useInboundWebhookCalls } from '../../hooks/useSales';
import type { IInboundWebhook } from '../../types/sales.types';
import { CALL_STATUS } from '../../utils/webhook';

/** Nhật ký 50 lần gọi gần nhất của một kết nối (BE giữ 30 ngày) — để soát ánh xạ trường khi cài đặt. */
export function WebhookCallsSheet({ webhook, onClose, onOpenCustomer }: {
  webhook: IInboundWebhook | null; onClose: () => void; onOpenCustomer: (id: string) => void;
}) {
  const calls = useInboundWebhookCalls(webhook?.id ?? null);
  const rows = calls.data ?? [];
  return (
    <Sheet open={!!webhook} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>Nhật ký "{webhook?.name}"</SheetTitle>
          <SheetDescription>50 lần gọi gần nhất, giữ 30 ngày. Lần sai khoá không lưu dữ liệu gửi lên.</SheetDescription>
        </SheetHeader>
        <SheetBody className="grid content-start gap-3 px-4 pb-6">
          <div className="flex justify-end">
            <Button size="sm" variant="outline" onClick={() => void calls.refetch()} loading={calls.isFetching} loadingText="Đang tải…"><RefreshCw /> Tải lại</Button>
          </div>
          {calls.isLoading && <p className="text-sm text-muted-foreground">Đang tải…</p>}
          {!calls.isLoading && rows.length === 0 && (
            <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">Chưa có lần gọi nào — gửi thử bằng lệnh curl ở hộp "Thông tin kết nối".</p>
          )}
          {rows.map((c) => {
            const st = CALL_STATUS[c.status];
            return (
              <div key={c.id} className="grid gap-1.5 rounded-md border p-3 text-sm" data-testid="webhook-call">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                  <span className="font-mono text-xs text-muted-foreground">HTTP {c.httpStatus}</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(c.at)}</span>
                  {c.customerId && c.customerCode && (
                    <Button size="sm" variant="link" className="h-auto p-0" onClick={() => onOpenCustomer(c.customerId!)}>{c.customerCode}</Button>
                  )}
                </div>
                {c.message && <p className="text-xs break-words text-muted-foreground">{c.message}</p>}
                <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  {c.externalId && <span>externalId: <code className="font-mono">{c.externalId}</code></span>}
                  {c.ip && <span>IP: {c.ip}</span>}
                </div>
                {c.payload && (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-muted-foreground">Dữ liệu nhận được</summary>
                    <pre className="mt-1 max-h-60 overflow-auto rounded bg-muted/50 p-2 font-mono whitespace-pre-wrap break-all">{c.payload}</pre>
                  </details>
                )}
              </div>
            );
          })}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
