import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { MessageSquare } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/utils/cn';
import { useConversations } from '../../hooks/useChatData';
import type { IConversation } from '../../types/chat.types';
import { ConversationList } from '../conversation-list';
import { MessagePane } from '../message-pane';
import { NewChatDialog } from '../new-chat-dialog';

export function ChatPage() {
  const isMobile = useIsMobile();
  const { data: conversations, isLoading, refetch } = useConversations();
  const search = useSearch({ strict: false }) as { c?: unknown; room?: unknown };
  const navigate = useNavigate();
  const selectedId = typeof search.c === 'string' && search.c ? search.c : null;
  const setSelectedId = useCallback((id: string | null) => {
    void navigate({ to: '.', search: ((prev: Record<string, unknown>) => ({ ...prev, c: id ?? undefined, room: undefined })) as never, replace: true });
  }, [navigate]);
  const roomParam = typeof search.room === 'string' && search.room ? search.room : null;
  const roomRefetched = useRef(false);
  useEffect(() => {
    if (!roomParam || !conversations) return;
    const room = conversations.find((c) => c.type === 'Room' && c.roomId === roomParam);
    if (!room && !roomRefetched.current) { roomRefetched.current = true; void refetch(); return; }
    setSelectedId(room?.id ?? selectedId);
  }, [roomParam, conversations, selectedId, setSelectedId, refetch]);
  const [opened, setOpened] = useState<IConversation | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const selected = conversations?.find((c) => c.id === selectedId) ?? (opened?.id === selectedId ? opened : null);

  useEffect(() => {
    if (isMobile || !conversations?.length || selected || roomParam) return;
    setSelectedId(conversations[0].id);
  }, [isMobile, conversations, selected, roomParam, setSelectedId]);
  useEffect(() => {
    if (isMobile && selectedId && conversations && !selected) setSelectedId(null);
  }, [isMobile, selectedId, conversations, selected, setSelectedId]);

  return (
    <div className="grid grid-cols-1 gap-4">
      <PageHeader title="Tin nhắn" />
      <div className="flex h-[calc(100dvh-8.5rem)] min-h-112 overflow-hidden rounded-xl border bg-card" data-testid="chat-page">
        <aside className={cn('w-full shrink-0 border-e md:block md:w-80 @min-[112rem]/content:w-96', selected && 'hidden')}>
          <ConversationList conversations={conversations} loading={isLoading} selectedId={selectedId} onSelect={setSelectedId} onNew={() => setNewOpen(true)} />
        </aside>
        <section className={cn('min-w-0 flex-1', !selected && 'hidden md:block')}>
          {selected ? (
            <MessagePane key={selected.id} conversation={selected} onBack={() => setSelectedId(null)} onLeft={() => { setOpened(null); setSelectedId(null); }} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
              <MessageSquare className="size-10" />
              Chọn một cuộc trò chuyện hoặc bấm + để nhắn cho đồng nghiệp / tạo nhóm.
            </div>
          )}
        </section>
      </div>
      <NewChatDialog open={newOpen} onOpenChange={setNewOpen} onOpened={(c) => { setOpened(c); setSelectedId(c.id); }} />
    </div>
  );
}
