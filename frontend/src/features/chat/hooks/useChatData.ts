import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { chatApi, chatKeys } from '../api/chat.api';
import type { IConversation, IGroupUpdate, IMessageThread, IPerson } from '../types/chat.types';
import { useChat } from './useChat';
import { currentUnreadEpoch, dropCleared, mergeItems, sumUnread } from '../utils/cache';

/**
 * Danh sách hội thoại (Office đầu, còn lại theo tin mới nhất). Hub cập nhật trực tiếp vào cache; refetch khi vào lại trang.
 * Tải xong → badge tổng = tổng các dòng (cùng một lần đọc server, TEST-110). Cache chưa đọc đổi trong lúc tải (hub / đã đọc) → tải lại một lần nữa.
 */
export function useConversations() {
  const qc = useQueryClient();
  return useQuery({
    queryKey: chatKeys.conversations,
    staleTime: 30_000,
    queryFn: async () => {
      const epoch = currentUnreadEpoch();
      const list = await chatApi.conversations();
      if (currentUnreadEpoch() !== epoch) setTimeout(() => void qc.invalidateQueries({ queryKey: chatKeys.conversations }), 0);
      else qc.setQueryData(chatKeys.unread, { count: sumUnread(list) });
      return list;
    },
  });
}

/** Tổng số tin chưa đọc (badge header / sidebar). Hub cộng dồn vào cache, đánh dấu đã đọc thì trừ. */
export function useChatUnread(): number {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: chatKeys.unread,
    staleTime: 60_000,
    queryFn: async () => {
      // Hub cộng / đã đọc trong lúc tải → kết quả có thể cũ hơn cache → tải lại một lần nữa (TEST-110)
      const epoch = currentUnreadEpoch();
      const r = await chatApi.unreadCount();
      if (currentUnreadEpoch() !== epoch) setTimeout(() => void qc.invalidateQueries({ queryKey: chatKeys.unread }), 0);
      return r;
    },
  });
  return data?.count ?? 0;
}

/**
 * Tin của một hội thoại (50 mới nhất; cũ hơn: loadOlder). Cache do hub cập nhật nên refetch luôn GỘP vào cache cũ
 * (giữ tin cũ đã tải + tin đang gửi), trừ khi trang mới không nối được với cache (lỡ quá nhiều tin) → thay hẳn.
 */
export function useMessages(conversationId: string | null) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: chatKeys.messages(conversationId ?? ''),
    enabled: !!conversationId,
    staleTime: 60_000,
    queryFn: async (): Promise<IMessageThread> => {
      const page = await chatApi.messages(conversationId!);
      const prev = qc.getQueryData<IMessageThread>(chatKeys.messages(conversationId!));
      // Lượt tải bắt đầu trước khi nhận "đã xoá lịch sử" (TEST-287) không đưa tin cũ trở lại
      if (!prev) return { items: dropCleared(conversationId!, page.items), hasMore: page.hasMore };
      const prevServer = prev.items.filter((m) => !m.local);
      const gap = page.hasMore && prevServer.length > 0 && page.items.length > 0 && page.items[0].seq > prevServer[prevServer.length - 1].seq;
      if (gap) return { items: dropCleared(conversationId!, mergeItems(prev.items.filter((m) => m.local), page.items)), hasMore: true };
      return { items: dropCleared(conversationId!, mergeItems(prev.items, page.items)), hasMore: prev.hasMore };
    },
  });
}

/** Tải thêm tin cũ hơn (trước tin đầu tiên đã có). */
export async function loadOlderMessages(qc: QueryClient, conversationId: string) {
  const key = chatKeys.messages(conversationId);
  const t = qc.getQueryData<IMessageThread>(key);
  const first = t?.items.find((m) => !m.local);
  if (!t?.hasMore || !first) return;
  const page = await chatApi.messages(conversationId, first.seq);
  qc.setQueryData<IMessageThread>(key, (cur) => (cur ? { items: dropCleared(conversationId, mergeItems(cur.items, page.items)), hasMore: page.hasMore } : cur));
}

