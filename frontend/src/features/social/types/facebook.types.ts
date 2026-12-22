export type FacebookMediaKind = 'Image' | 'Video';
export type FacebookTargetStatus = 'Pending' | 'Publishing' | 'Published' | 'Failed' | 'Cancelled';
export type FacebookPostStatus = 'Scheduled' | 'Publishing' | 'Published' | 'PartiallyFailed' | 'Failed' | 'Cancelled';

export interface IFacebookPage {
  id: string; accountId: string; accountName: string; externalId: string; name: string; category: string | null; link: string | null;
  pictureUrl: string | null; isActive: boolean; canPost: boolean; syncedAt: string;
}
export interface IFacebookMedia { id: string; kind: FacebookMediaKind; fileName: string; contentType: string; size: number }
export interface IFacebookTarget {
  id: string; pageId: string; pageName: string; pagePictureUrl: string | null; status: FacebookTargetStatus; dueAt: string; attempts: number;
  publishedAt: string | null; permalink: string | null; error: string | null; cancelledAt: string | null; cancelledByName: string | null; canRetry: boolean;
  deletedOnFacebookAt: string | null;
}
export interface IFacebookPost {
  id: string; message: string; link: string | null; scheduledAt: string | null; createdAt: string; authorName: string; status: FacebookPostStatus;
  targets: IFacebookTarget[]; media: IFacebookMedia[]; canCancel: boolean;
  canEdit: boolean; editedAt: string | null; editedByName: string | null;
  canDelete: boolean; deletedAt: string | null; deletedByName: string | null;
}
export interface IFacebookPostCounts { deletedCount: number }
export interface IFacebookCancelResult { post: IFacebookPost; cancelled: number; publishing: number }
export interface IFacebookPageDetail {
  page: IFacebookPage; accountStatus: 'Active' | 'Disabled'; accountTokenStatus: 'None' | 'Valid' | 'Invalid'; holderName: string | null;
  postsSyncedAt: string | null; postsSyncError: string | null; postsSyncing: boolean; postCount: number; canSync: boolean;
  deletedCount: number;
}
export interface IFacebookPagePost {
  id: string; externalPostId: string; message: string | null; createdTime: string; permalink: string | null; pictureUrl: string | null;
  statusType: string | null; reactionCount: number; commentCount: number; shareCount: number; syncedAt: string; fromOfficeHub: boolean; postId: string | null;
  isHidden: boolean; hiddenAt: string | null; hiddenByName: string | null; deletedAt: string | null; deletedByName: string | null; canModerate: boolean;
}
export interface IFacebookComment {
  id: string; message: string | null; fromId: string | null; fromName: string | null; fromPictureUrl: string | null; fromPage: boolean;
  createdTime: string; likeCount: number; replyCount: number; attachmentType: string | null; attachmentImageUrl: string | null;
  attachmentUrl: string | null; repliedByName: string | null; repliedAt: string | null;
}
export interface IFacebookCommentList { items: IFacebookComment[]; after: string | null; canReply: boolean; replyBlockedReason: string | null }
export interface IFacebookReplyResult { reply: IFacebookComment; duplicate: boolean }
export interface IFacebookPostRequest { message: string; link: string | null; pageIds: string[]; mediaIds: string[]; scheduledAt: string | null }
