import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useMe } from '@/features/auth';
import { playNotificationSound } from '@/features/notifications';
import { ApiError } from '@/services/api-client';
import { errorMessage } from '@/utils/errors';
import { chatApi, chatKeys } from '../../api/chat.api';
import { ChatConnection } from '../../api/chatHub';
import { ChatContext, type IChatContext, type IncomingListener } from '../../context/chat-context';
import { useChatUnread } from '../../hooks/useChatData';
import type { ChatLinkState, IChatMessage, IConversation, IConversationUpdate, IGroupChangeResult, IGroupUpdate, IMessage } from '../../types/chat.types';
import { addLocal, adjustUnread, applyClear, applyConversationUpdate, bumpUnreadEpoch, markDeleted, mentionsUser, patchLocal, removeLocal, touchConversation, upsertMessage } from '../../utils/cache';
import { isImageFile } from '../../utils/labels';
import { putToS3 } from '../../utils/upload';

interface Pending {
  conversationId: string;
  text: string;
  files: File[];
  uploadIds: (string | null)[];
  urls: string[];
}

const STARTUP_SOUND_KEY = 'officehub.chat-startup-sound';

function takeStartupSound(): boolean {
  try {
    if (sessionStorage.getItem(STARTUP_SOUND_KEY)) return false;
    sessionStorage.setItem(STARTUP_SOUND_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

const ROOM_RETRY_MS = 1500;

export function ChatProvider({ children }: { children: ReactNode }) {
  const parent = useContext(ChatContext);
  if (parent) return <>{children}</>;
  return <ChatProviderRoot>{children}</ChatProviderRoot>;
}

function ChatProviderRoot({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [link, setLink] = useState<ChatLinkState>('connecting');
  const conn = useRef<ChatConnection | null>(null);
  const active = useRef<string | null>(null);
  const pending = useRef(new Map<string, Pending>());
  const seen = useRef(new Set<string>());
  const listeners = useRef(new Set<IncomingListener>());
  const meRef = useRef({ id: me?.id ?? '', name: me?.fullName ?? '' });
  useEffect(() => { meRef.current = { id: me?.id ?? '', name: me?.fullName ?? '' }; }, [me?.id, me?.fullName]);

  const unread = useChatUnread();
  const unreadLoaded = qc.getQueryState(chatKeys.unread)?.status === 'success';
  const startupChecked = useRef(false);
  useEffect(() => {
    if (!unreadLoaded || startupChecked.current) return;
    startupChecked.current = true;
    if (unread > 0 && takeStartupSound()) playNotificationSound();
  }, [unreadLoaded, unread]);

  const markRead = useCallback((conversationId: string) => {
    const list = qc.getQueryData<IConversation[]>(chatKeys.conversations);
    const was = list?.find((c) => c.id === conversationId)?.unread ?? 0;
    if (list && was > 0) {
      qc.setQueryData<IConversation[]>(chatKeys.conversations, list.map((c) => (c.id === conversationId ? { ...c, unread: 0, mentionedUnread: 0 } : c)));
      adjustUnread(qc, -was);
    }
    bumpUnreadEpoch();
    const listAt = qc.getQueryState(chatKeys.conversations)?.dataUpdatedAt ?? 0;
    chatApi.markRead(conversationId)
      .then(() => {
        bumpUnreadEpoch();
        void qc.invalidateQueries({ queryKey: chatKeys.unread });
        if ((qc.getQueryState(chatKeys.conversations)?.dataUpdatedAt ?? 0) > listAt) void qc.invalidateQueries({ queryKey: chatKeys.conversations });
      })
      .catch(() => undefined);
  }, [qc]);

  const setActive = useCallback((conversationId: string | null) => {
    active.current = conversationId;
    if (conversationId) markRead(conversationId);
  }, [markRead]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (active.current) markRead(active.current);
      void qc.invalidateQueries({ queryKey: chatKeys.unread });
      void qc.invalidateQueries({ queryKey: chatKeys.conversations });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [markRead, qc]);

  const onIncoming = useCallback((m: IChatMessage) => {
    if (seen.current.has(m.id)) return;
    seen.current.add(m.id);
    if (seen.current.size > 500) seen.current = new Set([...seen.current].slice(-200));
    upsertMessage(qc, m);
    bumpUnreadEpoch();
    const mine = m.senderId === meRef.current.id;
    const viewing = active.current === m.conversationId && document.visibilityState === 'visible';
    const addUnread = !mine && !viewing;
    if (!touchConversation(qc, m, addUnread, mentionsUser(m, meRef.current.id))) void qc.invalidateQueries({ queryKey: chatKeys.conversations });
    if (mine) return;
    if (viewing) markRead(m.conversationId);
    else {
      adjustUnread(qc, 1);
      playNotificationSound();
    }
    listeners.current.forEach((fn) => { try { fn(m, viewing); } catch { } });
  }, [qc, markRead]);

  const subscribe = useCallback((fn: IncomingListener) => {
    listeners.current.add(fn);
    return () => { listeners.current.delete(fn); };
  }, []);

  const onUpdated = useCallback((m: IMessage) => {
    if (!upsertMessage(qc, m)) return;
    const list = qc.getQueryData<IConversation[]>(chatKeys.conversations);
    if (m.editedAt && list?.some((c) => c.id === m.conversationId && c.lastMessageAt === m.createdAt)) {
      void qc.invalidateQueries({ queryKey: chatKeys.conversations });
    }
  }, [qc]);

  const onDeleted = useCallback((conversationId: string, messageId: string) => {
    markDeleted(qc, conversationId, messageId);
    void qc.invalidateQueries({ queryKey: chatKeys.conversations });
    void qc.invalidateQueries({ queryKey: chatKeys.unread });
  }, [qc]);

  const onConversationUpdated = useCallback((u: IConversationUpdate) => {
    const before = qc.getQueryData<IConversation[]>(chatKeys.conversations)?.find((c) => c.id === u.id);
    const ownerChanged = !!before && (before.ownerId ?? null) !== u.ownerId;
    if (!applyConversationUpdate(qc, u) || ownerChanged) void qc.invalidateQueries({ queryKey: chatKeys.conversations });
    void qc.invalidateQueries({ queryKey: chatKeys.members(u.id) });
  }, [qc]);

  const onConversationCleared = useCallback((conversationId: string, clearedSeq: number) => {
    applyClear(qc, conversationId, clearedSeq);
    void qc.invalidateQueries({ queryKey: chatKeys.library(conversationId) });
    void qc.invalidateQueries({ queryKey: chatKeys.conversations });
    void qc.invalidateQueries({ queryKey: chatKeys.unread });
  }, [qc]);

  const applyGroupResult = useCallback((r: IGroupChangeResult) => {
    for (const m of r.messages) {
      seen.current.add(m.id);
      upsertMessage(qc, m);
      touchConversation(qc, m, false);
    }
    onConversationUpdated({ id: r.conversation.id, type: r.conversation.type, title: r.conversation.title,
      avatarUrl: r.conversation.avatarUrl ?? null, ownerId: r.conversation.ownerId ?? null });
  }, [qc, onConversationUpdated]);

  const updateGroup = useCallback(async (conversationId: string, u: IGroupUpdate) => {
    let avatarUploadId: string | null = null;
    if (u.avatar) {
      const ticket = await chatApi.upload(conversationId, u.avatar);
      await putToS3(ticket, u.avatar, () => undefined);
      avatarUploadId = ticket.id;
    }
    const title = u.title ?? null;
    const removeAvatar = !!u.removeAvatar;
    if (conn.current?.connected) onConversationUpdated(await conn.current.updateGroup(conversationId, title, avatarUploadId, removeAvatar));
    else applyGroupResult(await chatApi.updateGroup(conversationId, { title, avatarUploadId, removeAvatar }));
  }, [applyGroupResult, onConversationUpdated]);

  const leaveGroup = useCallback(async (conversationId: string, newOwnerId: string | null) => {
    if (conn.current?.connected) await conn.current.leaveGroup(conversationId, newOwnerId);
    else await chatApi.leaveGroup(conversationId, newOwnerId);
    qc.removeQueries({ queryKey: chatKeys.messages(conversationId) });
    void qc.invalidateQueries({ queryKey: chatKeys.conversations });
    void qc.invalidateQueries({ queryKey: chatKeys.unread });
  }, [qc]);

  const clearHistory = useCallback(async (conversationId: string) => {
    if (conn.current?.connected) {
      const seq = await conn.current.clearConversation(conversationId);
      if (seq !== null) onConversationCleared(conversationId, seq);
      return seq !== null;
    }
    const r = await chatApi.clearHistory(conversationId);
    if (!r) return false;
    onConversationCleared(r.conversationId, r.clearedSeq);
    seen.current.add(r.message.id);
    upsertMessage(qc, r.message);
    touchConversation(qc, r.message, false);
    return true;
  }, [qc, onConversationCleared]);

  const onReconnected = useCallback(() => {
    void qc.invalidateQueries({ queryKey: chatKeys.conversations });
    void qc.invalidateQueries({ queryKey: chatKeys.unread });
    void qc.invalidateQueries({ queryKey: [...chatKeys.all, 'messages'] });
  }, [qc]);

  const meId = me?.id;
  useEffect(() => {
    if (!meId) return;
    const c = new ChatConnection({
      message: onIncoming,
      deleted: onDeleted,
      updated: onUpdated,
      conversationUpdated: onConversationUpdated,
      conversationCleared: onConversationCleared,
      kicked: () => setLink('offline'),
      state: setLink,
      reconnected: onReconnected,
    });
    conn.current = c;
    // Hoãn một nhịp: StrictMode (dev) mount → cleanup → mount liền nhau, dừng giữa lúc bắt tay làm SignalR ghi lỗi giả
    const t = setTimeout(() => void c.start(), 0);
    return () => {
      clearTimeout(t);
      conn.current = null;
      void c.stop();
    };
  }, [meId, onIncoming, onDeleted, onUpdated, onConversationUpdated, onConversationCleared, onReconnected]);

  const finishPending = useCallback((clientId: string) => {
    const p = pending.current.get(clientId);
    p?.urls.forEach((u) => URL.revokeObjectURL(u));
    pending.current.delete(clientId);
  }, []);

  const isRoom = useCallback((conversationId: string) => conversationId.startsWith('room:')
    || qc.getQueryData<IConversation[]>(chatKeys.conversations)?.find((c) => c.id === conversationId)?.type === 'Room', [qc]);

  const run = useCallback(async (clientId: string, attempt = 0): Promise<boolean> => {
    const p = pending.current.get(clientId);
    if (!p) return false;
    const { conversationId } = p;
    patchLocal(qc, conversationId, clientId, { status: 'sending', progress: 0, error: undefined });
    try {
      for (let i = 0; i < p.files.length; i++) {
        if (p.uploadIds[i]) continue;
        const ticket = await chatApi.upload(conversationId, p.files[i]);
        await putToS3(ticket, p.files[i], (r) => patchLocal(qc, conversationId, clientId, { progress: (i + r) / p.files.length }));
        p.uploadIds[i] = ticket.id;
      }
      const ids = p.uploadIds.filter((x): x is string => !!x);
      const text = p.text || null;
      const msg: IMessage = conn.current?.connected
        ? await conn.current.send(conversationId, text, ids, clientId)
        : (await chatApi.send(conversationId, text, ids, clientId)).message;
      seen.current.add(msg.id);
      if (msg.conversationId !== conversationId) removeLocal(qc, conversationId, clientId);
      upsertMessage(qc, { ...msg, clientId: msg.clientId ?? clientId });
      if (!touchConversation(qc, msg, false)) void qc.invalidateQueries({ queryKey: chatKeys.conversations });
      finishPending(clientId);
      return true;
    } catch (e) {
      if (attempt === 0 && isRoom(conversationId)) {
        await new Promise((r) => setTimeout(r, ROOM_RETRY_MS));
        if (pending.current.has(clientId)) return run(clientId, 1);
      }
      patchLocal(qc, conversationId, clientId, { status: 'failed', error: e instanceof ApiError ? errorMessage(e) : e instanceof Error ? e.message : 'Gửi không được, thử lại sau' });
      return false;
    }
  }, [qc, finishPending, isRoom]);

  const send = useCallback((conversationId: string, text: string, files: File[]) => {
    const clientId = crypto.randomUUID();
    const urls: string[] = [];
    const attachments = files.map((f, i) => {
      const isImage = isImageFile(f);
      const url = isImage ? URL.createObjectURL(f) : '';
      if (url) urls.push(url);
      return { id: `local-${clientId}-${i}`, fileName: f.name, contentType: f.type, size: f.size, isImage, url };
    });
    pending.current.set(clientId, { conversationId, text, files, uploadIds: files.map(() => null), urls });
    addLocal(qc, {
      id: `local-${clientId}`, seq: Number.MAX_SAFE_INTEGER, conversationId, senderId: meRef.current.id, senderName: meRef.current.name,
      text: text || null, createdAt: new Date().toISOString(), deleted: false, attachments, clientId,
      local: { status: 'sending', progress: 0 },
    });
    return run(clientId);
  }, [qc, run]);

  const retry = useCallback((_conversationId: string, clientId: string) => void run(clientId, 1), [run]);

  const discard = useCallback((conversationId: string, clientId: string) => {
    removeLocal(qc, conversationId, clientId);
    finishPending(clientId);
  }, [qc, finishPending]);

  const recall = useCallback(async (m: IMessage) => {
    try {
      if (conn.current?.connected) await conn.current.remove(m.id);
      else await chatApi.remove(m.id);
      markDeleted(qc, m.conversationId, m.id);
      void qc.invalidateQueries({ queryKey: chatKeys.conversations });
    } catch (e) {
      toast.error(e instanceof ApiError ? errorMessage(e) : e instanceof Error ? e.message : 'Không thu hồi được tin nhắn');
    }
  }, [qc]);

  const edit = useCallback(async (m: IMessage, text: string) => {
    try {
      const saved: IMessage = conn.current?.connected ? await conn.current.edit(m.id, text) : (await chatApi.edit(m.id, text)).message;
      onUpdated(saved);
      return true;
    } catch (e) {
      toast.error(e instanceof ApiError ? errorMessage(e) : e instanceof Error ? e.message : 'Không sửa được tin nhắn');
      return false;
    }
  }, [onUpdated]);

  const react = useCallback((m: IMessage, emoji: string) => {
    void (async () => {
      try {
        const saved: IMessage = conn.current?.connected ? await conn.current.react(m.id, emoji) : (await chatApi.react(m.id, emoji)).message;
        onUpdated(saved);
      } catch (e) {
        toast.error(e instanceof ApiError ? errorMessage(e) : e instanceof Error ? e.message : 'Không thả được cảm xúc');
      }
    })();
  }, [onUpdated]);

  const value = useMemo<IChatContext>(() => ({ link, setActive, send, retry, discard, recall, edit, react, markRead, subscribe, updateGroup, leaveGroup, clearHistory }),
    [link, setActive, send, retry, discard, recall, edit, react, markRead, subscribe, updateGroup, leaveGroup, clearHistory]);
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
