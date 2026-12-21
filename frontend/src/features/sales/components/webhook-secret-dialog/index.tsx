import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/common/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { CopyBlock } from '@/features/ai-access';
import type { IInboundWebhookSecret } from '../../types/sales.types';
import { curlSample, WEBHOOK_HEADER, webhookUrl } from '../../utils/webhook';

/** Hiện URL + khoá ngay sau khi tạo / cấp lại — khoá chỉ xem được lần này (DB giữ hash). */
export function WebhookSecretDialog({ value, onClose }: { value: IInboundWebhookSecret | null; onClose: () => void }) {
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Thông tin kết nối "{value?.webhook.name}"</DialogTitle>
          <DialogDescription>Dán URL và khoá vào hệ thống gửi (Zapier / Make: bước "Webhooks — POST", chọn JSON, thêm header).</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {value && (
            <div className="grid gap-3">
              <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                <span>Khoá chỉ hiện <b>một lần</b>. Chép lại ngay; mất khoá thì bấm "Cấp khoá mới" (khoá cũ ngừng hoạt động). Không đặt khoá vào mã chạy trên trình duyệt.</span>
              </div>
              <CopyBlock className="min-w-0" label="URL (POST, JSON)" value={webhookUrl(value.webhook.id)} />
              <CopyBlock className="min-w-0" label={`Header ${WEBHOOK_HEADER}`} value={value.secret} />
              <CopyBlock className="min-w-0" label="Gửi thử bằng curl" value={curlSample(value.webhook.id, value.secret)} />
            </div>
          )}
        </DialogBody>
        <DialogFooter><Button onClick={onClose}>Đã chép, đóng</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
