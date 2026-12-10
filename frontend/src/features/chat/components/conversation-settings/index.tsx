import { useState } from 'react';
import { ArrowLeft, LogOut, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { confirmDialog } from '@/components/common/confirm-dialog';
import { useMe } from '@/features/auth';
import { errorMessage } from '@/utils/errors';
import { useChatPeer, useClearHistory, useGroupMembers, useLeaveGroup } from '../../hooks/useChatData';
import { useLibraryAutoRefresh } from '../../hooks/useConversationLibrary';
import type { IConversation, IGroupMember } from '../../types/chat.types';
import { ConversationIcon } from '../conversation-list';
import { ConversationLibrary } from '../conversation-library';
import { GroupMembers } from '../group-members';
import { GroupProfile } from '../group-profile';
import { TransferOwnerDialog } from '../transfer-owner-dialog';

/**
 * Ngăn cài đặt / thông tin hội thoại (nút ⚙ ở đầu `MessagePane` — TEST-285). Khung đủ rộng (≥ 600 px, container `pane`) → cột bên phải;
 * hẹp (mobile, khung chat 3D thu nhỏ) → phủ cả khung, có nút quay lại. Nội dung theo loại: nhóm (ảnh + tên sửa được, thành viên, rời nhóm —
 * TEST-286), 1-1 (phòng ban người kia), kênh phòng / toàn văn phòng; mọi loại có kho Ảnh · Tệp · Link và "Xoá lịch sử trò chuyện" khi
 * server báo `canClear` (TEST-287).
 */
export function ConversationSettings({ conversation, onClose, onLeft }: { conversation: IConversation; onClose: () => void; onLeft: () => void }) {
  useLibraryAutoRefresh(conversation.id);
  const peer = useChatPeer(conversation);
  const { data: me } = useMe();
  const isGroup = conversation.type === 'Group';
  const members = useGroupMembers(conversation.id, isGroup);
  const leave = useLeaveGroup(conversation.id);
  const clear = useClearHistory(conversation.id);
  const canClear = !!conversation.canClear;
  const [transferOpen, setTransferOpen] = useState(false);

  const subtitle = conversation.type === 'Direct'
    ? [peer?.departmentName, peer?.title, peer?.code].filter(Boolean).join(' · ') || (conversation.peerIsBot ? 'Bot AI' : 'Tin nhắn riêng')
    : conversation.type === 'Room' ? 'Kênh phòng — người từng vào phòng này'
    : 'Kênh chung cho cả văn phòng';

  const left = () => { setTransferOpen(false); onClose(); onLeft(); toast.success('Đã rời nhóm'); };

  // Người nhận quyền: thành viên còn lại theo thứ tự vào nhóm (server trả sẵn) — chọn sẵn người đầu = người vào sớm nhất
  const othersOf = (list: IGroupMember[] | undefined) => list?.filter((m) => m.userId !== me?.id) ?? [];
  const others = othersOf(members.data);
  const iAmOwner = !!me?.id && conversation.ownerId === me.id;

  const doLeave = async () => {
    // Chủ nhóm bấm khi danh sách thành viên chưa tải xong → tải trước rồi mới quyết định hộp chọn người nhận / hỏi xác nhận
    const rest = iAmOwner ? othersOf(members.data ?? (await members.refetch()).data) : [];
    if (rest.length > 0) return setTransferOpen(true);
    const ok = await confirmDialog({
      title: 'Rời nhóm?',
      description: 'Bạn sẽ không xem / nhận tin của nhóm này nữa. Muốn quay lại phải nhờ một thành viên thêm vào.',
      confirmText: 'Rời nhóm',
      destructive: true,
      onConfirm: () => leave.mutateAsync(null),
    });
    if (ok) left();
  };

  // Xoá lịch sử (TEST-287): nút chỉ hiện khi server báo `canClear`; server vẫn kiểm quyền (403 / 404).
  const doClear = async () => {
    let cleared = false;
    const ok = await confirmDialog({
      title: 'Xoá lịch sử trò chuyện?',
      description: 'Xoá với mọi thành viên, không hoàn tác được trên giao diện.\nTin nhắn, ảnh, tệp và link hiện có sẽ không còn hiện với ai; tin gửi sau lúc này vẫn hiện bình thường.',
      confirmText: 'Xoá lịch sử',
      destructive: true,
      onConfirm: async () => { cleared = await clear.mutateAsync(); },
    });
    if (ok) toast.success(cleared ? 'Đã xoá lịch sử trò chuyện' : 'Không có tin nhắn mới để xoá');
  };

  const transfer = (newOwnerId: string) =>
    leave.mutate(newOwnerId, { onSuccess: left, onError: (e) => toast.error(errorMessage(e, 'Không rời nhóm được')) });

  return (
    <aside className="absolute inset-0 z-20 flex min-h-0 flex-col bg-background @min-[600px]/pane:static @min-[600px]/pane:z-auto @min-[600px]/pane:w-80 @min-[600px]/pane:shrink-0 @min-[600px]/pane:border-l"
      aria-label="Thông tin hội thoại" data-testid="chat-settings">
      <div className="flex items-center gap-2 border-b px-3 py-2.5">
        <Button variant="ghost" size="icon" className="shrink-0 @min-[600px]/pane:hidden" aria-label="Quay lại đoạn chat" onClick={onClose} data-testid="chat-settings-back"><ArrowLeft /></Button>
        <div className="min-w-0 flex-1 truncate text-sm font-semibold">Thông tin hội thoại</div>
        <Button variant="ghost" size="icon" className="hidden shrink-0 @min-[600px]/pane:inline-flex" aria-label="Đóng thông tin hội thoại" onClick={onClose} data-testid="chat-settings-close"><X /></Button>
      </div>

      <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto p-3">
        {isGroup ? <GroupProfile conversation={conversation} /> : (
          <div className="flex flex-col items-center gap-2 pt-2 text-center">
            <ConversationIcon c={conversation} className="size-16" />
            <div className="max-w-full">
              <div className="truncate font-semibold" data-testid="chat-settings-title">{conversation.title}</div>
              <div className="text-xs text-muted-foreground" data-testid="chat-settings-subtitle">{subtitle}</div>
            </div>
          </div>
        )}

        {isGroup && <GroupMembers conversationId={conversation.id} />}

        <section className="grid gap-2">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase">Ảnh, tệp, link</h3>
          <ConversationLibrary conversationId={conversation.id} />
        </section>

        {/* Khối thao tác: Xoá lịch sử (mọi loại, khi có quyền — TEST-287) trên Rời nhóm (chỉ nhóm). */}
        {(isGroup || canClear) && (
          <section className="grid gap-1 border-t pt-3" data-testid="chat-settings-actions">
            {canClear && (
              <Button variant="ghost" className="justify-start text-destructive" loading={clear.isPending} onClick={() => void doClear()} data-testid="chat-clear-history">
                <Trash2 /> Xoá lịch sử trò chuyện
              </Button>
            )}
            {isGroup && (
              <Button variant="ghost" className="justify-start text-destructive" onClick={() => void doLeave()} data-testid="chat-group-leave"><LogOut /> Rời nhóm</Button>
            )}
          </section>
        )}
      </div>
      {isGroup && (
        <TransferOwnerDialog open={transferOpen} onOpenChange={setTransferOpen} candidates={others} loading={leave.isPending} onConfirm={transfer} />
      )}
    </aside>
  );
}
