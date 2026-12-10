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
  /** 1-1 với tài khoản bot AI — tin nhắn được gửi tới trợ lý AI bên ngoài. */
  peerIsBot?: boolean;
  /** Số tin chưa đọc có @nhắc tới tôi → hiện "@" cạnh số chưa đọc. */
  mentionedUnread?: number;
  /** Ảnh nhóm (chỉ Group, TEST-286): link presigned; null = biểu tượng mặc định. */
  avatarUrl?: string | null;
  /** Chủ nhóm (chỉ Group); null = nhóm không còn chủ. */
  ownerId?: string | null;
  /** Tôi được xoá lịch sử (TEST-287, server tính): 1-1 → hai người; nhóm → chủ nhóm; kênh phòng / Toàn văn phòng → HR. */
  canClear?: boolean;
}

/** Hub `ConversationUpdated` (TEST-286): phần chung của hội thoại vừa đổi — ghép vào dòng có sẵn trong danh sách. */
export interface IConversationUpdate {
  id: string;
  type: ConversationType;
  title: string;
  avatarUrl: string | null;
  ownerId: string | null;
}

/** Kết quả REST đổi nhóm / rời nhóm: hội thoại sau khi đổi + tin hệ thống + thành viên hiện tại. */
export interface IGroupChangeResult {
  conversation: IConversation;
  messages: IMessage[];
  recipients: string[];
}

/** Đổi nhóm: tên mới, ảnh mới (tải lên trước khi gọi) hoặc gỡ ảnh. */
export interface IGroupUpdate {
  title?: string;
  avatar?: File;
  removeAvatar?: boolean;
}

/** Người được @nhắc trong tin: "@code" trong chữ hiện thành tên (tô nổi). */
export interface IMention {
  userId: string;
  code: string;
  name: string;
}

/** Gợi ý khi gõ @ trong ô soạn tin (thành viên hội thoại; Toàn văn phòng: mọi nhân viên). */
export interface IMentionCandidate {
  userId: string;
  fullName: string;
  code: string;
  isBot: boolean;
  avatarUrl: string | null;
  departmentName: string | null;
  /** Chức danh / chức vụ (null với thành viên nhóm / phòng) — dòng phụ phân biệt người trùng tên. */
  title: string | null;
}

export interface IAttachment {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  isImage: boolean;
  /** Presigned GET (ảnh xem ngay); tin đang gửi: blob URL cục bộ. */
  url: string;
}

/** Trạng thái tin do chính mình vừa gửi nhưng server chưa xác nhận. */
export interface ILocalState {
  status: 'sending' | 'failed';
  /** 0..1 — tiến độ tải tệp lên kho. */
  progress: number;
  error?: string;
}

/** Một loại emoji trên tin + ai đã thả. */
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
  /** Gửi bởi bot AI qua MCP → nhãn BOT. */
  byBot?: boolean;
  /** Lần sửa gần nhất (null = chưa sửa) — hiện "đã sửa". */
  editedAt?: string | null;
  reactions?: IReaction[];
  /** Người được @nhắc (server tách từ "@mã" trong chữ, chỉ thành viên hội thoại). */
  mentions?: IMention[];
  local?: ILocalState;
}

/** Tin đẩy qua hub (kèm thông tin loại hội thoại). */
export interface IChatMessage extends IMessage {
  conversationType?: ConversationType;
  roomId?: string | null;
  roomName?: string | null;
}

export interface IMessageThread {
  /** Tăng dần theo seq; tin đang gửi (local) nằm cuối. */
  items: IMessage[];
  /** Còn tin cũ hơn để tải. */
  hasMore: boolean;
}

export interface IMessagePage {
  items: IMessage[];
  hasMore: boolean;
}

/** Kho của hội thoại (ngăn cài đặt — TEST-285): ảnh, tệp khác, link trong chữ. */
export type LibraryKind = 'media' | 'files' | 'links';

/** Một mục kho: media / files → `attachment`; links → `url` + `host`. Một tin nhiều tệp / link → nhiều mục cùng `messageId`. */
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
  /** Truyền vào `before` để lấy trang cũ hơn; null = hết. */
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
  /** Chủ nhóm hiện tại (TEST-286). */
  isOwner: boolean;
}

export interface IUploadTicket {
  id: string;
  url: string;
  contentType: string;
  expiresAt: string;
}

export type ChatLinkState = 'connecting' | 'online' | 'reconnecting' | 'offline';

/** Kết quả REST xoá lịch sử (TEST-287) — dự phòng cho hub `ClearConversation`: mốc mới + tin hệ thống "X đã xoá lịch sử trò chuyện". */
export interface IClearHistoryResult {
  conversationId: string;
  conversationType: ConversationType;
  roomId: string | null;
  roomName: string | null;
  /** Tin `seq ≤ clearedSeq` không còn hiện với ai. */
  clearedSeq: number;
  message: IMessage;
  recipients: string[] | null;
}
