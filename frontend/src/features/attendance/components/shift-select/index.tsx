import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/common/select';
import type { IShift } from '../../types/attendance.types';

const OFF = 'off';

export function ShiftSelect({ label, value, onChange, shifts, placeholder, disabled }: {
  label: string;
  value?: string | null;
  onChange: (shiftId: string | null) => void;
  shifts: IShift[];
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <Select value={value === undefined ? '' : value ?? OFF} onValueChange={(v) => onChange(v === OFF ? null : v)} disabled={disabled}>
      <SelectTrigger className="w-full min-w-0" aria-label={label}>
        <SelectValue className="block! min-w-0 truncate" placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={OFF}>Nghỉ</SelectItem>
        {shifts.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
