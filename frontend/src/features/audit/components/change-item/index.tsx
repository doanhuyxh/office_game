import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useDepartments, useEmployees, usePositions } from '@/features/employees';
import { formatDateTime } from '@/utils/date';
import type { IChange } from '../../types/audit.types';
import { ACTION, ENTITY_LABEL, fieldLabel, formatValue, SOURCE_LABEL } from '../../utils/labels';

export function useChangeNames() {
  const employees = useEmployees({ includeResigned: true });
  const departments = useDepartments();
  const positions = usePositions();
  return useMemo(() => {
    const m = new Map<string, string>();
    employees.data?.forEach((e) => { m.set(e.id, `${e.fullName} (${e.code})`); if (e.userId) m.set(e.userId, e.fullName); });
    departments.data?.forEach((d) => m.set(d.id, d.name));
    positions.data?.forEach((p) => m.set(p.id, p.name));
    return m;
  }, [employees.data, departments.data, positions.data]);
}

export function ChangeItem({ c, names }: { c: IChange; names: Map<string, string> }) {
  const softDelete = c.action === 'Modified' && c.changes.some((f) => f.field === 'DeletedAt' && f.old == null && f.new != null);
  const action = softDelete ? ACTION.Deleted : ACTION[c.action];
  const shown = c.changes.filter((f) => !(softDelete && f.field === 'DeletedAt'));
  return (
    <div className="grid gap-2 border-b py-3 last:border-0 sm:grid-cols-[180px_1fr]">
      <div className="text-sm">
        <div className="text-muted-foreground">{formatDateTime(c.occurredAt)}</div>
        <div className="font-medium">{c.userName ?? SOURCE_LABEL.system}</div>
        {c.source === 'ai' && <div className="text-xs text-info">{SOURCE_LABEL.ai}</div>}
      </div>
      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusBadge tone={action.tone}>{action.label}</StatusBadge>
          <span className="text-muted-foreground">{ENTITY_LABEL[c.entity] ?? c.entity}</span>
          {c.entityLabel && <span className="font-medium">{c.entityLabel}</span>}
        </div>
        {shown.length > 0 && (
          <ul className="grid gap-0.5 text-xs">
            {shown.map((f) => (
              <li key={f.field} className="flex flex-wrap items-center gap-1">
                <span className="text-muted-foreground">{fieldLabel(f.field)}:</span>
                {f.masked ? <span className="italic text-muted-foreground">{c.action === 'Added' ? 'đã nhập' : 'đã thay đổi'} (ẩn giá trị)</span> : (
                  c.action === 'Modified'
                    ? <><span className="line-through decoration-destructive/60">{formatValue(f.field, f.old, names)}</span><ArrowRight className="size-3" /><span className="font-medium">{formatValue(f.field, f.new, names)}</span></>
                    : <span>{formatValue(f.field, c.action === 'Deleted' ? f.old : f.new, names)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
