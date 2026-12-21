import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { errorMessage } from '@/utils/errors';
import { useUpdateGroup } from '../../hooks/useChatData';
import type { IConversation } from '../../types/chat.types';
import { ConversationIcon } from '../conversation-list';

const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const AVATAR_MAX = 10 * 1024 * 1024;

/**
 * Đổi / gỡ ảnh nhóm (TEST-286, mọi thành viên): chọn ảnh → xem trước khung tròn (server cắt vuông 256 px) → Lưu. Chỉ JPEG / PNG / WebP ≤ 10 MB
 * (server kiểm lại). Người khác thấy ảnh mới ngay qua hub `ConversationUpdated` + tin hệ thống trong nhóm.
 */
export function GroupAvatarDialog({ conversation, open, onOpenChange }: {
  conversation: IConversation;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const update = useUpdateGroup(conversation.id);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const close = (o: boolean) => { onOpenChange(o); if (!o) setFile(null); };

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!AVATAR_TYPES.includes(f.type)) return void toast.error('Ảnh nhóm chỉ nhận JPEG, PNG hoặc WebP');
    if (f.size > AVATAR_MAX) return void toast.error('Ảnh tối đa 10 MB');
    setFile(f);
  };

  const run = (u: { avatar?: File; removeAvatar?: boolean }, done: string) =>
    update.mutate(u, {
      onSuccess: () => { close(false); toast.success(done); },
      onError: (e) => toast.error(errorMessage(e, 'Không đổi được ảnh nhóm')),
    });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-sm" data-testid="chat-group-avatar-dialog">
        <DialogHeader>
          <DialogTitle>Ảnh nhóm</DialogTitle>
          <DialogDescription>Ảnh được cắt vuông ở giữa. Mọi thành viên đều đổi được.</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col items-center gap-3">
          {preview
            ? <img src={preview} alt="Ảnh nhóm mới" className="size-32 rounded-full object-cover" data-testid="chat-group-avatar-preview" />
            : <ConversationIcon c={conversation} className="size-32" />}
          <input ref={input} type="file" accept={AVATAR_TYPES.join(',')} className="hidden" data-testid="chat-group-avatar-input"
            onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          <Button variant="outline" size="sm" onClick={() => input.current?.click()} data-testid="chat-group-avatar-pick">
            <ImagePlus /> {file ? 'Chọn ảnh khác' : 'Chọn ảnh'}
          </Button>
        </DialogBody>
        <div className="flex shrink-0 flex-wrap justify-between gap-2">
          {conversation.avatarUrl && !file ? (
            <Button variant="ghost" className="text-destructive" loading={update.isPending} onClick={() => run({ removeAvatar: true }, 'Đã gỡ ảnh nhóm')}
              data-testid="chat-group-avatar-remove"><Trash2 /> Gỡ ảnh</Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => close(false)}>Huỷ</Button>
            <Button disabled={!file} loading={update.isPending} loadingText="Đang lưu…" onClick={() => file && run({ avatar: file }, 'Đã đổi ảnh nhóm')}
              data-testid="chat-group-avatar-save">Lưu</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
