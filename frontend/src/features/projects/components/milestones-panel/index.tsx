import { confirmDialog, promptDialog } from '@/components/common/confirm-dialog';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Pencil, Plus, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import { Button } from '@/components/common/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { FormField } from '@/components/common/FormField';
import { SelectField } from '@/components/common/SelectField';
import { StatusBadge } from '@/components/common/StatusBadge';
import { fmtDate, todayVn } from '@/features/finance';
import { ApiError } from '@/services/api-client';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { projectApi } from '../../api/project.api';
import { useInstallments, useProjectMutation, useTasks } from '../../hooks/useProjects';
import type { IMilestone, IMilestoneOpenTask, IMilestoneRequest, IProjectDetail, ISalesContractRef } from '../../types/project.types';
import { MAX_MILESTONE_FILES, uploadAll } from '../../utils/attachments';
import { MilestoneAttachments } from '../milestone-attachments';
import { MilestoneFilePicker } from '../milestone-file-picker';

const onErr = (err: unknown) => !Object.keys(fieldErrors(err)).length && toast.error(errorMessage(err));

/** Mốc nghiệm thu. Dự án làm cho khách: gắn đợt thu của hợp đồng → nghiệm thu xong thì đợt thu đến hạn (kế toán + người phụ trách HĐ được báo). */
export function MilestonesPanel({ d }: { d: IProjectDetail }) {
  const p = d.project;
  const [edit, setEdit] = useState<IMilestone | null | undefined>(undefined);
  const [accepting, setAccepting] = useState<IMilestone | null>(null);
  const remove = useProjectMutation(projectApi.deleteMilestone);
  const unaccept = useProjectMutation((a: { id: string; reason: string }) => projectApi.unacceptMilestone(a.id, a.reason));
  // TEST-278: lỗi (409 đợt thu đã có tiền thu, dự án đóng…) → promptDialog toast thông điệp server, hộp vẫn mở.
  const askUnaccept = (m: IMilestone) => promptDialog({
    title: `Huỷ nghiệm thu "${m.title}"?`,
    description: `Mốc về "Chưa nghiệm thu", lý do được nối vào ghi chú; tệp biên bản giữ nguyên.${m.installmentTitle
      ? `\nĐợt thu "${m.installmentTitle}" được trả lại hạn cũ (nếu kế toán chưa sửa hạn) và kế toán được báo. Đợt đã có tiền thu thì không huỷ được.` : ''}`,
    label: 'Lý do huỷ *', placeholder: 'Bấm nhầm…', multiline: true, required: true, confirmText: 'Huỷ nghiệm thu', cancelText: 'Đóng', destructive: true,
    onConfirm: async (reason) => {
      await unaccept.mutateAsync({ id: m.id, reason });
      toast.success('Đã huỷ nghiệm thu');
    },
  });
  const canEdit = p.canManage && p.status === 'Active';
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{p.contracts.length ? `Gắn đợt thu của HĐ ${p.contracts.map((c) => c.code).join(', ')}: nghiệm thu mốc → đợt thu đến hạn, kế toán được báo.` : 'Dự án nội bộ — mốc chỉ để theo dõi tiến độ.'}</p>
        {canEdit && <Button size="sm" variant="outline" onClick={() => setEdit(null)}><Plus /> Thêm mốc</Button>}
      </div>
      {d.milestones.length === 0 && <p className="text-sm text-muted-foreground">Chưa có mốc.</p>}
      {d.milestones.map((m) => (
        <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3" data-testid="milestone-row">
          <div className="grid gap-0.5 text-sm">
            <div className="flex items-center gap-2 font-medium">{m.title}
              {m.status === 'Accepted' ? <StatusBadge tone="success">Đã nghiệm thu {fmtDate(m.acceptedOn)}</StatusBadge> : <StatusBadge tone="muted">Chưa nghiệm thu</StatusBadge>}</div>
            <div className="text-xs text-muted-foreground">{m.dueOn && `Dự kiến ${fmtDate(m.dueOn)} · `}{m.tasksDone}/{m.tasksOpen + m.tasksDone} việc xong
              {m.installmentTitle && ` · Đợt thu: ${m.installmentTitle}`}{m.acceptedByName && ` · ${m.acceptedByName}`}</div>
            {m.note && <div className="whitespace-pre-line text-xs text-muted-foreground">{m.note}</div>}
          </div>
          {canEdit && m.status === 'Open' && <div className="flex gap-1">
            <Button size="sm" onClick={() => setAccepting(m)}><CheckCircle2 /> Nghiệm thu</Button>
            <Button size="icon" variant="ghost" aria-label="Sửa mốc" onClick={() => setEdit(m)}><Pencil /></Button>
            <Button size="icon" variant="ghost" aria-label="Xoá mốc" onClick={async () => await confirmDialog({ title: `Xoá mốc "${m.title}"?`,
              description: m.attachments?.length ? `Xoá luôn ${m.attachments.length} tệp đính kèm của mốc.` : undefined, confirmText: 'Xoá', destructive: true, onConfirm: () => remove.mutateAsync(m.id) })}><Trash2 /></Button>
          </div>}
          {canEdit && m.status === 'Accepted' && <Button size="sm" variant="outline" onClick={() => void askUnaccept(m)}><Undo2 /> Huỷ nghiệm thu</Button>}
          <MilestoneAttachments milestone={m} canEdit={canEdit} />
        </div>
      ))}
      <MilestoneDialog projectId={p.id} contracts={p.contracts} milestone={edit} used={d.milestones.filter((m) => m.installmentId).map((m) => m.installmentId!)} onClose={() => setEdit(undefined)} />
      <AcceptDialog projectId={p.id} milestone={accepting} onClose={() => setAccepting(null)} />
    </div>
  );
}

