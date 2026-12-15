import { cn } from '@/utils/cn';
import type { useResizableWidth } from '../../hooks/useResizableWidth';

type Props = { state: ReturnType<typeof useResizableWidth>; className?: string };

/**
 * Tay nắm kéo rộng / thu hẹp cột cây trang của Sổ tay (TEST-293). Đặt `absolute` ở mép phải cột (giữa khe lưới),
 * chỉ hiện từ `@4xl/content` (layout nhiều cột). Kéo chuột / cảm ứng, ← / → (Shift = bước lớn), Home / End = min / max,
 * nhấp đúp = về độ rộng mặc định.
 */
export function WikiAsideResizer({ state, className }: Props) {
  return (
    <div {...state.handleProps} aria-label="Đổi độ rộng cột trang" title="Kéo để đổi độ rộng · nhấp đúp để về mặc định" data-testid="wiki-aside-resizer"
      data-dragging={state.dragging || undefined}
      className={cn('group absolute inset-y-0 -right-4.5 z-10 hidden w-3 cursor-col-resize touch-none justify-center outline-hidden @4xl/content:flex', className)}>
      <span className="h-full w-px rounded-full bg-transparent transition-colors group-hover:w-0.5 group-hover:bg-primary/50 group-focus-visible:w-0.5 group-focus-visible:bg-primary group-data-dragging:w-0.5 group-data-dragging:bg-primary" />
    </div>
  );
}
