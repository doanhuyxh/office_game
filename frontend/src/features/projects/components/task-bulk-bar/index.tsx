import { useState } from 'react';
import { toast } from 'sonner';
import { CalendarClock, ChevronDown, Eye, EyeOff, MoreHorizontal, MoveRight, Trash2, UserRoundCog, X } from 'lucide-react';
import { Button } from '@/components/common/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/common/dropdown-menu';
import type { IBulkTasksResult, IProjectDetail, ITask } from '../../types/project.types';
import { TaskBulkDeleteDialog } from '../task-bulk-delete-dialog';
import { TaskBulkDialog, type BulkEditKind } from '../task-bulk-dialog';
import { TaskBulkResultDialog } from '../task-bulk-result-dialog';

const DONE: Record<BulkEditKind | 'delete', string> = {
  move: 'Chuyển trạng thái', assign: 'Giao việc', due: 'Đổi hạn', follow: 'Thêm người theo dõi', unfollow: 'Bỏ người theo dõi', delete: 'Xoá việc',
};

const FOCUS_ON_BAR = 'focus-visible:border-primary-foreground focus-visible:ring-primary-foreground/60';
const BAR_GHOST = `text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground dark:hover:bg-primary-foreground/15 ${FOCUS_ON_BAR}`;
const BAR_OUTLINE = `border border-primary-foreground/40 ${BAR_GHOST}`;
const BAR_PRIMARY = `bg-primary-foreground text-primary hover:bg-primary-foreground/90 hover:text-primary dark:hover:bg-primary-foreground/90 ${FOCUS_ON_BAR}`;

export function TaskBulkBar({ d, selected, onRemove, onClear }: {
  d: IProjectDetail; selected: ITask[]; onRemove: (ids: string[]) => void; onClear: () => void;
}) {
  const p = d.project;
  const [kind, setKind] = useState<BulkEditKind | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [result, setResult] = useState<{ r: IBulkTasksResult; label: string } | null>(null);
  if (selected.length === 0 && !kind && !deleting && !result) return null;

  const done = (r: IBulkTasksResult, label: string) => {
    onRemove(r.applied);
    if (r.skipped.length > 0) setResult({ r, label });
    else toast.success(`${label}: đã áp dụng cho ${r.applied.length} việc`);
  };
  return (
    <>
      {selected.length > 0 && (
        <div className="sticky bottom-3 z-10 mx-3 mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground shadow-xl motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-3 motion-safe:duration-300" data-testid="bulk-bar" role="toolbar" aria-label="Thao tác hàng loạt">
          <span className="font-medium" data-testid="bulk-count">
            Đã chọn <span key={selected.length} className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-primary-foreground px-1.5 font-semibold text-primary tabular-nums motion-safe:animate-in motion-safe:zoom-in-75 motion-safe:duration-200">{selected.length}</span> việc
          </span>
          <Button size="sm" variant="ghost" className={`h-7 px-2 ${BAR_GHOST}`} onClick={onClear} data-testid="bulk-clear"><X /> Bỏ chọn</Button>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" className={BAR_PRIMARY} onClick={() => setKind('move')} data-testid="bulk-move"><MoveRight /> Chuyển trạng thái</Button>
            <Button size="sm" variant="ghost" className={BAR_OUTLINE} onClick={() => setKind('assign')} data-testid="bulk-assign"><UserRoundCog /> Giao cho</Button>
            <Button size="sm" variant="ghost" className={BAR_OUTLINE} onClick={() => setKind('due')} data-testid="bulk-due-btn"><CalendarClock /> Đổi hạn</Button>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" className={BAR_OUTLINE} data-testid="bulk-follow-menu"><Eye /> Theo dõi <ChevronDown /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setKind('follow')} data-testid="bulk-follow"><Eye /> Thêm người theo dõi</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setKind('unfollow')} data-testid="bulk-unfollow"><EyeOff /> Bỏ người theo dõi</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button size="icon-sm" variant="ghost" className={BAR_OUTLINE} aria-label="Thao tác khác" data-testid="bulk-more"><MoreHorizontal /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)} data-testid="bulk-delete"><Trash2 /> Xoá {selected.length} việc…</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      )}
      <TaskBulkDialog projectId={p.id} kind={kind} tasks={selected} columns={d.columns} members={d.members} sequential={p.sequential} canApprove={p.canManage}
        onClose={() => setKind(null)} onResult={(r, k) => done(r, DONE[k])} />
      <TaskBulkDeleteDialog projectId={p.id} tasks={selected} open={deleting} onClose={() => setDeleting(false)} onResult={(r) => done(r, DONE.delete)} />
      <TaskBulkResultDialog result={result?.r ?? null} label={result?.label ?? ''} onClose={() => setResult(null)} />
    </>
  );
}
