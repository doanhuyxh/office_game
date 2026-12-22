export type ConversationType = 'Office' | 'Room' | 'Direct' | 'Group';

export interface IConversation {
  id: string;
  type: ConversationType;
  title: string;
  roomId: string | null;
  peerUserId: string | null;
  lastMessageAt: string | null;
  lastPreview: string | null;
  unread: number;
  peerIsBot?: boolean;
  mentionedUnread?: number;
  avatarUrl?: string | null;
  ownerId?: string | null;
  canClear?: boolean;
}

export interface IConversationUpdate {
  id: string;
  type: ConversationType;
  title: string;
  avatarUrl: string | null;
  ownerId: string | null;
}

export interface IGroupChangeResult {
  conversation: IConversation;
  messages: IMessage[];
  recipients: string[];
}

export interface IGroupUpdate {
  title?: string;
  avatar?: File;
  removeAvatar?: boolean;
}

export interface IMention {
  userId: string;
  code: string;
  name: string;
}

export interface IMentionCandidate {
  userId: string;
  fullName: string;
  code: string;
  isBot: boolean;
  avatarUrl: string | null;
  departmentName: string | null;
  title: string | null;
}

export interface IAttachment {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  isImage: boolean;
  url: string;
}

export interface ILocalState {
  status: 'sending' | 'failed';
  progress: number;
  error?: string;
}

export interface IReaction {
  emoji: string;
  userIds: string[];
}

export interface IMessage {
  id: string;
  seq: number;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string | null;
  createdAt: string;
  deleted: boolean;
  attachments: IAttachment[];
  clientId: string | null;
  byBot?: boolean;
  editedAt?: string | null;
  reactions?: IReaction[];
  mentions?: IMention[];
  local?: ILocalState;
}

export interface IChatMessage extends IMessage {
  conversationType?: ConversationType;
  roomId?: string | null;
  roomName?: string | null;
}

export interface IMessageThread {
  items: IMessage[];
  hasMore: boolean;
}

export interface IMessagePage {
  items: IMessage[];
  hasMore: boolean;
}

export type LibraryKind = 'media' | 'files' | 'links';

export interface ILibraryItem {
  messageId: string;
  seq: number;
  senderId: string;
  senderName: string;
  createdAt: string;
  attachment: IAttachment | null;
  url: string | null;
  host: string | null;
}

export interface ILibraryPage {
  items: ILibraryItem[];
  hasMore: boolean;
  nextBefore: number | null;
}

export interface ISendResult {
  message: IMessage;
  conversationType: ConversationType;
  roomId: string | null;
  roomName: string | null;
  recipients: string[] | null;
}

export interface IPerson {
  userId: string;
  fullName: string;
  code: string;
  departmentName: string | null;
  title: string | null;
  avatarUrl: string | null;
  isBot: boolean;
}

export interface IGroupMember {
  userId: string;
  fullName: string;
  code: string | null;
  isCreator: boolean;
  isOwner: boolean;
}

export interface IUploadTicket {
  id: string;
  url: string;
  contentType: string;
  expiresAt: string;
}

export type ChatLinkState = 'connecting' | 'online' | 'reconnecting' | 'offline';

export interface IClearHistoryResult {
  conversationId: string;
  conversationType: ConversationType;
  roomId: string | null;
  roomName: string | null;
  clearedSeq: number;
  message: IMessage;
  recipients: string[] | null;
}
