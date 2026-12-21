import { useState } from 'react';
import { Button } from '@/components/common/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { Label } from '@/components/common/label';
import { PersonAvatar } from '@/components/common/PersonAvatar';
import { RadioGroup, RadioGroupItem } from '@/components/common/radio-group';
import type { IGroupMember } from '../../types/chat.types';

/**
 * Chủ nhóm bấm "Rời nhóm" khi nhóm còn người (TEST-286): chọn người nhận quyền chủ nhóm — chọn sẵn thành viên vào sớm nhất
 * (`candidates` theo thứ tự vào nhóm, như server tự chọn khi không gửi).
 */
export function TransferOwnerDialog({ open, onOpenChange, candidates, loading, onConfirm }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  candidates: IGroupMember[];
  loading: boolean;
  onConfirm: (newOwnerId: string) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const value = picked && candidates.some((m) => m.userId === picked) ? picked : candidates[0]?.userId ?? '';

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setPicked(null); }}>
      <DialogContent className="sm:max-w-sm" data-testid="chat-transfer-owner">
        <DialogHeader>
          <DialogTitle>Rời nhóm và chuyển quyền chủ nhóm</DialogTitle>
          <DialogDescription>Bạn là chủ nhóm. Chọn người sẽ làm chủ nhóm sau khi bạn rời.</DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-72">
          <RadioGroup value={value} onValueChange={setPicked} className="gap-1">
            {candidates.map((m) => (
              <Label key={m.userId} htmlFor={`owner-${m.userId}`} className="flex cursor-pointer items-center gap-3 rounded-lg p-1.5 font-normal hover:bg-accent"
                data-testid="chat-transfer-owner-option">
                <RadioGroupItem id={`owner-${m.userId}`} value={m.userId} />
                <PersonAvatar name={m.fullName} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{m.fullName}</span>
                  {m.code && <span className="block truncate text-xs text-muted-foreground">{m.code}</span>}
                </span>
              </Label>
            ))}
          </RadioGroup>
        </DialogBody>
        <div className="flex shrink-0 justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Huỷ</Button>
          <Button variant="destructive" disabled={!value} loading={loading} loadingText="Đang rời…" onClick={() => onConfirm(value)}
            data-testid="chat-transfer-owner-confirm">Chuyển quyền và rời nhóm</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