export const usePeople = (search: string, enabled: boolean) =>
  useQuery({ queryKey: chatKeys.people(search), queryFn: () => chatApi.people(search), enabled, staleTime: 30_000, placeholderData: (prev) => prev });

/**
 * Người kia của hội thoại 1-1 (phòng ban, mã, chức danh) — đầu khung chat văn phòng 3D (TEST-126). Tìm theo tên qua `/chat/people`
 * (cùng dữ liệu hộp "Tin nhắn mới") rồi khớp đúng `peerUserId`; không thấy (nghỉ việc, trùng tên quá nhiều) → undefined.
 */
export function useChatPeer(c: IConversation | null | undefined): IPerson | undefined {
  const direct = c?.type === 'Direct' && !!c.peerUserId;
  const people = usePeople(direct ? c.title : '', direct);
  return direct ? people.data?.find((p) => p.userId === c.peerUserId) : undefined;
}

/**
 * Một người theo id tài khoản (phòng ban, mã) — menu bấm nhân vật trong văn phòng 3D (TEST-127). Như `useChatPeer`: tìm theo tên hiện trên
 * avatar qua `/chat/people` rồi khớp đúng `userId`; không thấy → undefined (menu chỉ hiện tên).
 */
export function useChatPerson(userId: string | null, name: string): IPerson | undefined {
  const people = usePeople(userId ? name : '', !!userId && !!name);
  return userId ? people.data?.find((p) => p.userId === userId) : undefined;
}

export function useOpenDirect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: chatApi.openDirect,
    onSuccess: () => qc.invalidateQueries({ queryKey: chatKeys.conversations }),
  });
}

/** Gợi ý khi gõ @ (query = null → không tải). Giữ kết quả cũ trong lúc gõ tiếp để danh sách không nháy. */
export const useMentionCandidates = (conversationId: string, query: string | null) =>
  useQuery({
    queryKey: chatKeys.mentionCandidates(conversationId, query ?? ''),
    queryFn: () => chatApi.mentionCandidates(conversationId, query ?? ''),
    enabled: query !== null,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });

export const useGroupMembers = (conversationId: string, enabled: boolean) =>
  useQuery({ queryKey: chatKeys.members(conversationId), queryFn: () => chatApi.members(conversationId), enabled, staleTime: 30_000 });

export function useCreateGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ title, userIds }: { title: string; userIds: string[] }) => chatApi.createGroup(title, userIds),
    onSuccess: () => qc.invalidateQueries({ queryKey: chatKeys.conversations }),
  });
}

export function useAddMembers(conversationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userIds: string[]) => chatApi.addMembers(conversationId, userIds),
    onSuccess: () => qc.invalidateQueries({ queryKey: chatKeys.members(conversationId) }),
  });
}

/** Rời nhóm qua hub (chưa nối → REST); chủ nhóm truyền người nhận quyền (null = server chọn người vào sớm nhất — TEST-286). */
export function useLeaveGroup(conversationId: string) {
  const chat = useChat();
  return useMutation({ mutationFn: (newOwnerId: string | null) => chat.leaveGroup(conversationId, newOwnerId) });
}

/** Đổi tên / ảnh nhóm (mọi thành viên — TEST-286): người khác thấy ngay qua hub `ConversationUpdated`. */
export function useUpdateGroup(conversationId: string) {
  const chat = useChat();
  return useMutation({ mutationFn: (update: IGroupUpdate) => chat.updateGroup(conversationId, update) });
}

/**
 * Xoá lịch sử với mọi thành viên (TEST-287) qua hub (chưa nối → REST). Kết quả: true = đã xoá, false = không có gì để xoá (204).
 * Người khác (và tab khác của tôi) thấy mất tin ngay qua hub `ConversationCleared`.
 */
export function useClearHistory(conversationId: string) {
  const chat = useChat();
  return useMutation({ mutationFn: () => chat.clearHistory(conversationId) });
}
