import { useContext } from 'react';
import { ChatContext, type IChatContext } from '../context/chat-context';

export function useChat(): IChatContext {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat phải nằm trong <ChatProvider>');
  return ctx;
}
