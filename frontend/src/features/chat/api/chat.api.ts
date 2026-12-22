import { http, httpPost } from '@/services/api-client';
import type {
  IClearHistoryResult, IConversation, IGroupChangeResult, IGroupMember, ILibraryPage, IMentionCandidate, IMessage, IMessagePage, IPerson, ISendResult, IUploadTicket, LibraryKind,
} from '../types/chat.types';

const base = '/api/chat';

export const chatKeys = {
  all: ['chat'] as const,
  conversations: ['chat', 'conversations'] as const,
  unread: ['chat', 'unread'] as const,
  messages: (conversationId: string) => ['chat', 'messages', conversationId] as const,
  people: (search: string) => ['chat', 'people', search] as const,
  members: (conversationId: string) => ['chat', 'members', conversationId] as const,
  mentionCandidates: (conversationId: string, search: string) => ['chat', 'mention-candidates', conversationId, search] as const,
  search: (conversationId: string, q: string) => ['chat', 'search', conversationId, q] as const,
  library: (conversationId: string, kind?: LibraryKind) => ['chat', 'library', conversationId, ...(kind ? [kind] : [])] as const,
};

export const chatApi = {
  conversations: () => http<IConversation[]>(`${base}/conversations`),
  unreadCount: () => http<{ count: number }>(`${base}/unread-count`),
  people: (search: string) => http<IPerson[]>(`${base}/people?search=${encodeURIComponent(search)}`),
  openDirect: (userId: string) => httpPost<IConversation>(`${base}/conversations/direct`, { userId }),
  messages: (conversationId: string, before?: number, take = 50) =>
    http<IMessagePage>(`${base}/conversations/${conversationId}/messages?take=${take}${before !== undefined ? `&before=${before}` : ''}`),
  send: (conversationId: string, text: string | null, uploadIds: string[], clientId: string) =>
    httpPost<ISendResult>(`${base}/conversations/${conversationId}/messages`, { text, uploadIds, clientId }),
  remove: (messageId: string) => http<void>(`${base}/messages/${messageId}`, { method: 'DELETE' }),
  edit: (messageId: string, text: string) => http<ISendResult>(`${base}/messages/${messageId}`, { method: 'PATCH', body: JSON.stringify({ text }) }),
  react: (messageId: string, emoji: string) => httpPost<ISendResult>(`${base}/messages/${messageId}/reactions`, { emoji }),
  search: (conversationId: string, q: string) => http<IMessage[]>(`${base}/conversations/${conversationId}/search?q=${encodeURIComponent(q)}`),
  createGroup: (title: string, userIds: string[]) => httpPost<IConversation>(`${base}/conversations/group`, { title, userIds }),
  members: (conversationId: string) => http<IGroupMember[]>(`${base}/conversations/${conversationId}/members`),
  mentionCandidates: (conversationId: string, search: string) =>
    http<IMentionCandidate[]>(`${base}/conversations/${conversationId}/mention-candidates?search=${encodeURIComponent(search)}`),
  addMembers: (conversationId: string, userIds: string[]) => httpPost<void>(`${base}/conversations/${conversationId}/members`, { userIds }),
  leaveGroup: (conversationId: string, newOwnerId?: string | null) =>
    http<IGroupChangeResult>(`${base}/conversations/${conversationId}/members/me${newOwnerId ? `?newOwnerId=${newOwnerId}` : ''}`, { method: 'DELETE' }),
  updateGroup: (conversationId: string, body: { title?: string | null; avatarUploadId?: string | null; removeAvatar?: boolean }) =>
    http<IGroupChangeResult>(`${base}/conversations/${conversationId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  clearHistory: (conversationId: string) =>
    http<IClearHistoryResult | undefined>(`${base}/conversations/${conversationId}/messages`, { method: 'DELETE' }),
  library: (conversationId: string, kind: LibraryKind, before: number | null, take = 30) =>
    http<ILibraryPage>(`${base}/conversations/${conversationId}/library?kind=${kind}&take=${take}${before !== null ? `&before=${before}` : ''}`),
  markRead: (conversationId: string) => httpPost<void>(`${base}/conversations/${conversationId}/read`),
  upload: (conversationId: string, file: File) =>
    httpPost<IUploadTicket>(`${base}/uploads`, { conversationId, fileName: file.name, contentType: file.type || null, size: file.size }),
  attachmentUrl: (id: string, download: boolean) => http<{ url: string }>(`${base}/attachments/${id}/url?download=${download}`),
};
