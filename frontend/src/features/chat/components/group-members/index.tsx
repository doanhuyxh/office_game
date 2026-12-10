import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/common/badge';
import { Button } from '@/components/common/button';
import { PersonAvatar } from '@/components/common/PersonAvatar';
import { Spinner } from '@/components/feedback/Spinner';
import { errorMessage } from '@/utils/errors';
import { useAddMembers, useGroupMembers } from '../../hooks/useChatData';
import type { IPerson } from '../../types/chat.types';
import { PeoplePicker } from '../people-picker';

/** Mục "Thành viên" trong ngăn cài đặt nhóm (TEST-285, trước là hộp thoại): xem danh sách, thêm người (thành viên nào cũng thêm được). */
export function GroupMembers({ conversationId }: { conversationId: string }) {
  const members = useGroupMembers(conversationId, true);
  const add = useAddMembers(conversationId);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<IPerson[]>([]);

  const cancel = () => { setAdding(false); setPicked([]); };
  const submitAdd = () =>
    add.mutate(picked.map((p) => p.userId), {
      onSuccess: () => { cancel(); toast.success('Đã thêm vào nhóm'); },
      onError: (e) => toast.error(errorMessage(e, 'Không thêm được thành viên')),
    });

  return (
    <section className="grid gap-2" data-testid="chat-group-members">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase">
          Thành viên{members.data ? ` · ${members.data.length}` : ''}
        </h3>
        {!adding && (
          <Button size="sm" variant="ghost" className="h-7" onClick={() => setAdding(true)} data-testid="chat-group-add"><UserPlus /> Thêm người</Button>
        )}
      </div>
      {adding ? (
        <div className="grid gap-3">
          <PeoplePicker selected={picked} onChange={setPicked} exclude={new Set(members.data?.map((m) => m.userId))} enabled={adding} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={cancel}>Huỷ</Button>
            <Button loading={add.isPending} disabled={picked.length === 0} onClick={submitAdd} data-testid="chat-group-add-submit">Thêm {picked.length || ''}</Button>
          </div>
        </div>
      ) : (
        <div className="max-h-64 overflow-y-auto" data-testid="chat-group-member-list">
          {members.isLoading && <Spinner />}
          {members.isError && <p className="py-2 text-sm text-muted-foreground">Không tải được danh sách thành viên.</p>}
          {members.data?.map((m) => (
            <div key={m.userId} className="flex items-center gap-3 rounded-lg p-1.5" data-testid="chat-group-member">
              <PersonAvatar name={m.fullName} className="size-8" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{m.fullName}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[m.code, m.isCreator && !m.isOwner ? 'Người tạo nhóm' : null].filter(Boolean).join(' · ')}
                </span>
              </span>
              {m.isOwner && <Badge variant="secondary" className="shrink-0" data-testid="chat-group-owner-badge">Chủ nhóm</Badge>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
