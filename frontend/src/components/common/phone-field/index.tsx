import { useState } from 'react';
import type { CountryCode } from 'libphonenumber-js';
import { Input } from '@/components/common/input';
import { Label } from '@/components/common/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/common/select';
import { isStandardPhone, joinPhone, PHONE_COUNTRIES, splitPhone } from '@/utils/phone';

/**
 * Label + chọn quốc gia (mặc định 🇻🇳 +84) + ô số điện thoại (TEST-320). Gõ / dán kiểu nào cũng được (`0912 345 678`, `+65 9123 4567`…);
 * gõ "+…" thì bỏ qua quốc gia đang chọn. Trả chuỗi đã ghép mã quốc gia qua `onValueChange` — BE chuẩn hoá E.164 và báo lỗi nếu sai.
 */
export function PhoneField({ id, label, value, onValueChange, error, hint }: {
  id: string;
  label: string;
  /** Giá trị đang lưu (E.164, hoặc chuỗi cũ chưa chuẩn). */
  value: string | null | undefined;
  onValueChange: (v: string) => void;
  error?: string;
  hint?: string;
}) {
  const [init] = useState(() => splitPhone(value));
  const [country, setCountry] = useState<CountryCode>(init.country);
  const [national, setNational] = useState(init.national);
  const [prev, setPrev] = useState(value);
  // Giá trị nạp từ bản ghi (không phải do gõ) — số cũ chưa chuẩn thì nhắc nhập lại (TEST-325)
  const [loaded, setLoaded] = useState(value);
  // Giá trị đổi từ ngoài (mở bản ghi khác, reset form) → tách lại; đổi do chính ô này gõ thì giữ nguyên chữ đang gõ.
  if (value !== prev) {
    setPrev(value);
    if (joinPhone(country, national) !== (value ?? '')) {
      setLoaded(value);
      const s = splitPhone(value);
      setCountry(s.country);
      setNational(s.national);
    }
  }
  const emit = (c: CountryCode, n: string) => { const v = joinPhone(c, n); setPrev(v); onValueChange(v); };
  const cur = PHONE_COUNTRIES.find((c) => c.value === country);
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Select value={country} onValueChange={(c) => { setCountry(c as CountryCode); emit(c as CountryCode, national); }}>
          <SelectTrigger aria-label="Mã quốc gia" className="w-28 shrink-0" aria-invalid={!!error}>
            <SelectValue>{cur ? `${cur.flag} ${cur.code}` : country}</SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {PHONE_COUNTRIES.map((c) => (
              <SelectItem key={c.value} value={c.value}>{c.flag} {c.name} <span className="text-muted-foreground">{c.code}</span></SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input id={id} type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder={country === 'VN' ? '0912 345 678' : ''}
          aria-invalid={!!error} value={national} onChange={(e) => { setNational(e.target.value); emit(country, e.target.value); }} />
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p>
        : value && value === loaded && !isStandardPhone(value) ? <p className="text-xs text-warning">SĐT cũ chưa chuẩn — nhập lại kèm mã quốc gia</p>
        : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