function MilestoneDialog({ projectId, contracts, milestone, used, onClose }: { projectId: string; contracts: ISalesContractRef[]; milestone: IMilestone | null | undefined; used: string[]; onClose: () => void }) {
  const open = milestone !== undefined;
  const code = (id: string) => contracts.find((c) => c.id === id)?.code;
  const installments = (useInstallments(open && contracts.length ? projectId : null).data ?? []).filter((i) => !i.cancelled && (!used.includes(i.id) || i.id === milestone?.installmentId));
  const [f, setF] = useState<IMilestoneRequest>({ title: '' });
  const save = useProjectMutation((b: IMilestoneRequest): Promise<unknown> => (milestone ? projectApi.updateMilestone(milestone.id, b) : projectApi.addMilestone(projectId, b)));
  useEffect(() => { if (open) { save.reset(); setF(milestone ? { title: milestone.title, dueOn: milestone.dueOn ?? '', installmentId: milestone.installmentId, note: milestone.note ?? '' } : { title: '', dueOn: '', installmentId: null, note: '' }); }
    /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open, milestone?.id]);
  const errors = fieldErrors(save.error);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{milestone ? 'Sửa mốc' : 'Thêm mốc nghiệm thu'}</DialogTitle></DialogHeader>
        <form className="contents" onSubmit={(e) => { e.preventDefault(); save.mutate({ ...f, dueOn: f.dueOn || null, note: f.note || null }, { onSuccess: () => { toast.success('Đã lưu mốc'); onClose(); }, onError: onErr }); }}>
          <DialogBody className="grid gap-3">
          <FormField id="ms-title" label="Tên mốc *" required autoFocus maxLength={200} placeholder="Bàn giao MVP" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} error={errors.title} />
          <FormField id="ms-due" label="Ngày dự kiến" type="date" value={f.dueOn ?? ''} onChange={(e) => setF({ ...f, dueOn: e.target.value })} />
          {contracts.length > 0 && <SelectField id="ms-inst" label="Đợt thu gắn với mốc" allowEmpty emptyLabel="— Không gắn —" value={f.installmentId ?? null} onChange={(v) => setF({ ...f, installmentId: v })}
            options={installments.map((i) => ({ value: i.id, label: `${contracts.length > 1 ? `HĐ ${code(i.contractId)} · ` : ''}${i.title} (hạn ${fmtDate(i.dueOn)})` }))} error={errors.installmentId} />}
          <FormField id="ms-note" label="Ghi chú" maxLength={1000} value={f.note ?? ''} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </DialogBody>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Huỷ</Button><Button type="submit" loading={save.isPending} loadingText="Đang lưu…">Lưu</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** 409 "Mốc còn N việc chưa xong" (TEST-276): server trả `openTasks` + `tasks` (≤ 10 việc đầu). */
