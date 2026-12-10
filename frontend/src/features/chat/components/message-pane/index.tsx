import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, MessageSquareDashed, Search, Settings, Upload, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/common/alert-dialog';
import { Button } from '@/components/common/button';
import { ImageViewer, type ImageViewerItem } from '@/components/common/image-viewer';
import { Spinner } from '@/components/feedback/Spinner';
import { useMe } from '@/features/auth';
import { AgentMeetingBar, AgentMeetingDialog, type AgentMeetingDraft } from '@/features/meetings';
import { cn } from '@/utils/cn';
import { formatDateTime } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { useChat } from '../../hooks/useChat';
import { loadOlderMessages, useMessages } from '../../hooks/useChatData';
import type { IConversation, IMessage } from '../../types/chat.types';
import { downloadAttachment, isImage } from '../../utils/attachments';
import { MAX_FILES, dayKey, dayLabel, fileProblem, isSystemMessage } from '../../utils/labels';
import { Composer } from '../composer';
import { ConversationIcon } from '../conversation-list';
import { ConversationSettings } from '../conversation-settings';
import { MessageItem } from '../message-item';
import { MessageSearch } from '../message-search';

const GROUP_GAP_MS = 5 * 60 * 1000;
const NEAR_BOTTOM_PX = 120;

/** Tuỳ biến khi nhúng ngoài trang /chat (khung chat văn phòng 3D — TEST-126). */
export interface MessagePaneExtras {
  /** Nút quay lại danh sách: 'mobile' (mặc định) = chỉ màn hình < md; 'always' = luôn hiện (khung hẹp); 'none' = ẩn. */
  back?: 'mobile' | 'always' | 'none';
  /** Dòng phụ dưới tên (thay mô tả mặc định theo loại hội thoại). */
  subtitle?: ReactNode;
  /** Nút thêm ở đầu khung, trước nút tìm (vd "Đi tới"). */
  headerActions?: ReactNode;
  /** Dòng báo ngay dưới đầu khung (vd "Bạn vừa vào phòng … — đã mở kênh của phòng"). */
  notice?: ReactNode;
  /** Chữ gợi ý ô soạn. */
  placeholder?: string;
  /** false = không tự focus ô soạn khi mở. */
  autoFocus?: boolean;
}

