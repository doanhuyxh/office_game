import { confirmDialog } from '@/components/common/confirm-dialog';
import { useState } from 'react';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/common/button';
import { PersonAvatar } from '@/components/common/PersonAvatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/common/select';
import { SelectField } from '@/components/common/SelectField';
import { BotBadge } from '@/components/common/bot-badge';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useEmployees } from '@/features/employees';
import { errorMessage } from '@/utils/errors';
import { projectApi } from '../../api/project.api';
import { useProjectMutation } from '../../hooks/useProjects';
import type { IProjectDetail, MemberRole } from '../../types/project.types';

const ROLE_OPTIONS: { value: MemberRole; label: string }[] = [{ value: 'Member', label: 'Thành viên' }, { value: 'Manager', label: 'Quản lý dự án' }];
const roleLabel = (r: MemberRole) => ROLE_OPTIONS.find((o) => o.value === r)?.label ?? r;

/** Thành viên + vai trò. Thành viên vào được kho tài liệu dự án; quản lý dự án quản lý kho, mốc, phân bổ. Luôn còn ≥ 1 quản lý. */
export function MembersPanel({ d }: { d: IProjectDetail }) {
  const p = d.project;
  const employees = useEmployees().data ?? [];
  const [role, setRole] = useState<MemberRole>('Member');
  const add = useProjectMutation((ids: string[]) => projectApi.addMembers(p.id, ids, role));
  const change = useProjectMutation((a: { id: string; role: MemberRole }) => projectApi.changeRole(p.id, a.id, a.role));
  const remove = useProjectMutation((id: string) => projectApi.removeMember(p.id, id));
  const onErr = (err: unknown) => toast.error(errorMessage(err));
  const memberIds = new Set(d.members.map((m) => m.employeeId));
  const managerCount = d.members.filter((m) => m.role === 'Manager').length;
  return (
    <div className="grid grid-cols-1 gap-3">
      {p.canManage && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-72"><SelectField id="mb-add" label="Thêm thành viên" allowEmpty emptyLabel="— Chọn người —" value={null}
            onChange={(v) => v && add.mutate([v], { onSuccess: () => toast.success('Đã thêm'), onError: onErr })}
            options={employees.filter((e) => !memberIds.has(e.id)).map((e) => ({ value: e.id, label: `${e.fullName} (${e.code})` }))} /></div>
          <div className="w-40"><SelectField id="mb-role" label="Vai trò khi thêm" value={role} onChange={(v) => setRole((v ?? 'Member') as MemberRole)}
            options={ROLE_OPTIONS} /></div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-2">
        {d.members.map((m) => {
          // Quản lý cuối cùng: back-end chặn đổi vai trò / bỏ — FE khoá sẵn để khỏi bấm vô ích.
          const lastManager = m.role === 'Manager' && managerCount <= 1;
          const changing = change.isPending && change.variables?.id === m.employeeId;
          return (
            <div key={m.employeeId} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-card px-3 py-2 text-sm" data-testid="member-row">
              <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
                <PersonAvatar name={m.fullName} url={m.avatarUrl} className="shrink-0" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="min-w-0 truncate font-medium" title={m.fullName}>{m.fullName}</span>
                    {m.isBot && <BotBadge />}
                    {!m.isActive && <StatusBadge tone="muted">Đã nghỉ</StatusBadge>}
                  </div>
                  {m.code && <div className="text-xs text-muted-foreground">{m.code}</div>}
                </div>
              </div>
              {p.canManage ? (
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <Select value={m.role} disabled={lastManager || changing}
                    onValueChange={(v) => change.mutate({ id: m.employeeId, role: v as MemberRole }, { onSuccess: () => toast.success('Đã đổi vai trò'), onError: onErr })}>
                    <SelectTrigger size="sm" className="w-36" aria-label={`Vai trò ${m.fullName}`} title={lastManager ? 'Dự án cần ít nhất một quản lý' : undefined}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Button size="icon-sm" variant="ghost" className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`Bỏ ${m.fullName}`} title={lastManager ? 'Không bỏ được quản lý dự án cuối cùng' : 'Bỏ khỏi dự án'} disabled={lastManager}
                    onClick={async () => await confirmDialog({ title: `Bỏ ${m.fullName} khỏi dự án?`, confirmText: 'Bỏ khỏi dự án', destructive: true, onConfirm: () => remove.mutateAsync(m.employeeId) })}>
                    <Trash2 />
                  </Button>
                </div>
              ) : <StatusBadge tone={m.role === 'Manager' ? 'primary' : 'muted'} className="ml-auto">{roleLabel(m.role)}</StatusBadge>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
