import { formatPhone, isStandardPhone, telHref, zaloHref } from '@/utils/phone';

export function PhoneText({ value, zalo = false }: { value: string | null | undefined; zalo?: boolean }) {
  if (!value) return null;
  const tel = telHref(value);
  const z = zalo ? zaloHref(value) : undefined;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      {tel ? <a href={tel} className="hover:underline" onClick={(e) => e.stopPropagation()}>{formatPhone(value)}</a> : <span>{value}</span>}
      {z && <a href={z} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline" onClick={(e) => e.stopPropagation()}>Zalo</a>}
      {!isStandardPhone(value) && <span className="rounded-xs bg-muted px-1 text-xs text-muted-foreground" title="Số cũ chưa đúng chuẩn — sửa lại khi cập nhật">SĐT chưa chuẩn</span>}
    </span>
  );
}
