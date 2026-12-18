import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { KeyRound, ListChecks, Pencil, Plus, Trash2, Webhook } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/common/badge';
import { Button } from '@/components/common/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/common/card';
import { confirmDialog } from '@/components/common/confirm-dialog';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader, PageToolbar } from '@/components/layout/PageHeader';
import { PATHS } from '@/config/paths';
import { CopyBlock } from '@/features/ai-access';
import { formatDateTime } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { salesApi } from '../../api/sales.api';
import { useInboundWebhooks, useSalesMutation } from '../../hooks/useSales';
import type { IInboundWebhook, IInboundWebhookSecret } from '../../types/sales.types';
import { CHANNEL, PLATFORM } from '../../utils/labels';
import { SAMPLE_PAYLOAD, WEBHOOK_FIELDS, WEBHOOK_HEADER, webhookUrl } from '../../utils/webhook';
import { WebhookCallsSheet } from '../webhook-calls-sheet';
import { WebhookFormDialog } from '../webhook-form-dialog';
import { WebhookSecretDialog } from '../webhook-secret-dialog';

function Guide() {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="text-base">Cách cài đặt</CardTitle>
        <CardDescription>
          Hệ thống ngoài (form website, Zapier, Make, CRM khác…) gửi <code className="font-mono">POST</code> JSON tới URL của kết nối, kèm header{' '}
          <code className="font-mono">{WEBHOOK_HEADER}</code>. Mỗi lần gửi một khách. Gọi từ máy chủ, không gọi thẳng từ trình duyệt (lộ khoá).
        </CardDescription>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 content-start gap-2">
          <span className="text-xs font-medium text-muted-foreground">Trường nhận</span>
          <ul className="grid gap-1.5">
            {WEBHOOK_FIELDS.map((p) => (
              <li key={p.name} className="grid gap-0.5 rounded-md border bg-muted/30 px-2 py-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <code className="font-mono font-medium">{p.name}</code>
                  <span className="text-muted-foreground">{p.type}</span>
                  <Badge variant={p.required ? 'default' : 'outline'} className="px-1.5 py-0 text-[10px]">{p.required ? 'bắt buộc' : 'tuỳ chọn'}</Badge>
                </div>
                <span className="text-muted-foreground">{p.description}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <CopyBlock className="min-w-0" label="Body mẫu" value={JSON.stringify(SAMPLE_PAYLOAD, null, 2)} />
          <ul className="grid gap-1 text-xs text-muted-foreground">
            <li><b className="text-foreground">201 created</b> — tạo khách mới, báo người phụ trách.</li>
            <li><b className="text-foreground">200 duplicate</b> — SĐT / email đã có: ghi lượt quay lại cho khách cũ, báo người phụ trách khách đó.</li>
            <li><b className="text-foreground">200 replayed</b> — gửi lại cùng <code className="font-mono">externalId</code>, bỏ qua.</li>
            <li><b className="text-foreground">400</b> dữ liệu sai · <b className="text-foreground">401</b> sai khoá · <b className="text-foreground">409</b> tạm dừng · <b className="text-foreground">429</b> quá 60 lần / phút.</li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

function WebhookCard({ w, onEdit, onLog, onSecret }: { w: IInboundWebhook; onEdit: () => void; onLog: () => void; onSecret: (r: IInboundWebhookSecret) => void }) {
  const rotate = useSalesMutation(() => salesApi.rotateWebhookSecret(w.id));
  const remove = useSalesMutation(() => salesApi.deleteWebhook(w.id));
  const defaults = [CHANNEL[w.channel], w.platform && (PLATFORM[w.platform] ?? w.platform), w.source, w.campaign].filter(Boolean).join(' · ');
  return (
    <Card className="min-w-0 gap-3" data-testid="inbound-webhook">
      <CardHeader className="gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">{w.name}</CardTitle>
          <StatusBadge tone={w.isActive ? 'success' : 'warning'}>{w.isActive ? 'Đang nhận' : 'Tạm dừng'}</StatusBadge>
        </div>
        <CardDescription className="text-xs">
          Phụ trách khách mới: <b className="text-foreground">{w.ownerName}</b> · Nguồn mặc định: {defaults} · Tạo bởi {w.createdByName}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-3">
        <CopyBlock className="min-w-0" label="URL (POST, JSON)" value={webhookUrl(w.id)} />
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>Khoá: <code className="font-mono">whk_…{w.secretHint}</code></span>
          <span>Khách mới: <b className="text-foreground">{w.createdCount}</b></span>
          <span>Trùng: <b className="text-foreground">{w.duplicateCount}</b></span>
          <span>Lỗi: <b className={w.failedCount ? 'text-destructive' : 'text-foreground'}>{w.failedCount}</b></span>
          <span>Lần gọi cuối: {w.lastCalledAt ? formatDateTime(w.lastCalledAt) : 'chưa có'}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={onLog}><ListChecks /> Nhật ký</Button>
          {w.canEdit && (
            <>
              <Button size="sm" variant="outline" onClick={onEdit}><Pencil /> Sửa</Button>
              <Button size="sm" variant="outline" loading={rotate.isPending} loadingText="Đang cấp…" onClick={async () => {
                if (!await confirmDialog({ title: 'Cấp khoá mới?', description: 'Khoá cũ ngừng hoạt động ngay — phải cập nhật khoá mới vào hệ thống gửi.', confirmText: 'Cấp khoá mới' })) return;
                rotate.mutate(undefined, { onSuccess: onSecret, onError: (e) => toast.error(errorMessage(e)) });
              }}><KeyRound /> Cấp khoá mới</Button>
              <Button size="sm" variant="outline" className="text-destructive" loading={remove.isPending} loadingText="Đang xoá…" onClick={async () => {
                if (!await confirmDialog({ title: `Xoá webhook "${w.name}"?`, description: 'Hệ thống gửi sẽ nhận lỗi 404. Khách đã nhận giữ nguyên.', confirmText: 'Xoá', destructive: true })) return;
                remove.mutate(undefined, { onSuccess: () => toast.success('Đã xoá webhook'), onError: (e) => toast.error(errorMessage(e)) });
              }}><Trash2 /> Xoá</Button>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Webhook nhận khách hàng — nhân viên tự tạo kết nối để hệ thống ngoài đẩy khách vào danh sách Khách hàng (menu Chung, dưới "Công cụ AI (MCP)").
 * Thấy / sửa theo người tạo + quyền xem khách của người phụ trách — kiểm ở back-end. Danh mục kỹ thuật mọi endpoint nhận dữ liệu (admin) ở /webhooks.
 */
export function SalesWebhooksPage() {
  const list = useInboundWebhooks();
  const navigate = useNavigate();
  const [form, setForm] = useState<{ webhook: IInboundWebhook | null } | null>(null);
  const [secret, setSecret] = useState<IInboundWebhookSecret | null>(null);
  const [log, setLog] = useState<IInboundWebhook | null>(null);
  const rows = list.data ?? [];
  return (
    <div className="grid grid-cols-1 gap-4">
      <PageHeader title="Webhook khách hàng" />
      <PageToolbar actions={<Button size="sm" onClick={() => setForm({ webhook: null })}><Plus /> Tạo webhook</Button>} />
      <Guide />
      {list.isLoading && <p className="text-sm text-muted-foreground">Đang tải…</p>}
      {list.isError && <p className="text-sm text-destructive">{errorMessage(list.error)}</p>}
      {list.isSuccess && rows.length === 0 && (
        <div className="grid justify-items-center gap-2 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          <Webhook className="size-8" />
          Chưa có webhook nào. Tạo một kết nối để form website / Zapier / Make tự đổ khách vào danh sách Khách hàng.
          <Button size="sm" onClick={() => setForm({ webhook: null })}><Plus /> Tạo webhook</Button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {rows.map((w) => (
          <WebhookCard key={w.id} w={w} onEdit={() => setForm({ webhook: w })} onLog={() => setLog(w)} onSecret={setSecret} />
        ))}
      </div>
      <WebhookFormDialog open={!!form} webhook={form?.webhook} onClose={() => setForm(null)} onCreated={setSecret} />
      <WebhookSecretDialog value={secret} onClose={() => setSecret(null)} />
      <WebhookCallsSheet webhook={log} onClose={() => setLog(null)}
        onOpenCustomer={(id) => void navigate({ to: PATHS.salesCustomers, search: { customer: id } as never })} />
    </div>
  );
}
