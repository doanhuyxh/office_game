import { useState, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export function MaskedValue({ children, empty }: { children: ReactNode; empty?: boolean }) {
  const [shown, setShown] = useState(false);
  if (empty) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      {shown ? children : <span className="tracking-widest text-muted-foreground" data-testid="masked-value">••••••</span>}
      <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)}
        className="inline-flex items-center gap-1 rounded-sm text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
        {shown ? <EyeOff className="size-3" /> : <Eye className="size-3" />}{shown ? 'Ẩn' : 'Hiện số'}
      </button>
    </span>
  );
}
