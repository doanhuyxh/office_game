import { createContext } from 'react';
import type { ChatLinkState, IChatMessage, IGroupUpdate, IMessage } from '../types/chat.types';

export type IncomingListener = (message: IChatMessage, viewing: boolean) => void;

export interface IChatContext {
  link: ChatLinkState;
  setActive(conversationId: string | null): void;
  send(conversationId: string, text: string, files: File[]): Promise<boolean>;
  retry(conversationId: string, clientId: string): void;
  discard(conversationId: string, clientId: string): void;
  recall(message: IMessage): Promise<void>;
  edit(message: IMessage, text: string): Promise<boolean>;
  react(message: IMessage, emoji: string): void;
  markRead(conversationId: string): void;
  subscribe(listener: IncomingListener): () => void;
  updateGroup(conversationId: string, update: IGroupUpdate): Promise<void>;
  leaveGroup(conversationId: string, newOwnerId: string | null): Promise<void>;
  clearHistory(conversationId: string): Promise<boolean>;
}

export const ChatContext = createContext<IChatContext | null>(null);
