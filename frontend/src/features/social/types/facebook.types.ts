// Khớp DTO back-end `OfficeHub.Modules.Assets/Features/SocialDtos.cs` (camelCase; enum = chuỗi; thời điểm = ISO UTC).
export type FacebookMediaKind = 'Image' | 'Video';
export type FacebookTargetStatus = 'Pending' | 'Publishing' | 'Published' | 'Failed' | 'Cancelled';
export type FacebookPostStatus = 'Scheduled' | 'Publishing' | 'Published' | 'PartiallyFailed' | 'Failed' | 'Cancelled';

/** Fanpage được đăng (HR: mọi trang; nhân viên: trang của BM đang giữ). `canPost` = có page token. */
export interface IFacebookPage {
  id: string; accountId: string; accountName: string; externalId: string; name: string; category: string | null; link: string | null;
  pictureUrl: string | null; isActive: boolean; canPost: boolean; syncedAt: string;
}
export interface IFacebookMedia { id: string; kind: FacebookMediaKind; fileName: string; contentType: string; size: number }
export interface IFacebookTarget {
  id: string; pageId: string; pageName: string; pagePictureUrl: string | null; status: FacebookTargetStatus; dueAt: string; attempts: number;
  publishedAt: string | null; permalink: string | null; error: string | null; cancelledAt: string | null; cancelledByName: string | null; canRetry: boolean;
  /** Bài đã bị xoá trên Facebook từ trang chi tiết Fanpage (TEST-211). */
  deletedOnFacebookAt: string | null;
}
export interface IFacebookPost {
  id: string; message: string; link: string | null; scheduledAt: string | null; createdAt: string; authorName: string; status: FacebookPostStatus;
  targets: IFacebookTarget[]; media: IFacebookMedia[]; canCancel: boolean;
  /** Sửa được (TEST-208): người đăng / HR và chưa trang nào được gửi đi. `editedAt` / `editedByName` = lần sửa gần nhất. */
  canEdit: boolean; editedAt: string | null; editedByName: string | null;
  /** Xoá mềm khỏi danh sách OfficeHub (TEST-214): `canDelete` = người đăng / HR và không còn trang chờ đăng; bài đã xoá chỉ đọc. */
  canDelete: boolean; deletedAt: string | null; deletedByName: string | null;
}
/** Số đếm cho bộ lọc "Đã xoá (N)" (TEST-214, chỉ HR / Quản trị viên). */
export interface IFacebookPostCounts { deletedCount: number }
/** Kết quả huỷ bài (TEST-209): số trang huỷ được + số trang đang đăng (job đã nhận, không huỷ được). */
export interface IFacebookCancelResult { post: IFacebookPost; cancelled: number; publishing: number }
/** Chi tiết Fanpage (TEST-206). `canSync` = trang còn trong BM + có page token; `postsSyncing` = đang đồng bộ. */
export interface IFacebookPageDetail {
  page: IFacebookPage; accountStatus: 'Active' | 'Disabled'; accountTokenStatus: 'None' | 'Valid' | 'Invalid'; holderName: string | null;
  postsSyncedAt: string | null; postsSyncError: string | null; postsSyncing: boolean; postCount: number; canSync: boolean;
  /** Số bài đã xoá trên Facebook từ OfficeHub (TEST-211) — xem lại bằng bộ lọc "Đã xoá". */
  deletedCount: number;
}
/** Bài viết hiện có trên trang (đồng bộ từ Facebook). `pictureUrl` = link CDN Facebook, có thể hết hạn. */
export interface IFacebookPagePost {
  id: string; externalPostId: string; message: string | null; createdTime: string; permalink: string | null; pictureUrl: string | null;
  statusType: string | null; reactionCount: number; commentCount: number; shareCount: number; syncedAt: string; fromOfficeHub: boolean; postId: string | null;
  /** Ẩn / xoá (TEST-211): `hiddenAt` / `hiddenByName` null khi ẩn trên Facebook; `canModerate` = được ẩn / hiện / xoá. */
  isHidden: boolean; hiddenAt: string | null; hiddenByName: string | null; deletedAt: string | null; deletedByName: string | null; canModerate: boolean;
}
/**
 * Bình luận / trả lời lấy thẳng từ Facebook (TEST-212). `fromName` null = Facebook không trả người bình luận → hiện "Người dùng Facebook";
 * `fromPage` = do chính Trang viết; `repliedByName` / `repliedAt` = người trong OfficeHub đã gửi trả lời này.
 */
export interface IFacebookComment {
  id: string; message: string | null; fromId: string | null; fromName: string | null; fromPictureUrl: string | null; fromPage: boolean;
  createdTime: string; likeCount: number; replyCount: number; attachmentType: string | null; attachmentImageUrl: string | null;
  attachmentUrl: string | null; repliedByName: string | null; repliedAt: string | null;
}
/** Một lượt tải bình luận: `after` = cursor lượt sau (null = hết). `canReply` false → ẩn ô trả lời + hiện `replyBlockedReason`. */
export interface IFacebookCommentList { items: IFacebookComment[]; after: string | null; canReply: boolean; replyBlockedReason: string | null }
/** Trả lời vừa gửi; `duplicate` = bấm trùng trong 30 giây, server trả lại trả lời đã gửi. */
export interface IFacebookReplyResult { reply: IFacebookComment; duplicate: boolean }
/** `scheduledAt` null = đăng ngay. */
export interface IFacebookPostRequest { message: string; link: string | null; pageIds: string[]; mediaIds: string[]; scheduledAt: string | null }
