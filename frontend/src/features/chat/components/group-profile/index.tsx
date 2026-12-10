import { useState } from 'react';
import { Camera, Check, Pencil, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { Input } from '@/components/common/input';
import { errorMessage } from '@/utils/errors';
import { useUpdateGroup } from '../../hooks/useChatData';
import type { IConversation } from '../../types/chat.types';
import { ConversationIcon } from '../conversation-list';
import { GroupAvatarDialog } from '../group-avatar-dialog';

const MAX_TITLE = 100;

/** Đầu ngăn cài đặt của nhóm (TEST-286): ảnh nhóm (bấm để đổi / gỡ) + tên nhóm sửa tại chỗ — mọi thành viên đều đổi được. */
export function GroupProfile({ conversation }: { conversation: IConversation }) {
  const update = useUpdateGroup(conversation.id);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');

  const startEdit = () => { setTitle(conversation.title); setEditing(true); };
  const save = () => {
    const t = title.trim();
    if (!t) return void toast.error('Nhập tên nhóm');
    if (t === conversation.title) return setEditing(false);
    update.mutate({ title: t }, {
      onSuccess: () => { setEditing(false); toast.success('Đã đổi tên nhóm'); },
      onError: (e) => toast.error(errorMessage(e, 'Không đổi được tên nhóm')),
    });
  };

  return (
    <div className="flex flex-col items-center gap-2 pt-2 text-center">
      <button type="button" className="group/pic relative rounded-full" onClick={() => setAvatarOpen(true)} aria-label="Đổi ảnh nhóm"
        title="Đổi ảnh nhóm" data-testid="chat-group-avatar-open">
        <ConversationIcon c={conversation} className="size-16" />
        <span className="absolute -right-1 -bottom-1 flex size-6 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-xs group-hover/pic:text-foreground">
          <Camera className="size-3.5" />
        </span>
      </button>
      {editing ? (
        <form className="flex w-full items-center gap-1" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <Input autoFocus maxLength={MAX_TITLE} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Tên nhóm"
            onKeyDown={(e) => e.key === 'Escape' && setEditing(false)} data-testid="chat-group-title-input" />
          <Button type="submit" size="icon" variant="ghost" aria-label="Lưu tên nhóm" loading={update.isPending} data-testid="chat-group-title-save"><Check /></Button>
          <Button type="button" size="icon" variant="ghost" aria-label="Huỷ" onClick={() => setEditing(false)}><X /></Button>
        </form>
      ) : (
        <div className="flex max-w-full items-center gap-1">
          <div className="truncate font-semibold" data-testid="chat-settings-title">{conversation.title}</div>
          <Button size="icon" variant="ghost" className="size-7 shrink-0" aria-label="Đổi tên nhóm" title="Đổi tên nhóm" onClick={startEdit}
            data-testid="chat-group-title-edit"><Pencil className="size-3.5" /></Button>
        </div>
      )}
      <div className="text-xs text-muted-foreground" data-testid="chat-settings-subtitle">Nhóm chat</div>
      <GroupAvatarDialog conversation={conversation} open={avatarOpen} onOpenChange={setAvatarOpen} />
    </div>
  );
}
