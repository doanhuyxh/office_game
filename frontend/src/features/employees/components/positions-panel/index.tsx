import { confirmDialog } from '@/components/common/confirm-dialog';
import { Checkbox } from '@/components/common/checkbox';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useEffect, useState } from 'react';
import { BookOpen, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { FormField } from '@/components/common/FormField';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/common/table';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { useDeletePosition, useMyFinanceAccess, usePositions, useSavePosition } from '../../hooks/useOrg';
import { FINANCE_PERMISSION as FP, type IPosition } from '../../types/employee.types';
import { GuideDialog, type GuideTarget } from '../guide-dialog';

/** Cấp Chuyên viên (PositionLadder.SpecialistLevel ở back-end). */
const SPECIALIST_LEVEL = 6;

/** Quyền tài chính: Ghi sổ / Duyệt chi / Quản trị đều bao hàm Xem (khớp `FinancePermissions.Normalize` ở back-end). */
const FINANCE_OPTIONS = [
  { bit: FP.view, label: 'Xem tài chính', hint: 'Số dư, sổ thu chi, công nợ, hợp đồng bán, lãi / lỗ' },
  { bit: FP.record, label: 'Ghi sổ', hint: 'Ghi thu / chi, ghi nhận đợt thu, chi theo đề nghị đã duyệt (kế toán)' },
  { bit: FP.approve, label: 'Duyệt chi', hint: 'Duyệt đề nghị chi và báo giá giảm sâu (giám đốc)' },
  { bit: FP.admin, label: 'Quản trị tài chính', hint: 'Bật / tắt quyền tài chính của chức vụ, tài khoản tiền, danh mục, khoá sổ' },
] as const;
const normalizeFinance = (v: number) => (v & ~FP.view) !== 0 ? v | FP.view : v;
const financeLabels = (v: number) => FINANCE_OPTIONS.filter((o) => (v & o.bit) !== 0 && !(o.bit === FP.view && (v & ~FP.view) !== 0)).map((o) => o.label);

export function PositionsPanel({ canEdit }: { canEdit: boolean }) {
  const { data: positions = [], isLoading } = usePositions();
  const save = useSavePosition();
  const remove = useDeletePosition();
  const canManageFinance = useMyFinanceAccess().data?.canManage ?? false;
  const [editing, setEditing] = useState<IPosition | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [level, setLevel] = useState('');
  const [selfPublish, setSelfPublish] = useState(false);
  const [manageColumns, setManageColumns] = useState(false);
  const [newsViaAi, setNewsViaAi] = useState(false);
  const [finance, setFinance] = useState(0);
  const [guide, setGuide] = useState<GuideTarget>(null);
  useEffect(() => {
    if (editing === undefined) return;
    save.reset();
    setName(editing?.name ?? '');
    setLevel(editing?.level ? String(editing.level) : '');
    setSelfPublish(editing?.selfPublishDocuments ?? false);
    setManageColumns(editing?.manageTaskColumns ?? false);
    setNewsViaAi(editing?.postNewsViaAi ?? false);
    setFinance(editing?.financePermissions ?? 0);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [editing]);
  const errors = fieldErrors(save.error);
  /** Chỉ chức vụ cấp 1–6 (Chuyên viên trở lên) được tự ban hành tài liệu — back-end kiểm tra lại. */
  const canSelf = Number(level) >= 1 && Number(level) <= SPECIALIST_LEVEL;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate({ id: editing?.id, body: { name, level: Number(level) || 0, sortOrder: editing?.sortOrder ?? 0, selfPublishDocuments: selfPublish && canSelf,
      manageTaskColumns: manageColumns, postNewsViaAi: newsViaAi,
      // Không có quyền quản trị tài chính thì không gửi trường này → back-end giữ nguyên giá trị cũ.
      ...(canManageFinance ? { financePermissions: normalizeFinance(finance) } : {}) } }, {
      onSuccess: () => { toast.success('Đã lưu chức vụ'); setEditing(undefined); },
      onError: (err) => !Object.keys(fieldErrors(err)).length && toast.error(errorMessage(err)),
    });
  };
  const onDelete = async (p: IPosition) => {
    if (await confirmDialog({ title: `Xoá chức vụ "${p.name}"?`, confirmText: 'Xoá', destructive: true, onConfirm: () => remove.mutateAsync(p.id) })) toast.success('Đã xoá');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Chức vụ là <b>cấp bậc</b> (1 = cao nhất), sắp theo cấp. Công việc cụ thể (Lễ tân, Lập trình viên…) ghi ở <b>chức danh</b> trong hồ sơ nhân viên.</p>
        {canEdit && <Button onClick={() => setEditing(null)}><Plus /> Thêm chức vụ</Button>}
      </div>
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow><TableHead className="w-20">Cấp</TableHead><TableHead>Chức vụ</TableHead><TableHead className="text-right">Nhân viên</TableHead><TableHead className="w-32" /></TableRow>
          </TableHeader>
          <TableBody>
            {!isLoading && positions.length === 0 && (
              <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Chưa có chức vụ</TableCell></TableRow>
            )}
            {positions.map((p) => (
              <TableRow key={p.id}>
                <TableCell>{p.level > 0 ? <span className="inline-flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{p.level}</span> : <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                <TableCell><div className="flex flex-wrap items-center gap-2 font-medium">{p.name}{p.selfPublishDocuments && <StatusBadge tone="success">Tự ban hành tài liệu</StatusBadge>}{p.manageTaskColumns && <StatusBadge tone="info">Quản lý trạng thái công việc</StatusBadge>}{p.postNewsViaAi && <StatusBadge tone="info">Đăng bảng tin qua AI</StatusBadge>}{p.financePermissions > 0 && <StatusBadge tone="warning">Tài chính: {financeLabels(p.financePermissions).join(', ')}</StatusBadge>}</div>{p.description && <div className="max-w-md truncate text-xs text-muted-foreground" title={p.description}>{p.description}</div>}</TableCell>
                <TableCell className="text-right">{p.employeeCount}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button variant="ghost" size="icon" aria-label="Mô tả & hướng dẫn" title="Mô tả & hướng dẫn" onClick={() => setGuide({ kind: 'position', id: p.id, name: p.name })}>
                    <BookOpen className={p.hasGuide ? 'text-primary' : undefined} /></Button>
                  {canEdit && <>
                    <Button variant="ghost" size="icon" aria-label="Sửa" onClick={() => setEditing(p)}><Pencil /></Button>
                    <Button variant="ghost" size="icon" aria-label="Xoá" onClick={() => onDelete(p)}><Trash2 /></Button>
                  </>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <GuideDialog target={guide} onClose={() => setGuide(null)} />
      <Dialog open={editing !== undefined} onOpenChange={(o) => !o && setEditing(undefined)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? 'Sửa chức vụ' : 'Thêm chức vụ'}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <DialogBody className="grid gap-4">
              <FormField id="p-name" label="Tên chức vụ *" required autoFocus value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
              <FormField id="p-level" label="Cấp bậc *" type="number" min={1} max={99} required value={level} onChange={(e) => setLevel(e.target.value)}
                hint={`1 = cao nhất. Hiện có: ${[...new Set(positions.map((p) => p.level).filter((l) => l > 0))].map((l) => `${l} ${positions.filter((p) => p.level === l).map((p) => p.name).join('/')}`).join(' · ')}`}
                error={errors.level} />
              <div className="grid gap-1">
                <label className={`flex items-start gap-2 text-sm ${canSelf ? '' : 'opacity-50'}`}>
                  <Checkbox className="mt-0.5" checked={selfPublish && canSelf} disabled={!canSelf} onCheckedChange={(c) => setSelfPublish(c === true)} data-testid="p-self-publish" />
                  <span>Tự ban hành tài liệu (không cần duyệt)
                    <span className="block text-xs text-muted-foreground">
                      {canSelf ? 'Người giữ chức vụ này bấm gửi là tài liệu được ban hành ngay, có số hiệu luôn.' : `Chỉ chức vụ từ cấp Chuyên viên (cấp ${SPECIALIST_LEVEL}) trở lên.`}
                    </span>
                  </span>
                </label>
                {errors.selfPublishDocuments && <p className="text-xs text-destructive">{errors.selfPublishDocuments}</p>}
              </div>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox className="mt-0.5" checked={manageColumns} onCheckedChange={(c) => setManageColumns(c === true)} data-testid="p-manage-task-columns" />
                <span>Quản lý trạng thái công việc
                  <span className="block text-xs text-muted-foreground">Thêm, đổi tên / màu, sắp xếp, xoá trạng thái (cột kanban) ở mọi dự án người giữ chức vụ này xem được.</span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox className="mt-0.5" checked={newsViaAi} onCheckedChange={(c) => setNewsViaAi(c === true)} data-testid="p-post-news-via-ai" />
                <span>Đăng bảng tin qua AI
                  <span className="block text-xs text-muted-foreground">Đăng bài lên Bảng tin qua trợ lý AI (tool create_news_post) như quản trị viên / HR — vd nhân sự quản lý mạng xã hội. Trên web ai cũng đăng được; giới hạn 3 bài gửi email / ngày vẫn áp dụng.</span>
                </span>
              </label>
              {canManageFinance ? (
                <fieldset className="grid gap-2 rounded-lg border p-3" data-testid="p-finance">
                  <legend className="px-1 text-sm font-medium">Quyền tài chính</legend>
                  {FINANCE_OPTIONS.map((o) => {
                    const impliedByOther = o.bit === FP.view && (finance & ~FP.view) !== 0;
                    return (
                      <label key={o.bit} className="flex items-start gap-2 text-sm">
                        <Checkbox className="mt-0.5" checked={(finance & o.bit) !== 0 || impliedByOther} disabled={impliedByOther} data-testid={`p-finance-${o.bit}`}
                          onCheckedChange={(c) => setFinance((v) => normalizeFinance(c === true ? v | o.bit : v & ~o.bit))} />
                        <span>{o.label}<span className="block text-xs text-muted-foreground">{o.hint}</span></span>
                      </label>
                    );
                  })}
                  {errors.financePermissions && <p className="text-xs text-destructive">{errors.financePermissions}</p>}
                  {finance > 0 && (editing?.departmentCount ?? 0) > 1 && (
                    <p className="flex items-start gap-1.5 rounded-md bg-warning/10 p-2 text-xs text-warning">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                      Chức vụ này đang có người ở {editing?.departmentCount} phòng ban — mọi người giữ chức vụ sẽ thấy tiền công ty. Nên tạo chức vụ riêng (vd "Kế toán trưởng") cho người cần xem.
                    </p>
                  )}
                </fieldset>
              ) : (editing?.financePermissions ?? 0) > 0 && (
                <p className="text-xs text-muted-foreground">Quyền tài chính: {financeLabels(editing!.financePermissions).join(', ')} — chỉ quản trị viên / người có quyền "Quản trị tài chính" mới sửa được.</p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(undefined)}>Huỷ</Button>
              <Button type="submit" loading={save.isPending} loadingText="Đang lưu…">Lưu</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