function openTasksConflict(err: unknown): { openTasks: number; tasks: IMilestoneOpenTask[] } | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const x = err.problem as { openTasks?: number; tasks?: IMilestoneOpenTask[] };
  return typeof x.openTasks === 'number' ? { openTasks: x.openTasks, tasks: x.tasks ?? [] } : null;
}

function AcceptDialog({ projectId, milestone, onClose }: { projectId: string; milestone: IMilestone | null; onClose: () => void }) {
  const [date, setDate] = useState(todayVn());
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  // Tệp biên bản / ảnh (TEST-277): tải lên khi bấm nghiệm thu (vé + PUT S3) rồi gửi uploadIds cùng lệnh nghiệm thu; bấm lại sau 409 thì tải lại (vé cũ tự dọn sau 24 giờ).
  const run = useProjectMutation(async (a: { id: string; force: boolean }) =>
    projectApi.acceptMilestone(a.id, date, note || null, a.force, await uploadAll(files, (f) => projectApi.createMilestoneUpload(a.id, f))));
  useEffect(() => { if (milestone) { run.reset(); setDate(todayVn()); setNote(''); setFiles([]); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [milestone?.id]);
  const errors = fieldErrors(run.error);
  // Cảnh báo việc còn mở: danh sách lấy từ việc của dự án (đã có cache ở trang dự án); server trả 409 (dữ liệu đã đổi) → dùng danh sách của server.
  const tasks = useTasks(projectId, !!milestone && milestone.tasksOpen > 0).data;
  const conflict = openTasksConflict(run.error);
  const openList = conflict?.tasks ?? (tasks ?? []).filter((t) => t.milestoneId === milestone?.id && !t.done).map((t) => ({ code: t.code, title: t.title }));
  const openCount = conflict?.openTasks ?? milestone?.tasksOpen ?? 0;
  const submit = (force: boolean) => milestone && run.mutate({ id: milestone.id, force }, {
    onSuccess: () => { toast.success('Đã nghiệm thu'); onClose(); },
    onError: (err) => !openTasksConflict(err) && onErr(err),
  });
  return (
    <Dialog open={!!milestone} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nghiệm thu: {milestone?.title}</DialogTitle>
          <DialogDescription>{milestone?.installmentTitle ? `Đợt thu "${milestone.installmentTitle}" sẽ đến hạn từ ngày nghiệm thu; kế toán được báo.` : 'Ghi nhận khách đã nghiệm thu mốc này.'} Bấm nhầm thì huỷ nghiệm thu được (khi đợt thu chưa có tiền thu).</DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-4">
        {openCount > 0 && (
          <div className="grid gap-1.5 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" data-testid="milestone-open-tasks">
            <div className="flex items-center gap-2 font-medium text-warning"><TriangleAlert className="size-4 shrink-0" /> Mốc còn {openCount} việc chưa xong</div>
            {openList.length > 0 && <ul className="grid gap-0.5 text-xs">
              {openList.map((t) => <li key={t.code} className="truncate"><span className="font-mono text-muted-foreground">{t.code}</span> {t.title}</li>)}
              {openCount > openList.length && <li className="text-muted-foreground">… và {openCount - openList.length} việc khác</li>}
            </ul>}
            <p className="text-xs text-muted-foreground">Vẫn nghiệm thu thì ghi chú được nối "(Nghiệm thu khi còn {openCount} việc chưa xong)".</p>
          </div>
        )}
        <FormField id="ac-date" label="Ngày nghiệm thu *" type="date" max={todayVn()} value={date} onChange={(e) => setDate(e.target.value)} error={errors.acceptedOn} />
        <FormField id="ac-note" label="Ghi chú (biên bản…)" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="grid gap-1.5"><span className="text-sm font-medium">Biên bản / ảnh nghiệm thu</span>
          <MilestoneFilePicker files={files} onChange={setFiles} max={MAX_MILESTONE_FILES - (milestone?.attachments?.length ?? 0)} disabled={run.isPending} /></div>
        </DialogBody>
        <DialogFooter><Button variant="outline" onClick={onClose}>Huỷ</Button>
          {openCount > 0
            ? <Button loading={run.isPending} disabled={!date} onClick={() => submit(true)}>Vẫn nghiệm thu</Button>
            : <Button loading={run.isPending} disabled={!date} onClick={() => submit(false)}>Xác nhận nghiệm thu</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
