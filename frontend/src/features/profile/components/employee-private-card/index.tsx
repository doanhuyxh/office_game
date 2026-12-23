import { useState, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/common/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/common/card';
import { MaskedValue } from '@/components/common/masked-value';
import { PhoneText } from '@/components/common/phone-text';
import { Spinner } from '@/components/feedback/Spinner';
import { formatDate } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { useEmployeePrivate, useProfileRequests } from '../../hooks/useProfile';
import { EmployeePrivateDialog } from '../hr-profile';

export const usePendingProfileRequest = (employeeId: string, enabled: boolean) =>
  useProfileRequests(undefined, enabled).data?.find((r) => r.employeeId === employeeId) ?? null;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-sm">{children}</dd>
    </div>
  );
}

const text = (v: string | null | undefined) => v || <span className="text-muted-foreground">—</span>;

export function EmployeePrivateCard({ employeeId, name, note }: { employeeId: string; name: string; note?: string | null }) {
  const { data, isLoading, isError, error } = useEmployeePrivate(employeeId);
  const [editing, setEditing] = useState(false);
  if (isLoading) return <Spinner />;
  if (isError || !data) return <p className="py-6 text-center text-sm text-destructive">{errorMessage(error)}</p>;
  const c = data.contact, s = data.sensitive;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" data-testid="employee-private">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Liên hệ</CardTitle>
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil /> Sửa</Button>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Field label="Số điện thoại">{c.phone ? <PhoneText value={c.phone} /> : text(null)}</Field>
            <Field label="Ngày sinh">{s.dateOfBirth ? formatDate(s.dateOfBirth) : text(null)}</Field>
            <div className="sm:col-span-2"><Field label="Địa chỉ hiện tại">{text(c.currentAddress)}</Field></div>
            <div className="sm:col-span-2"><Field label="Địa chỉ thường trú">{text(c.permanentAddress)}</Field></div>
            <Field label="Người liên hệ khẩn cấp">{text([c.emergencyContactName, c.emergencyContactRelation && `(${c.emergencyContactRelation})`].filter(Boolean).join(' ') || null)}</Field>
            <Field label="SĐT khẩn cấp">{c.emergencyContactPhone ? <PhoneText value={c.emergencyContactPhone} /> : text(null)}</Field>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Giấy tờ & ngân hàng</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Field label="Số CCCD"><MaskedValue empty={!s.idNumber}><span className="font-mono">{s.idNumber}</span></MaskedValue></Field>
            <Field label="Ngày cấp · nơi cấp">{text([s.idIssuedOn && formatDate(s.idIssuedOn), s.idIssuedPlace].filter(Boolean).join(' · ') || null)}</Field>
            <Field label="Ngân hàng">{text(s.bankName)}</Field>
            <Field label="Số tài khoản"><MaskedValue empty={!s.bankAccount}><span className="font-mono">{s.bankAccount}</span></MaskedValue></Field>
            <div className="sm:col-span-2"><Field label="Chủ tài khoản">{text(s.bankAccountHolder)}</Field></div>
          </dl>
          {data.pending && <p className="mt-3 text-sm text-warning">Nhân viên đang có yêu cầu cập nhật chờ duyệt — xem tab "Yêu cầu cập nhật" ở trang Nhân viên.</p>}
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle className="text-base">Ghi chú HR</CardTitle></CardHeader>
        <CardContent><p className="whitespace-pre-line text-sm">{text(note)}</p></CardContent>
      </Card>
      <EmployeePrivateDialog employeeId={editing ? employeeId : null} name={name} onClose={() => setEditing(false)} />
    </div>
  );
}
