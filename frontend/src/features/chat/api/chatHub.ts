import { HubConnectionBuilder, HubConnectionState, LogLevel, type HubConnection } from '@microsoft/signalr';
import { MessagePackHubProtocol } from '@microsoft/signalr-protocol-msgpack';
import { REALTIME } from '@/config/env';
import type { ChatLinkState, IChatMessage, IConversationUpdate } from '../types/chat.types';

export interface ChatHandlers {
  message(m: IChatMessage): void;
  deleted(conversationId: string, messageId: string): void;
  updated(m: IChatMessage): void;
  conversationUpdated(c: IConversationUpdate): void;
  conversationCleared(conversationId: string, clearedSeq: number): void;
  kicked(reason: string): void;
  state(s: ChatLinkState): void;
  reconnected(): void;
}

// MessagePack của SignalR gửi object dạng map với key PascalCase → chuẩn hoá về camelCase.
const camel = <T,>(o: unknown): T => {
  if (Array.isArray(o)) return o.map(camel) as T;
  if (o && typeof o === 'object' && !(o instanceof Date)) {
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k[0].toLowerCase() + k.slice(1), camel(v)])) as T;
  }
  return o as T;
};

/* SignalR bọc lỗi hub thành "…HubException: <nội dung>" → tách lấy nội dung server ném. */
export function hubErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const i = raw.indexOf('HubException:');
  return (i >= 0 ? raw.slice(i + 'HubException:'.length).trim() : '') || 'Mất kết nối tới máy chủ chat, thử lại sau';
}

/** Chuẩn hoá tin từ MessagePack (seq có thể là bigint/null, mảng/chuỗi có thể null). */
function normalize(m: IChatMessage): IChatMessage {
  return {
    ...m, seq: Number(m.seq), text: m.text ?? null, deleted: !!m.deleted, attachments: m.attachments ?? [], clientId: m.clientId ?? null,
    editedAt: m.editedAt ?? null, reactions: (m.reactions ?? []).map((r) => ({ emoji: r.emoji, userIds: r.userIds ?? [] })),
  };
}

const normalizeConversation = (c: IConversationUpdate): IConversationUpdate =>
  ({ id: c.id, type: c.type, title: c.title, avatarUrl: c.avatarUrl ?? null, ownerId: c.ownerId ?? null });

const RETRY_MS =[2000, 5000, 10000, 30000];

export class ChatConnection {
  private readonly conn: HubConnection;
  private stopped = false;
  private kickedOut = false;

  constructor(private readonly h: ChatHandlers) {
    this.conn = new HubConnectionBuilder()
      .withUrl(REALTIME.chatHub)
      .withHubProtocol(new MessagePackHubProtocol())
      .withAutomaticReconnect([0, 1000, 3000, 5000, 10000, 30000])
      .configureLogging(LogLevel.Warning)
      .build();

    this.conn.on('Message', (m) => h.message(normalize(camel(m))));
    this.conn.on('MessageUpdated', (m) => h.updated(normalize(camel(m))));
    this.conn.on('ConversationUpdated', (c) => h.conversationUpdated(normalizeConversation(camel(c))));
    this.conn.on('ConversationCleared', (conversationId: string, clearedSeq: number | bigint) => h.conversationCleared(conversationId, Number(clearedSeq)));
    this.conn.on('MessageDeleted', (conversationId: string, messageId: string) => h.deleted(conversationId, messageId));
    this.conn.on('Kicked', (reason: string) => {
      this.kickedOut = true;
      h.kicked(reason);
      void this.conn.stop();
    });
    this.conn.onreconnecting(() => !this.kickedOut && h.state('reconnecting'));
    this.conn.onreconnected(() => {
      h.state('online');
      h.reconnected();
    });
    this.conn.onclose(() => {
      if (!this.stopped && !this.kickedOut) {
        h.state('offline');
        void this.start();
      }
    });
  }

  get connected() {
    return this.conn.state === HubConnectionState.Connected;
  }

  async start() {
    this.h.state('connecting');
    for (let attempt = 0; !this.stopped && !this.kickedOut; attempt++) {
      try {
        await this.conn.start();
        if (this.stopped) return void (await this.conn.stop());
        this.h.state('online');
        if (attempt > 0) this.h.reconnected();
        return;
      } catch {
        if (this.stopped) return;
        this.h.state('offline');
        await new Promise((r) => setTimeout(r, RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]));
      }
    }
  }

  async send(conversationId: string, text: string | null, uploadIds: string[], clientId: string): Promise<IChatMessage> {
    try {
      const m = await this.conn.invoke('Send', conversationId, text, uploadIds.length ? uploadIds : null, clientId);
      return normalize(camel<IChatMessage>(m));
    } catch (err) {
      throw new Error(hubErrorMessage(err));
    }
  }

  async edit(messageId: string, text: string): Promise<IChatMessage> {
    try {
      return normalize(camel<IChatMessage>(await this.conn.invoke('Edit', messageId, text)));
    } catch (err) {
      throw new Error(hubErrorMessage(err));
    }
  }

  async react(messageId: string, emoji: string): Promise<IChatMessage> {
    try {
      return normalize(camel<IChatMessage>(await this.conn.invoke('React', messageId, emoji)));
    } catch (err) {
      throw new Error(hubErrorMessage(err));
    }
  }

  async updateGroup(conversationId: string, title: string | null, avatarUploadId: string | null, removeAvatar: boolean): Promise<IConversationUpdate> {
    try {
      return normalizeConversation(camel(await this.conn.invoke('UpdateGroup', conversationId, title, avatarUploadId, removeAvatar)));
    } catch (err) {
      throw new Error(hubErrorMessage(err));
    }
  }

  async leaveGroup(conversationId: string, newOwnerId: string | null) {
    try {
      await this.conn.invoke('LeaveGroup', conversationId, newOwnerId);
    } catch (err) {
      throw new Error(hubErrorMessage(err));
    }
  }

  async clearConversation(conversationId: string): Promise<number | null> {
    try {
      const seq: number | bigint | null = await this.conn.invoke('ClearConversation', conversationId);
      return seq === null || seq === undefined ? null : Number(seq);
    } catch (err) {
      throw new Error(hubErrorMessage(err));
    }
  }

  async remove(messageId: string) {
    try {
      await this.conn.invoke('Delete', messageId);
    } catch (err) {
      throw new Error(hubErrorMessage(err));
    }
  }

  stop() {
    this.stopped = true;
    return this.conn.stop();
  }
}