/** Khung chat bên phải: tiêu đề, danh sách tin (cuộn, tải tin cũ), kéo-thả tệp, ô soạn. Đặt `key={conversation.id}` để đổi hội thoại là làm mới trạng thái. */
export function MessagePane({ conversation, onBack, onLeft, back = 'mobile', subtitle, headerActions, notice, placeholder, autoFocus }: {
  conversation: IConversation; onBack: () => void; onLeft: () => void;
} & MessagePaneExtras) {
  const qc = useQueryClient();
  const chat = useChat();
  const { data: me } = useMe();
  const { data, isLoading, isError, refetch } = useMessages(conversation.id);
  const items = data?.items ?? [];
  const hasMore = data?.hasMore ?? false;

  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [recalling, setRecalling] = useState<IMessage | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [searching, setSearching] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [agentDraft, setAgentDraft] = useState<AgentMeetingDraft | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const snap = useRef<{ height: number; top: number } | null>(null);
  const dragDepth = useRef(0);

  const { setActive } = chat;
  useEffect(() => {
    setActive(conversation.id);
    return () => setActive(null);
  }, [conversation.id, setActive]);

  const scrollToBottom = () => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; };

  // Sau mỗi lần danh sách đổi: vừa tải tin cũ → giữ nguyên vị trí đang đọc; đang ở cuối / tin của mình → trượt xuống cuối.
  const last = items[items.length - 1];
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (snap.current) {
      el.scrollTop = el.scrollHeight - snap.current.height + snap.current.top;
      snap.current = null;
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    } else if (stick.current) scrollToBottom();
  }, [items.length, last?.id, last?.local?.status, isLoading]);

  // Nội dung cao lên SAU khi vẽ (ảnh tải xong, thêm hàng cảm xúc, tin sửa dài hơn — TEST-148): đang ở cuối thì bám xuống cuối;
  // đang cuộn lên đọc tin cũ (stick = false) hoặc đang giữ vị trí khi tải tin cũ (snap) thì để nguyên.
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = content.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { if (stick.current && !snap.current) scrollToBottom(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const loadOlder = useCallback(async () => {
    const el = box.current;
    if (!el || loadingOlder) return;
    snap.current = { height: el.scrollHeight, top: el.scrollTop };
    setLoadingOlder(true);
    try {
      await loadOlderMessages(qc, conversation.id);
    } catch (e) {
      snap.current = null;
      toast.error(errorMessage(e, 'Không tải được tin cũ'));
    } finally {
      setLoadingOlder(false);
    }
  }, [qc, conversation.id, loadingOlder]);

  const onScroll = () => {
    const el = box.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    if (el.scrollTop < 60 && hasMore && !loadingOlder) void loadOlder();
  };

  const addFiles = useCallback((list: File[]) => {
    if (list.length === 0) return;
    const accepted: File[] = [];
    for (const f of list) {
      const problem = fileProblem(f);
      if (problem) toast.error(problem);
      else accepted.push(f);
    }
    setFiles((cur) => {
      const room = MAX_FILES - cur.length;
      if (accepted.length > room) toast.error(`Mỗi tin đính kèm tối đa ${MAX_FILES} tệp`);
      return [...cur, ...accepted.slice(0, Math.max(0, room))];
    });
  }, []);

  const submit = (text: string) => {
    stick.current = true;
    chat.send(conversation.id, text, files);
    setFiles([]);
  };

  const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');
  const onDragEnter = (e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); dragDepth.current++; setDragging(true); } };
  const onDragLeave = () => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (dragDepth.current === 0) setDragging(false); };
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    addFiles([...e.dataTransfer.files]);
  };

  // Trình xem ảnh (TEST-147): mọi ảnh trong các tin đã tải (bỏ tin thu hồi / tin hệ thống), theo thứ tự thời gian; ảnh tin đang gửi không tải về
  const gallery = useMemo<ImageViewerItem[]>(() => items
    .filter((m) => !m.deleted && !isSystemMessage(m))
    .flatMap((m) => m.attachments.filter(isImage).map((a) => ({
      id: a.id, url: a.url, fileName: a.fileName, caption: `${m.senderName} · ${formatDateTime(m.createdAt)}`, downloadable: !m.local,
    }))), [items]);
  const previewIndex = preview ? gallery.findIndex((g) => g.id === preview) : -1;

  const meId = me?.id;
  const rows: ReactNode[] = [];
  items.forEach((m, i) => {
    const prev = items[i - 1];
    const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
    if (newDay) {
      rows.push(
        <div key={`day-${m.id}`} className="my-3 flex items-center gap-3 text-[11px] text-muted-foreground">
          <div className="h-px flex-1 bg-border" /> {dayLabel(m.createdAt)} <div className="h-px flex-1 bg-border" />
        </div>,
      );
    }
    const showHeader = newDay || prev.senderId !== m.senderId || !!prev.local !== !!m.local
      || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > GROUP_GAP_MS;
    rows.push(
      <MessageItem
        key={m.local ? `local-${m.clientId}` : m.id}
        m={m}
        mine={m.senderId === meId}
        meId={meId}
        showHeader={showHeader}
        onRecall={setRecalling}
        onEdit={chat.edit}
        onReact={chat.react}
        onRetry={(x) => x.clientId && chat.retry(conversation.id, x.clientId)}
        onDiscard={(x) => x.clientId && chat.discard(conversation.id, x.clientId)}
        onPreview={(a) => setPreview(a.id)}
      />,
    );
  });

  return (
    // Container `pane`: ngăn cài đặt hội thoại (TEST-285) là cột phải khi khung ≥ 600 px, phủ cả khung khi hẹp (mobile, khung chat 3D)
    <div className="@container/pane relative flex h-full min-h-0" onDragEnter={onDragEnter} onDragOver={(e) => hasFiles(e) && e.preventDefault()} onDragLeave={onDragLeave} onDrop={onDrop}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b px-3 py-2.5">
          {back !== 'none' && (
            <Button variant="ghost" size="icon" className={cn('shrink-0', back === 'mobile' && 'md:hidden')} aria-label="Quay lại danh sách" onClick={onBack} data-testid="chat-back"><ArrowLeft /></Button>
          )}
          <ConversationIcon c={conversation} className="size-9" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold" data-testid="chat-title">{conversation.title}</div>
            <div className="truncate text-[11px] text-muted-foreground" data-testid="chat-subtitle">
              {subtitle ?? (conversation.type === 'Office' ? 'Kênh chung cho cả văn phòng' : conversation.type === 'Room' ? 'Kênh phòng — người từng vào phòng này'
                : conversation.type === 'Group' ? 'Nhóm chat'
                : conversation.peerIsBot ? 'Bot AI — tin nhắn được gửi tới trợ lý AI bên ngoài công ty, đừng gửi thông tin nhạy cảm' : 'Tin nhắn riêng')}
            </div>
          </div>
          {headerActions}
          <Button variant="ghost" size="icon" aria-label="Tìm trong tin nhắn" aria-pressed={searching} onClick={() => setSearching((v) => !v)} data-testid="chat-search-toggle"><Search /></Button>
          <Button variant="ghost" size="icon" aria-label="Thông tin hội thoại" aria-pressed={settingsOpen} onClick={() => setSettingsOpen((v) => !v)} data-testid="chat-settings-toggle"><Settings /></Button>
          {chat.link !== 'online' && (
            <span className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground" data-testid="chat-link-state">
              <WifiOff className="size-3.5" /> {chat.link === 'connecting' ? 'Đang kết nối…' : 'Mất kết nối, đang thử lại…'}
            </span>
          )}
        </div>

        {notice}

        {conversation.type === 'Room' && (
          // Kênh phòng họp: thanh "Họp với AI" (TEST-83). Mở / kết thúc → tải lại tin để thấy tin hệ thống (chưa phát realtime).
          <AgentMeetingBar roomId={conversation.roomId} onOpen={() => setAgentDraft({ roomId: conversation.roomId })} onChange={() => void refetch()} />
        )}

        {searching && <MessageSearch conversationId={conversation.id} onClose={() => setSearching(false)} />}

        <div ref={box} onScroll={onScroll} className={cn('min-h-0 flex-1 overflow-y-auto px-3 py-2', searching && 'hidden')} data-testid="chat-messages">
          {/* Thẻ con để ResizeObserver đo chiều cao nội dung; chỉ flex khi hiện ô trống (giữ gộp lề dọc giữa các tin như cũ). */}
          <div ref={content} className={cn('min-h-full', !isLoading && !isError && items.length === 0 && 'flex flex-col')}>
            {isLoading && <Spinner />}
            {isError && (
              <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground">
                Không tải được tin nhắn.
                <Button size="sm" variant="outline" onClick={() => void refetch()}>Thử lại</Button>
              </div>
            )}
            {!isLoading && !isError && (
              <>
                {hasMore && (
                  <div className="flex justify-center py-2">
                    <Button size="sm" variant="ghost" disabled={loadingOlder} onClick={() => void loadOlder()}>
                      {loadingOlder && <Loader2 className="animate-spin" />} Tải tin cũ
                    </Button>
                  </div>
                )}
                {items.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 py-16 text-center text-sm text-muted-foreground">
                    <MessageSquareDashed className="size-10" />
                    {conversation.type === 'Direct' ? `Chưa có tin nhắn nào với ${conversation.title}. Hãy gửi lời chào!` : 'Chưa có tin nhắn nào. Hãy là người đầu tiên!'}
                  </div>
                ) : rows}
              </>
            )}
          </div>
        </div>

        {conversation.type === 'Room' && <AgentMeetingDialog draft={agentDraft} onClose={() => setAgentDraft(null)} />}

        <Composer conversationId={conversation.id} canMention={conversation.type !== 'Direct'} draftKey={`chat-draft:${conversation.id}`} placeholder={placeholder} autoFocus={autoFocus} files={files} onAddFiles={addFiles} onRemoveFile={(i) => setFiles((cur) => cur.filter((_, j) => j !== i))} onSubmit={submit} />
      </div>

      {settingsOpen && <ConversationSettings conversation={conversation} onClose={() => setSettingsOpen(false)} onLeft={onLeft} />}

      <div className={cn('pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-[inherit] border-2 border-dashed border-primary bg-background/80 transition-opacity', dragging ? 'opacity-100' : 'opacity-0')}>
        <div className="flex items-center gap-2 text-sm font-medium text-primary"><Upload className="size-5" /> Thả tệp / ảnh để đính kèm</div>
      </div>

      <ImageViewer images={gallery} index={previewIndex >= 0 ? previewIndex : null}
        onIndex={(i) => setPreview(i === null ? null : gallery[i]?.id ?? null)} onDownload={(img) => downloadAttachment(img.id)} />

      <AlertDialog open={!!recalling} onOpenChange={(o) => !o && setRecalling(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Thu hồi tin nhắn?</AlertDialogTitle>
            <AlertDialogDescription>Mọi người sẽ thấy "Tin nhắn đã thu hồi" thay cho nội dung và tệp đính kèm. Không hoàn tác được.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Huỷ</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const m = recalling; setRecalling(null); if (m) void chat.recall(m); }} data-testid="chat-recall-confirm">Thu hồi</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
