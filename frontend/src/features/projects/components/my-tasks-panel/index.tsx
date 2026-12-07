import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronUp, Maximize2, Minimize2 } from 'lucide-react';
import { Button } from '@/components/common/button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { fmtDate } from '@/features/finance';
import type { ITask } from '../../types/project.types';
import { readStored, writeStored } from '../../utils/task-list';
import { ColumnBadge } from '../column-badge';

const VIEW_KEY = 'projects.myTasks.view';
const VIEWS = ['normal', 'collapsed', 'full'] as const;
type View = (typeof VIEWS)[number];
const PREVIEW = 8;

/** Khung "Việc của tôi" ở trang Dự án (TEST-274): thu nhỏ chỉ còn tiêu đề · thường 8 việc đầu · mở full hiện hết (cuộn trong khung).
 *  Chế độ nhớ trong localStorage. */
export function MyTasksPanel({ tasks }: { tasks: ITask[] }) {
  const [view, setViewState] = useState<View>(() => readStored(VIEW_KEY, VIEWS, 'normal'));
  const setView = (v: View) => { setViewState(v); writeStored(VIEW_KEY, v); };
  const overdue = tasks.filter((t) => t.overdue).length;
  const collapsed = view === 'collapsed';
  const full = view === 'full';
  const shown = full ? tasks : tasks.slice(0, PREVIEW);
  const hidden = tasks.length - shown.length;
  return (
    <div className="rounded-xl border bg-card p-3" data-testid="my-tasks-panel">
      <div className={`flex items-center justify-between gap-2 ${collapsed ? '' : 'mb-2'}`}>
        <div className="min-w-0 text-sm font-medium">
          Việc của tôi ({tasks.length}) {overdue > 0 && <StatusBadge tone="danger">{overdue} quá hạn</StatusBadge>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!collapsed && tasks.length > PREVIEW && (
            <Button variant="ghost" size="icon-sm" onClick={() => setView(full ? 'normal' : 'full')}
              title={full ? 'Thu gọn' : 'Mở full'} aria-label={full ? 'Thu gọn' : 'Mở full'}>
              {full ? <Minimize2 /> : <Maximize2 />}
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" onClick={() => setView(collapsed ? 'normal' : 'collapsed')}
            title={collapsed ? 'Mở rộng' : 'Thu nhỏ'} aria-label={collapsed ? 'Mở rộng' : 'Thu nhỏ'} aria-expanded={!collapsed}>
            {collapsed ? <ChevronDown /> : <ChevronUp />}
          </Button>
        </div>
      </div>
      {!collapsed && (
        <>
          <ul className={`grid gap-1 text-sm ${full ? 'max-h-[60vh] overflow-auto pr-1' : ''}`}>
            {shown.map((t) => (
              <li key={t.id}><Link to="/projects/$projectId" params={{ projectId: t.projectId }} search={{ task: t.id }} className="hover:underline">
                <span className="text-muted-foreground">{t.code}</span> {t.title} <span className="text-xs text-muted-foreground">· {t.projectName}</span>
                {t.dueOn && <span className={`text-xs ${t.overdue ? 'text-destructive' : 'text-muted-foreground'}`}> · hạn {fmtDate(t.dueOn)}</span>}
                <ColumnBadge name={t.columnName} color={t.columnColor} className="ml-2" />
              </Link></li>
            ))}
          </ul>
          {hidden > 0 && (
            <button type="button" onClick={() => setView('full')} className="mt-2 text-xs text-primary hover:underline">
              Xem thêm {hidden} việc
            </button>
          )}
        </>
      )}
    </div>
  );
}
