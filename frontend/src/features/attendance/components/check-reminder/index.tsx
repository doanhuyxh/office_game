import { useEffect, useState } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { Check, Clock, LogIn, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { PATHS } from '@/config/paths';
import { cn } from '@/utils/cn';
import { formatMinutes, formatTime } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { useCheck, useToday } from '../../hooks/useAttendance';
import type { IToday } from '../../types/attendance.types';
import { isCheckoutSnoozed, snoozeCheckout } from '../../utils/checkout-snooze';

/** Thời gian giữ dòng "Đã chấm công…" sau khi bấm. */
const DONE_MS = 5_000;

/** Dòng chính + dòng phụ của khung nhắc; `extra` = phần bỏ được khi hẹp (điện thoại). */
function reminderText({ reminder, shift, serverTime }: IToday): { title: string; detail: string; extra: string } | null {
  if (!reminder) return null;
  const at = reminder.at && formatTime(reminder.at);
  if (reminder.action === 'out') return { title: at ? `Đã hết ca lúc ${at}` : 'Bạn đã làm đủ giờ hôm nay', detail: '', extra: 'Nhớ chấm công ra khi về' };
  const passed = reminder.at ? Math.floor((Date.parse(serverTime) - Date.parse(reminder.at)) / 60_000) : 0;
  const start = shift?.type === 'Flexible' ? 'Vào muộn nhất' : 'Ca bắt đầu';
  return { title: 'Bạn chưa chấm công', detail: `${start} lúc ${at}`, extra: passed > 0 ? `, đã qua ${formatMinutes(passed)}` : '' };
}

/**
 * Khung nhắc chấm công vào / ra (TEST-334), hiện ở mọi trang có header trừ trang Chấm công. Lúc nào nhắc do back-end quyết định (`today.reminder`).
 * `header` = khung giữa header khi vùng nội dung ≥ 62rem (dòng phụ từ @6xl); `band` = dải dưới header khi hẹp — hai bản luôn cùng render, CSS chỉ hiện một.
 */
export function CheckReminder({ variant }: { variant: 'header' | 'band' }) {
  const { data: today } = useToday();
  const check = useCheck();
  const onAttendance = useRouterState({ select: (s) => s.location.pathname === PATHS.attendance });
  const [done, setDone] = useState<string | null>(null);
  const [, rerender] = useState(0);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), DONE_MS);
    return () => clearTimeout(t);
  }, [done]);

  if (!today || onAttendance) return null;
  const band = variant === 'band';
  const place = band
    ? 'flex border-b px-4 py-2 @3xl/content:px-6 @min-[62rem]/content:hidden'
    : 'mx-auto hidden h-10 rounded-lg border ps-3 pe-1 whitespace-nowrap @min-[62rem]/content:flex';

  if (done) {
    return (
      <div role="status" className={cn('items-center gap-2 text-sm text-success', place, !band && 'border-transparent')}>
        <Check className="size-4 shrink-0" /> {done}
      </div>
    );
  }

  const text = reminderText(today);
  const out = today.reminder?.action === 'out';
  if (!text || (out && isCheckoutSnoozed(today.employee.id))) return null;

  const onCheck = () =>
    check.mutate('web', {
      onSuccess: (t) => setDone(`Đã chấm công ${t.checkedIn ? 'vào' : 'ra'} lúc ${formatTime(t.serverTime)}`),
      onError: (err) => toast.error(errorMessage(err)),
    });
  const onSnooze = () => {
    snoozeCheckout(today.employee.id);
    rerender((n) => n + 1);
  };

  return (
    <div role="status" data-testid={`check-reminder-${variant}`} className={cn('items-center gap-2.5 border-warning/40 bg-warning/10 text-sm', place)}>
      <Clock className="size-4 shrink-0 text-warning" />
      <div className={cn('flex min-w-0', band ? 'flex-1 flex-col @3xl/content:flex-row @3xl/content:gap-2.5' : 'gap-2.5')}>
        <span className="font-semibold">{text.title}</span>
        <span className={cn('text-warning', !band && 'hidden @6xl/content:inline')}>{text.detail}<span className={cn(band && 'hidden @3xl/content:inline')}>{text.extra}</span></span>
      </div>
      {out && <Button variant="link" size="sm" className="px-1 text-foreground underline max-md:h-11" onClick={onSnooze}>Tôi còn làm</Button>}
      <Button size="sm" onClick={onCheck} loading={check.isPending} loadingText="Đang chấm…"
        className={cn('max-md:h-11', out && 'bg-warning text-warning-foreground hover:bg-warning/90')}>
        {out ? <LogOut /> : <LogIn />}
        <span>Chấm công<span className={cn(band && 'hidden @3xl/content:inline')}>{out ? ' ra' : ' vào'}</span></span>
      </Button>
    </div>
  );
}
