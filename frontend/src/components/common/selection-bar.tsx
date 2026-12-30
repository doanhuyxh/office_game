import type { ComponentProps, ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/common/button';
import { cn } from '@/utils/cn';

const FOCUS_ON_BAR = 'focus-visible:border-primary-foreground focus-visible:ring-primary-foreground/60';
const BAR_GHOST = `text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground dark:hover:bg-primary-foreground/15 ${FOCUS_ON_BAR}`;
const TONE = {
  primary: `bg-primary-foreground text-primary hover:bg-primary-foreground/90 hover:text-primary dark:hover:bg-primary-foreground/90 ${FOCUS_ON_BAR}`,
  outline: `border border-primary-foreground/40 ${BAR_GHOST}`,
  danger: `bg-background text-destructive hover:bg-background/90 hover:text-destructive dark:hover:bg-background/90 ${FOCUS_ON_BAR}`,
};

export function SelectionBar({ count, unit, onClear, info, countTestId, clearTestId, className, children, ...props }: ComponentProps<'div'> & {
  count: number;
  unit?: string;
  onClear: () => void;
  info?: ReactNode;
  countTestId?: string;
  clearTestId?: string;
}) {
  return (
    <div role="toolbar" aria-label="Thao tác hàng loạt" {...props}
      className={cn('sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground shadow-xl motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-3 motion-safe:duration-300', className)}>
      <span className="font-medium" data-testid={countTestId}>
        Đã chọn <span key={count} className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-primary-foreground px-1.5 font-semibold text-primary tabular-nums motion-safe:animate-in motion-safe:zoom-in-75 motion-safe:duration-200">{count}</span>{unit && ` ${unit}`}
      </span>
      <Button size="sm" variant="ghost" className={`h-7 px-2 ${BAR_GHOST}`} onClick={onClear} data-testid={clearTestId}><X /> Bỏ chọn</Button>
      {info}
      <div className="ms-auto flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function SelectionAction({ tone = 'outline', className, ...props }: Omit<ComponentProps<typeof Button>, 'variant'> & { tone?: keyof typeof TONE }) {
  return <Button size="sm" variant="ghost" className={cn(TONE[tone], className)} {...props} />;
}

export function SelectionLink({ className, ...props }: Omit<ComponentProps<typeof Button>, 'variant'>) {
  return <Button size="sm" variant="link" className={cn(`h-auto px-0 text-left whitespace-normal text-primary-foreground underline ${FOCUS_ON_BAR}`, className)} {...props} />;
}
