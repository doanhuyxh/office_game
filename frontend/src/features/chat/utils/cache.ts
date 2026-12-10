import type { QueryClient } from '@tanstack/react-query';
import { chatKeys } from '../api/chat.api';
import type { IConversation, IConversationUpdate, ILocalState, IMessage, IMessageThread } from '../types/chat.types';
import { previewOf } from './labels';

/** Gộp tin mới vào danh sách: khử trùng theo id, tin đang gửi (local) khớp clientId bị thay bằng bản server; local còn lại nằm cuối. */
export function mergeItems(prev: IMessage[], incoming: IMessage[]): IMessage[] {
  const server = new Map<string, IMessage>();
  for (const m of prev) if (!m.local) server.set(m.id, m);
  for (const m of incoming) server.set(m.id, { ...m, local: undefined });
  const clientIds = new Set(incoming.map((m) => m.clientId).filter((c): c is string => !!c));
  const locals = prev.filter((m) => m.local && !(m.clientId && clientIds.has(m.clientId)));
  return [...[...server.values()].sort((a, b) => a.seq - b.seq), ...locals];
}

const updateThread = (qc: QueryClient, conversationId: string, fn: (t: IMessageThread) => IMessageThread) =>
  qc.setQueryData<IMessageThread>(chatKeys.messages(conversationId), (t) => (t ? fn(t) : t));

/** Chèn tin server vào cache của hội thoại (nếu đã tải); trả true nếu hội thoại đã có cache. */
export function upsertMessage(qc: QueryClient, m: IMessage): boolean {
  const had = !!qc.getQueryData(chatKeys.messages(m.conversationId));
  if (had) updateThread(qc, m.conversationId, (t) => ({ ...t, items: dropCleared(m.conversationId, mergeItems(t.items, [m])) }));
  return had;
}

export function addLocal(qc: QueryClient, m: IMessage) {
  qc.setQueryData<IMessageThread>(chatKeys.messages(m.conversationId), (t) => ({ hasMore: t?.hasMore ?? false, items: [...(t?.items ?? []), m] }));
}

export function patchLocal(qc: QueryClient, conversationId: string, clientId: string, local: Partial<ILocalState>) {
  updateThread(qc, conversationId, (t) => ({
    ...t,
    items: t.items.map((m) => (m.clientId === clientId && m.local ? { ...m, local: { ...m.local, ...local } } : m)),
  }));
}

export function removeLocal(qc: QueryClient, conversationId: string, clientId: string) {
  updateThread(qc, conversationId, (t) => ({ ...t, items: t.items.filter((m) => !(m.clientId === clientId && m.local)) }));
}

export function markDeleted(qc: QueryClient, conversationId: string, messageId: string) {
  updateThread(qc, conversationId, (t) => ({
    ...t,
    items: t.items.map((m) => (m.id === messageId ? { ...m, deleted: true, text: null, attachments: [] } : m)),
  }));
}

/** Office ghim đầu, còn lại theo tin mới nhất. */
export function sortConversations(list: IConversation[]): IConversation[] {
  return [...list].sort((a, b) => {
    if ((a.type === 'Office') !== (b.type === 'Office')) return a.type === 'Office' ? -1 : 1;
    return (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? '');
  });
}

/** Tin có @nhắc tới người dùng này không. */
export const mentionsUser = (m: IMessage, userId: string | undefined) => !!userId && !!m.mentions?.some((x) => x.userId === userId);

/** Cập nhật dòng hội thoại khi có tin mới; trả false nếu danh sách đã tải mà chưa có hội thoại này (cần tải lại). */
export function touchConversation(qc: QueryClient, m: IMessage, addUnread: boolean, mentionsMe = false): boolean {
  const list = qc.getQueryData<IConversation[]>(chatKeys.conversations);
  if (!list) return true;
  if (!list.some((c) => c.id === m.conversationId)) return false;
  qc.setQueryData<IConversation[]>(chatKeys.conversations, sortConversations(list.map((c) =>
    c.id === m.conversationId
      ? {
        ...c, lastMessageAt: m.createdAt, lastPreview: previewOf(m), unread: c.unread + (addUnread ? 1 : 0),
        mentionedUnread: (c.mentionedUnread ?? 0) + (addUnread && mentionsMe ? 1 : 0),
      }
      : c)));
  return true;
}

