import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { PhoneField } from '@/components/common/phone-field';
import { FormField } from '@/components/common/FormField';
import { Label } from '@/components/common/label';
import { SelectField } from '@/components/common/SelectField';
import { SearchSelectField } from '@/components/common/SearchSelectField';
import { Textarea } from '@/components/common/textarea';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { useDepartments, useEmployees, useNextEmployeeCode, usePositions, useSaveEmployee } from '../../hooks/useOrg';
import type { IEmployee, IUpsertEmployee } from '../../types/employee.types';
import { STATUS_LABEL, today } from '../../utils/labels';
import { departmentOptions, positionLabel, suggestedManager } from '../../utils/orgTree';

const empty = (): IUpsertEmployee => ({
  code: '', fullName: '', email: '', phone: '', dateOfBirth: null,
  departmentId: null, positionId: null, jobTitle: '', managerId: null, status: 'Probation', joinedAt: today(), note: '',
});

/** Thêm / sửa hồ sơ nhân viên (HR). */
export function EmployeeFormDialog({ open, onOpenChange, employee, note, dateOfBirth }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  employee?: IEmployee | null;
  note?: string | null;
  dateOfBirth?: string | null;
}) {
  const isEdit = !!employee;
  const save = useSaveEmployee();
  const { data: departments = [] } = useDepartments();
  const { data: positions = [] } = usePositions();
  const { data: employees = [] } = useEmployees();
  const { data: nextCode } = useNextEmployeeCode(open && !isEdit);
  const [form, setForm] = useState<IUpsertEmployee>(empty);

  useEffect(() => {
    if (!open) return;
    save.reset();
    setForm(employee
      ? {
          code: employee.code, fullName: employee.fullName, email: employee.email ?? '', phone: employee.phone ?? '',
          dateOfBirth: dateOfBirth ?? null, departmentId: employee.departmentId, positionId: employee.positionId, jobTitle: employee.jobTitle ?? '',
          managerId: employee.managerId, status: employee.status === 'Resigned' ? null : employee.status,
          joinedAt: employee.joinedAt ?? '', note: note ?? '',
        }
      : empty());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, employee?.id]);

  const set = <K extends keyof IUpsertEmployee>(k: K, v: IUpsertEmployee[K]) => setForm((f) => ({ ...f, [k]: v }));
  const errors = fieldErrors(save.error);
  const suggestion = suggestedManager(departments, form.departmentId, employee?.id);
  const suggestionName = employees.find((x) => x.id === suggestion)?.fullName;
  /** Đổi phòng ban: tự điền quản lý = trưởng phòng nếu ô quản lý đang trống hoặc đang là gợi ý cũ (HR đã chọn tay thì giữ). */
  const changeDepartment = (v: string | null) => setForm((f) => {
    const oldSuggestion = suggestedManager(departments, f.departmentId, employee?.id);
    const next = suggestedManager(departments, v, employee?.id);
    return { ...f, departmentId: v, managerId: !f.managerId || f.managerId === oldSuggestion ? next : f.managerId };
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    save.mutate(
      { id: employee?.id, body: { ...form, dateOfBirth: form.dateOfBirth || null, jobTitle: form.jobTitle?.trim() || null } },
      {
        onSuccess: (d) => {
          toast.success(isEdit ? 'Đã lưu hồ sơ' : `Đã thêm nhân viên ${d.employee.code}`);
          onOpenChange(false);
        },
        onError: (err) => !Object.keys(fieldErrors(err)).length && toast.error(errorMessage(err)),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Sửa hồ sơ ${employee!.code}` : 'Thêm nhân viên'}</DialogTitle>
          <DialogDescription>Thông tin hồ sơ. Tài khoản đăng nhập cấp riêng sau khi lưu.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
          <DialogBody className="grid gap-4 sm:grid-cols-2">
            <FormField id="code" label="Mã nhân viên" value={form.code ?? ''} maxLength={30} onChange={(e) => set('code', e.target.value)}
              placeholder={nextCode?.code} hint={isEdit ? undefined : `Để trống = tự sinh (${nextCode?.code ?? 'NV…'})`} error={errors.code} />
            <FormField id="fullName" label="Họ tên *" required value={form.fullName} onChange={(e) => set('fullName', e.target.value)} error={errors.fullName} />
            <FormField id="email" label="Email cá nhân" type="email" value={form.email ?? ''} maxLength={256} onChange={(e) => set('email', e.target.value)}
              hint="Dùng để gửi lời mời / đặt lại mật khẩu" error={errors.email} />
            <PhoneField id="phone" label="Số điện thoại" value={form.phone} onValueChange={(v) => set('phone', v)} error={errors.phone} />
            <SelectField id="departmentId" label="Phòng ban" allowEmpty value={form.departmentId} onChange={changeDepartment}
              options={departmentOptions(departments)} error={errors.departmentId} />
            <SelectField id="positionId" label="Chức vụ" allowEmpty value={form.positionId} onChange={(v) => set('positionId', v)}
              options={positions.map((p) => ({ value: p.id, label: positionLabel(p) }))} error={errors.positionId} />
            <FormField id="jobTitle" label="Chức danh" value={form.jobTitle ?? ''} maxLength={150} onChange={(e) => set('jobTitle', e.target.value)}
              placeholder="Vd: Lễ tân, Lập trình viên, Kế toán viên" hint="Công việc cụ thể — khác chức vụ (cấp bậc)" error={errors.jobTitle} />
            <SearchSelectField id="managerId" label="Quản lý trực tiếp" allowEmpty value={form.managerId} onChange={(v) => set('managerId', v)}
              options={employees.filter((x) => x.id !== employee?.id).map((x) => ({ value: x.id, label: `${x.code} · ${x.fullName}`, hint: x.departmentName ?? undefined }))}
              error={errors.managerId} />
            {suggestion && form.managerId !== suggestion && (
              <button type="button" className="-mt-2 text-left text-xs text-primary hover:underline sm:col-start-2" onClick={() => set('managerId', suggestion)}>
                Gợi ý: trưởng phòng {suggestionName ?? ''} — bấm để chọn
              </button>
            )}
            {employee?.status === 'Resigned' ? (
              <div className="grid gap-2"><Label>Trạng thái</Label><p className="text-sm text-muted-foreground">Đã nghỉ việc (dùng "Khôi phục" để đi làm lại)</p></div>
            ) : (
              <SelectField id="status" label="Trạng thái" value={form.status} onChange={(v) => set('status', v as IUpsertEmployee['status'])}
                options={(['Probation', 'Active'] as const).map((s) => ({ value: s, label: STATUS_LABEL[s] }))} error={errors.status} />
            )}
            <FormField id="joinedAt" label="Ngày vào làm *" type="date" required value={form.joinedAt} onChange={(e) => set('joinedAt', e.target.value)} error={errors.joinedAt} />
            <FormField id="dateOfBirth" label="Ngày sinh" type="date" value={form.dateOfBirth ?? ''} onChange={(e) => set('dateOfBirth', e.target.value || null)} />
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="note">Ghi chú</Label>
              <Textarea id="note" rows={2} maxLength={2000} value={form.note ?? ''} onChange={(e) => set('note', e.target.value)} aria-invalid={!!errors.note} />
              {errors.note && <p className="text-sm text-destructive">{errors.note}</p>}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Huỷ</Button>
            <Button type="submit" loading={save.isPending} loadingText="Đang lưu…">Lưu</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
