import { formatPhone } from '@/utils/phone';
import { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/common/badge';
import { Button } from '@/components/common/button';
import { Checkbox } from '@/components/common/checkbox';
import { Input } from '@/components/common/input';
import { SelectField } from '@/components/common/SelectField';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/common/table';
import { TablePagination, usePageState } from '@/components/common/pagination';
import { useDebounce } from '@/hooks/useDebounce';
import { errorMessage } from '@/utils/errors';
import { formatDate } from '@/utils/date';
import { downloadUrl } from '@/utils/money';
import { employeesApi, orgKeys } from '../../api/org.api';
import { useDepartments, useEmployeesPage, useOfficePresence } from '../../hooks/useOrg';
import { PATHS } from '@/config/paths';
import type { IEmployee } from '../../types/employee.types';
import { ROLE_LABEL, STATUS_LABEL, STATUS_VARIANT } from '../../utils/labels';
import { AccountBadge } from '../account-badge';
import { OfficeCell, OfficeDot } from '../office-status';
import { useEmployeeActions } from '../employee-actions';
import { BulkActionBar } from '../bulk-action-bar';
import { BulkResignDialog } from '../bulk-resign-dialog';
import { BulkUpdateDialog } from '../bulk-update-dialog';
import { departmentOptions } from '../../utils/orgTree';
import { PersonAvatar } from '@/components/common/PersonAvatar';
import { ColumnsMenu, useColumns, type ColumnDef } from '@/components/common/columns';

type DialogState = { kind: 'bulk-update' | 'bulk-resign' } | null;

const NO_SELECTION = new Map<string, IEmployee>();

export function EmployeeTable({ canEdit, resigned = false }: { canEdit: boolean; resigned?: boolean }) {
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const debounced = useDebounce(search, 300);
  const [inOfficeOn, setInOffice] = useState(false);
  const presence = useOfficePresence(!resigned);
  const officeUnknown = presence.isError || presence.data?.available === false;
  const office = useMemo(() => new Map(officeUnknown ? [] : presence.data?.items.map((x) => [x.employeeId, x])), [presence.data, officeUnknown]);
  const inOffice = inOfficeOn && !resigned && !officeUnknown;
  const filter = { search: debounced, departmentId: departmentId ?? undefined, onlyResigned: canEdit && resigned, inOffice };
  const filterKey = `${debounced}|${departmentId ?? ''}|${filter.onlyResigned}|${inOffice}`;
  const pg = usePageState(resigned ? 'employees-resigned' : 'employees', filterKey);
  const { data, isLoading, error } = useEmployeesPage(filter, pg.query);
  const employees = data?.items ?? [];
  const showStatus = canEdit || employees.some((e) => e.status);
  const columnDefs = useMemo<ColumnDef[]>(() => [
    { id: 'code', label: 'Mã' }, { id: 'name', label: 'Họ tên', required: true },
    ...(resigned ? [] : [{ id: 'office', label: 'Văn phòng ảo' }]), { id: 'department', label: 'Phòng ban' },
    { id: 'position', label: 'Chức vụ · chức danh' }, { id: 'manager', label: 'Quản lý' },
    ...(showStatus ? [{ id: 'status', label: 'Trạng thái' }] : []), ...(canEdit ? [{ id: 'account', label: 'Tài khoản' }] : []),
  ], [showStatus, canEdit, resigned]);
  const cols = useColumns('employees', columnDefs);
  const v = cols.show;
  const showOffice = !resigned && v('office');
  const { data: departments = [] } = useDepartments();
  const [dialog, setDialog] = useState<DialogState>(null);
  const close = () => setDialog(null);

  const actions = useEmployeeActions();
  const onError = (err: unknown) => toast.error(errorMessage(err));

  const qc = useQueryClient();
  const [sel, setSel] = useState({ key: filterKey, items: NO_SELECTION, allMatching: false });
  const selected = sel.key === filterKey ? sel.items : NO_SELECTION;
  const allMatching = sel.key === filterKey && sel.allMatching;
  const [loadingAll, setLoadingAll] = useState(false);
  if (inOfficeOn && officeUnknown) {
    setInOffice(false);
    setSel({ key: filterKey, items: NO_SELECTION, allMatching: false });
    setDialog(null);
  }
  const pageSelected = employees.filter((e) => selected.has(e.id)).length;
  const pageAllSelected = employees.length > 0 && pageSelected === employees.length;
  const setSelected = (items: Map<string, IEmployee>, all = false) => setSel({ key: filterKey, items, allMatching: all });
  const toggle = (e: IEmployee, on: boolean) => {
    const next = new Map(selected);
    if (on) next.set(e.id, e); else next.delete(e.id);
    setSelected(next);
  };
  const togglePage = (on: boolean) => {
    const next = new Map(selected);
    employees.forEach((e) => (on ? next.set(e.id, e) : next.delete(e.id)));
    setSelected(next);
  };
  const clearSelection = () => setSelected(new Map());
  useEffect(() => {
    if (inOffice && error) void qc.invalidateQueries({ queryKey: orgKeys.officePresence });
  }, [inOffice, error, qc]);
  const selectAllMatching = async () => {
    setLoadingAll(true);
    try {
      const all = await qc.fetchQuery({ queryKey: orgKeys.employees(filter), queryFn: () => employeesApi.list(filter) });
      setSelected(new Map(all.map((e) => [e.id, e])), true);
    } catch (err) {
      onError(err);
      if (inOffice) void qc.invalidateQueries({ queryKey: orgKeys.officePresence });
    } finally { setLoadingAll(false); }
  };
  const exportSelected = () => downloadUrl(employeesApi.exportUrl(allMatching && !inOffice ? { filter } : { ids: [...selected.keys()] }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input placeholder="Tìm theo tên, mã, email…" className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="w-56">
          <SelectField id="filter-dept" label="Phòng ban" allowEmpty emptyLabel="Tất cả phòng ban" value={departmentId} onChange={setDepartmentId}
            options={departmentOptions(departments)} />
        </div>
        {!resigned && (
          <Button variant={inOffice ? 'default' : 'outline'} aria-pressed={inOffice} disabled={officeUnknown} data-testid="filter-in-office"
            title={officeUnknown ? 'Không rõ ai đang ở văn phòng' : undefined}
            onClick={() => { setInOffice(!inOffice); clearSelection(); }}>
            <Building2 /> Đang ở văn phòng · {officeUnknown || !presence.data ? '?' : office.size}
          </Button>
        )}
        <div className="ms-auto flex items-center gap-2">
          <ColumnsMenu state={cols} />
          {canEdit && !resigned && (
            <Button onClick={() => actions.edit(null)}>
              <Plus /> Thêm nhân viên
            </Button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                {canEdit && (
                  <TableHead className="w-10">
                    <Checkbox aria-label="Chọn cả trang" disabled={employees.length === 0}
                      checked={pageAllSelected ? true : pageSelected > 0 ? 'indeterminate' : false}
                      onCheckedChange={() => togglePage(!pageAllSelected)} />
                  </TableHead>
                )}
                {v('code') && <TableHead>Mã</TableHead>}
                <TableHead>Họ tên</TableHead>
                {showOffice && <TableHead>Văn phòng ảo</TableHead>}
                {v('department') && <TableHead>Phòng ban</TableHead>}
                {v('position') && <TableHead>Chức vụ · chức danh</TableHead>}
                {v('manager') && <TableHead>Quản lý</TableHead>}
                {showStatus && v('status') && <TableHead>Trạng thái</TableHead>}
                {canEdit && v('account') && <TableHead>Tài khoản</TableHead>}
                {canEdit && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow><TableCell colSpan={cols.span(canEdit ? 2 : 1)} className="text-center text-muted-foreground">Đang tải…</TableCell></TableRow>
              )}
              {!isLoading && employees.length === 0 && (
                <TableRow><TableCell colSpan={cols.span(canEdit ? 2 : 1)} className="py-8 text-center text-muted-foreground">
                  {error ? errorMessage(error) : search || departmentId || inOffice ? 'Không tìm thấy nhân viên phù hợp' : resigned ? 'Chưa có ai nghỉ việc' : 'Chưa có nhân viên nào'}
                </TableCell></TableRow>
              )}
              {employees.map((e) => (
                <TableRow key={e.id} className={e.status === 'Resigned' && !resigned ? 'opacity-60' : undefined} data-state={selected.has(e.id) ? 'selected' : undefined}>
                  {canEdit && (
                    <TableCell>
                      <Checkbox aria-label={`Chọn ${e.code}`} checked={selected.has(e.id)} onCheckedChange={(c) => toggle(e, c === true)} />
                    </TableCell>
                  )}
                  {v('code') && <TableCell className="font-mono text-xs">{e.code}</TableCell>}
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <PersonAvatar name={e.fullName} url={e.avatarUrl} className="size-8" fallbackClassName="text-xs" />
                        {office.has(e.id) && <OfficeDot status={office.get(e.id)!} />}
                      </div>
                      <div className="min-w-0">
                        {canEdit
                          ? <Link to={PATHS.employeeDetail} params={{ employeeId: e.id }} className="font-medium text-primary hover:underline" data-testid="employee-link">{e.fullName}</Link>
                          : <div className="font-medium">{e.fullName}</div>}
                        <div className="text-xs text-muted-foreground">{[e.email, e.phone && formatPhone(e.phone)].filter(Boolean).join(' · ')}</div>
                      </div>
                    </div>
                  </TableCell>
                  {showOffice && <TableCell><OfficeCell status={office.get(e.id)} unknown={officeUnknown} /></TableCell>}
                  {v('department') && <TableCell>{e.departmentName ?? '—'}</TableCell>}
                  {v('position') && (
                    <TableCell>
                      <div>{e.positionName ?? '—'}</div>
                      {e.jobTitle && <div className="text-xs text-muted-foreground">{e.jobTitle}</div>}
                    </TableCell>
                  )}
                  {v('manager') && <TableCell>{e.managerName ?? '—'}</TableCell>}
                  {showStatus && v('status') && (
                    <TableCell>
                      {e.status && <>
                        <Badge variant={STATUS_VARIANT[e.status]}>{STATUS_LABEL[e.status]}</Badge>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {e.status === 'Resigned' && e.leftAt ? `Nghỉ ${formatDate(e.leftAt)}` : e.joinedAt ? `Vào ${formatDate(e.joinedAt)}` : ''}
                        </div>
                      </>}
                    </TableCell>
                  )}
                  {canEdit && v('account') && (
                    <TableCell>
                      <AccountBadge e={e} />
                      {e.account && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          {e.account.userName} · {e.account.roles.filter((r) => r !== 'employee').map((r) => ROLE_LABEL[r] ?? r).join(', ') || 'Nhân viên'}
                          {e.account.twoFactorEnabled && ' · 2FA'}
                          {e.account.isBot && ' · Bot'}
                        </div>
                      )}
                    </TableCell>
                  )}
                  {canEdit && (
                    <TableCell>
                      {actions.menu(e)}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <TablePagination state={pg} total={data?.total} unit="nhân viên" />
        </div>
        {canEdit && (
          <BulkActionBar count={selected.size} pageAllSelected={pageAllSelected} total={data?.total ?? 0} allMatching={allMatching}
            loadingAll={loadingAll} onSelectAll={selectAllMatching} onClear={clearSelection} onExport={exportSelected}
            onEdit={() => setDialog({ kind: 'bulk-update' })} onResign={resigned ? undefined : () => setDialog({ kind: 'bulk-resign' })} />
        )}
      </div>

      {actions.dialogs}
      <BulkUpdateDialog ids={[...selected.keys()]} open={dialog?.kind === 'bulk-update'} onOpenChange={close} onDone={clearSelection} />
      <BulkResignDialog employees={[...selected.values()]} open={dialog?.kind === 'bulk-resign'} onOpenChange={close} onDone={clearSelection} />
    </div>
  );
}
