import { CircleCheck, ExternalLink, Info, ShieldAlert } from 'lucide-react';
import { StatusBadge, type StatusTone } from '@/components/common/StatusBadge';
import { cn } from '@/utils/cn';
import type { IYouTubeKeyScope, YouTubeKeyProbeStatus } from '../../types/system.types';

const TONE: Record<YouTubeKeyProbeStatus, StatusTone> = {
  Allowed: 'success', KeyBlocked: 'muted', ServiceDisabled: 'info', IpBlocked: 'muted', RefererBlocked: 'muted', AppBlocked: 'muted', Unknown: 'warning',
};

const VERDICT = {
  warning: { icon: ShieldAlert, cls: 'border-warning/40 bg-warning/10 text-warning' },
  ok: { icon: CircleCheck, cls: 'border-success/40 bg-success/10 text-success' },
  info: { icon: Info, cls: 'border-info/40 bg-info/10 text-info' },
} as const;

/**
 * Khối "Quyền hạn của khoá" dưới kết quả nút Kiểm tra YouTube (TEST-299). Chỉ hiển thị kết quả BE trả (đã phân loại + nhận xét ở back-end);
 * trạng thái luôn có chữ (không chỉ dựa vào màu). Kết quả không lưu: lưu khoá mới / Dùng lại .env → khung cha xoá kết quả kiểm tra.
 */
export function YouTubeKeyScope({ scope }: { scope: IYouTubeKeyScope }) {
  const v = VERDICT[scope.verdict] ?? VERDICT.info;
  const Icon = v.icon;
  return (
    <section className="grid gap-3 rounded-lg border p-3 sm:p-4" aria-labelledby="youtube-key-scope-title" data-testid="youtube-key-scope">
      <div className="grid gap-1">
        <h3 id="youtube-key-scope-title" className="text-sm font-semibold">Quyền hạn của khoá</h3>
        <p className="text-xs text-muted-foreground">
          Kết quả gọi thử từng API bằng khoá đang có hiệu lực (lời gọi chỉ đọc, không tính phí). Chỉ thử các API trong danh sách này — không phải
          danh sách đầy đủ quyền của khoá.
        </p>
      </div>
      <div className={cn('flex items-start gap-2 rounded-md border px-3 py-2 text-sm', v.cls)} data-testid="youtube-key-scope-verdict" data-verdict={scope.verdict}>
        <Icon className="mt-0.5 size-4 shrink-0" />
        <span>{scope.summary}</span>
      </div>
      <ul className="divide-y rounded-md border">
        {scope.apis.map((a) => (
          <li key={a.api} className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3" data-testid={`youtube-key-scope-${a.api}`}>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{a.name}</div>
              <div className="text-xs text-muted-foreground">Thử bằng: <code className="text-xs">{a.call}</code></div>
              {a.note && <div className="text-xs text-muted-foreground">{a.note}</div>}
            </div>
            <StatusBadge tone={TONE[a.status] ?? 'muted'} className="self-start whitespace-normal text-left sm:max-w-56 sm:shrink-0">{a.label}</StatusBadge>
          </li>
        ))}
      </ul>
      {scope.notes.length > 0 && (
        <ul className="grid list-disc gap-1 pl-5 text-xs text-muted-foreground">
          {scope.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
      <a href={scope.consoleUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1 text-xs text-primary underline-offset-4 hover:underline">
        <ExternalLink className="size-3.5" /> Mở Google Cloud Console → Credentials để xem giới hạn của khoá
      </a>
    </section>
  );
}
