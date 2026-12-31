import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { FormField } from '@/components/common/FormField';
import { errorMessage, fieldErrors } from '@/utils/errors';
import { useRevokeSessions } from '../../hooks/useSessions';

export interface ISessionRevokeTarget {
  id: string | null;
  title: string;
}

export function SessionConfirmDialog({ target, onClose, onDone, onError }: {
  target: ISessionRevokeTarget | null;
  onClose: () => void;
  onDone: (id: string | null, revoked: number) => void;
  onError: (err: unknown) => boolean;
}) {
  const revoke = useRevokeSessions();
  const [confirm, setConfirm] = useState('');
  const errors = fieldErrors(revoke.error);
  const close = () => { setConfirm(''); revoke.reset(); onClose(); };

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && !revoke.isPending && close()}>
      <DialogContent className="sm:max-w-md" data-testid="session-confirm-dialog">
        <DialogHeader>
          <DialogTitle>{target?.title}</DialogTitle>
          <DialogDescription>Xác nhận lại danh tính trước khi đăng xuất thiết bị khác.</DialogDescription>
        </DialogHeader>
        <form className="contents" onSubmit={(e) => {
          e.preventDefault();
          if (!target) return;
          revoke.mutate({ id: target.id, confirm }, {
            onSuccess: (n) => { onDone(target.id, n); close(); },
            onError: (x) => {
              if (fieldErrors(x).confirm) return;
              if (onError(x)) close();
              else toast.error(errorMessage(x));
            },
          });
        }}>
          <DialogBody>
            <FormField id="session-confirm" label="Mật khẩu hoặc mã 2FA" type="password" autoComplete="current-password" required autoFocus
              error={errors.confirm} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>Huỷ</Button>
            <Button type="submit" variant="destructive" disabled={!confirm} loading={revoke.isPending}>Đăng xuất</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
