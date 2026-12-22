import { FormField } from '@/components/common/FormField';
import { usePasswordPolicy } from '../../hooks/useAuth';

export function NewPasswordField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const { data: policy } = usePasswordPolicy();
  return (
    <FormField id="next" label={policy ? `Mật khẩu mới (${policy.description})` : 'Mật khẩu mới'} type="password" required
      minLength={policy?.minLength ?? 8} autoFocus={autoFocus} autoComplete="new-password"
      value={value} onChange={(e) => onChange(e.target.value)} data-testid="new-password" />
  );
}