export const adjustUnread = (qc: QueryClient, delta: number) =>
  qc.setQueryData<{ count: number }>(chatKeys.unread, (u) => (u ? { count: Math.max(0, u.count + delta) } : u));

/** Tổng chưa đọc của danh sách hội thoại — badge header / sidebar phải bằng số này (TEST-110). */
export const sumUnread = (list: IConversation[]) => list.reduce((s, c) => s + c.unread, 0);

/**
 * Đếm số lần cache chưa đọc đổi ngoài lượt tải (hub đẩy tin, đã đọc xong trên server). Lượt tải danh sách thấy số này đổi giữa chừng
 * thì kết quả có thể cũ hơn cache → tải lại thêm một lần, tránh ghi đè mất +1 / −N (TEST-110).
 */
let unreadEpoch = 0;
export const bumpUnreadEpoch = () => { unreadEpoch++; };
export const currentUnreadEpoch = () => unreadEpoch;

/** Hub `ConversationUpdated` / kết quả đổi nhóm (TEST-286): ghép tên, ảnh, chủ nhóm vào dòng hội thoại đã có; trả false nếu danh sách chưa có dòng này. */
export function applyConversationUpdate(qc: QueryClient, u: IConversationUpdate): boolean {
  const list = qc.getQueryData<IConversation[]>(chatKeys.conversations);
  if (!list) return true;
  if (!list.some((c) => c.id === u.id)) return false;
  qc.setQueryData<IConversation[]>(chatKeys.conversations, list.map((c) =>
    (c.id === u.id ? { ...c, title: u.title, avatarUrl: u.avatarUrl, ownerId: u.ownerId } : c)));
  return true;
}

/**
 * Mốc xoá lịch sử đã biết trong phiên (TEST-287), theo id hội thoại — lượt tải tin bắt đầu TRƯỚC khi nhận `ConversationCleared` mà về sau
 * vẫn không được đưa tin cũ trở lại cache (server đã lọc cho các lượt tải mới).
 */
const clearedMarks = new Map<string, number>();

/** Bỏ tin server `seq ≤ mốc xoá` đã biết của hội thoại (tin đang gửi giữ nguyên). */
export function dropCleared(conversationId: string, items: IMessage[]): IMessage[] {
  const mark = clearedMarks.get(conversationId);
  return mark === undefined ? items : items.filter((m) => m.local || m.seq > mark);
}

/**
 * Lịch sử hội thoại bị xoá (hub `ConversationCleared` / kết quả REST): ghi mốc, cắt cache tin của hội thoại (cả cache theo bí danh
 * "office" / "room:<id>" của khung chat 3D) — không còn tin cũ hơn để tải. Kho media + danh sách + số chưa đọc do người gọi làm mới.
 */
export function applyClear(qc: QueryClient, conversationId: string, clearedSeq: number) {
  clearedMarks.set(conversationId, Math.max(clearedSeq, clearedMarks.get(conversationId) ?? 0));
  const c = qc.getQueryData<IConversation[]>(chatKeys.conversations)?.find((x) => x.id === conversationId);
  const keys = [conversationId, ...(c?.type === 'Office' ? ['office'] : c?.type === 'Room' && c.roomId ? [`room:${c.roomId}`] : [])];
  for (const key of keys) {
    if (key !== conversationId) clearedMarks.set(key, clearedMarks.get(conversationId)!);
    updateThread(qc, key, (t) => ({ items: dropCleared(key, t.items), hasMore: false }));
  }
}
