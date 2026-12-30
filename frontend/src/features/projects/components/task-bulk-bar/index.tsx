import { useState } from 'react';
import { toast } from 'sonner';
import { CalendarClock, ChevronDown, Eye, EyeOff, MoreHorizontal, MoveRight, Trash2, UserRoundCog } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/common/dropdown-menu';
import { SelectionAction, SelectionBar } from '@/components/common/selection-bar';
import type { IBulkTasksResult, IProjectDetail, ITask } from '../../types/project.types';
import { TaskBulkDeleteDialog } from '../task-bulk-delete-dialog';
import { TaskBulkDialog, type BulkEditKind } from '../task-bulk-dialog';
import { TaskBulkResultDialog } from '../task-bulk-result-dialog';

const DONE: Record<BulkEditKind | 'delete', string> = {
  move: 'Chuyển trạng thái', assign: 'Giao việc', due: 'Đổi hạn', follow: 'Thêm người theo dõi', unfollow: 'Bỏ người theo dõi', delete: 'Xoá việc',
};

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
        <SelectionBar count={selected.length} unit="việc" onClear={onClear} className="mx-3 mb-3" data-testid="bulk-bar" countTestId="bulk-count" clearTestId="bulk-clear">
          <SelectionAction tone="primary" onClick={() => setKind('move')} data-testid="bulk-move"><MoveRight /> Chuyển trạng thái</SelectionAction>
          <SelectionAction onClick={() => setKind('assign')} data-testid="bulk-assign"><UserRoundCog /> Giao cho</SelectionAction>
          <SelectionAction onClick={() => setKind('due')} data-testid="bulk-due-btn"><CalendarClock /> Đổi hạn</SelectionAction>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <SelectionAction data-testid="bulk-follow-menu"><Eye /> Theo dõi <ChevronDown /></SelectionAction>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setKind('follow')} data-testid="bulk-follow"><Eye /> Thêm người theo dõi</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setKind('unfollow')} data-testid="bulk-unfollow"><EyeOff /> Bỏ người theo dõi</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <SelectionAction size="icon-sm" aria-label="Thao tác khác" data-testid="bulk-more"><MoreHorizontal /></SelectionAction>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)} data-testid="bulk-delete"><Trash2 /> Xoá {selected.length} việc…</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SelectionBar>
      )}
      <TaskBulkDialog projectId={p.id} kind={kind} tasks={selected} columns={d.columns} members={d.members} sequential={p.sequential} canApprove={p.canManage}
        onClose={() => setKind(null)} onResult={(r, k) => done(r, DONE[k])} />
      <TaskBulkDeleteDialog projectId={p.id} tasks={selected} open={deleting} onClose={() => setDeleting(false)} onResult={(r) => done(r, DONE.delete)} />
      <TaskBulkResultDialog result={result?.r ?? null} label={result?.label ?? ''} onClose={() => setResult(null)} />
    </>
  );
}
