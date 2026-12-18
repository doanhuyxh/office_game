import type { StatusTone } from '@/components/common/StatusBadge';
import type { InboundCallStatus } from '../types/sales.types';

/** Header mang khoá — khớp `InboundWebhookRules.Header` ở BE. */
export const WEBHOOK_HEADER = 'X-Webhook-Key';

/** URL công khai của kết nối (nginx chuyển /api về Api). */
export const webhookUrl = (id: string) => `${window.location.origin}/api/sales/public/webhooks/${id}`;

/** Body mẫu — trường khớp `InboundLead` ở BE; trường lạ ở cấp gốc vào ghi chú khách. */
export const SAMPLE_PAYLOAD = {
  externalId: 'lead-1001',
  name: 'Nguyễn Văn A',
  phone: '0912345678',
  email: 'a@example.com',
  kind: 'Individual',
  note: 'Quan tâm gói thiết kế website',
  attribution: {
    platform: 'facebook',
    campaign: 'khuyen-mai-t12',
    landingUrl: 'https://example.com/lp?utm_source=facebook&utm_medium=cpc&fbclid=abc',
  },
  budget: '50 triệu',
};

export const curlSample = (id: string, secret: string) =>
  [
    `curl -X POST '${webhookUrl(id)}' \\`,
    `  -H 'Content-Type: application/json' \\`,
    `  -H '${WEBHOOK_HEADER}: ${secret}' \\`,
    `  -d '${JSON.stringify(SAMPLE_PAYLOAD)}'`,
  ].join('\n');

export const CALL_STATUS: Record<InboundCallStatus, { label: string; tone: StatusTone }> = {
  Created: { label: 'Tạo khách mới', tone: 'success' },
  Duplicate: { label: 'Trùng — ghi lượt quay lại', tone: 'info' },
  Replayed: { label: 'Gửi lại — bỏ qua', tone: 'muted' },
  Invalid: { label: 'Dữ liệu sai', tone: 'danger' },
  Unauthorized: { label: 'Sai khoá', tone: 'danger' },
  Paused: { label: 'Đang tạm dừng', tone: 'warning' },
  Failed: { label: 'Lỗi cấu hình', tone: 'danger' },
};

/** Trường nhận — bảng hướng dẫn trên trang (khớp WebhookCatalog ở BE). */
export const WEBHOOK_FIELDS: { name: string; type: string; required?: boolean; description: string }[] = [
  { name: 'name', type: 'string', required: true, description: 'Tên khách (≤ 200 ký tự). Trống thì lấy email / SĐT.' },
  { name: 'phone / email', type: 'string', required: true, description: 'Cần ít nhất một — dùng để chống trùng. SĐT Việt Nam gõ 09… được; số nước ngoài ghi +mã quốc gia.' },
  { name: 'externalId', type: 'string', description: 'Mã bản ghi ở hệ thống gửi. Gửi lại cùng mã thì bỏ qua, không tạo khách lần hai.' },
  { name: 'kind', type: 'Individual | Company', description: 'Loại khách, mặc định Cá nhân.' },
  { name: 'taxCode · address · note', type: 'string', description: 'Như form thêm khách.' },
  { name: 'attribution', type: 'object', description: 'Nguồn khách: channel, platform, source, medium, campaign, landingUrl (tự tách utm_* / gclid / fbclid)… Ô trống lấy mặc định của kết nối.' },
  { name: '(trường khác)', type: 'string | number', description: 'Trường không có trong danh sách (câu hỏi riêng của form…) được ghi vào ghi chú khách dạng "khoá: giá trị".' },
];
