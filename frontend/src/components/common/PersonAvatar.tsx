import { Avatar, AvatarFallback, AvatarImage } from '@/components/common/avatar';
import { cn } from '@/utils/cn';

export const nameInitials = (name?: string | null) => {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return ((parts.length > 1 ? parts[0][0] : '') + parts[parts.length - 1][0]).toUpperCase();
};

export function PersonAvatar({ name, url, className, fallbackClassName }: { name?: string | null; url?: string | null; className?: string; fallbackClassName?: string }) {
  return (
    <Avatar className={cn('size-8', className)}>
      {url && <AvatarImage src={url} alt={name ?? ''} className="object-cover" />}
      <AvatarFallback className={fallbackClassName}>{nameInitials(name)}</AvatarFallback>
    </Avatar>
  );
}
