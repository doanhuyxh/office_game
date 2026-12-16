// Kênh YouTube (TEST-297) — khớp DTO back-end `Features/YouTubeDtos.cs`. Số đếm null = chưa đồng bộ / bị ẩn (đăng ký, thích) / tắt (bình luận).
import type { SocialAccountStatus } from './asset.types';
import type { IFacebookAssignment } from './facebook.types';

export interface IYouTubeChannel {
  id: string; name: string; channelId: string; title: string | null; handle: string | null; thumbnailUrl: string | null;
  subscriberCount: number | null; viewCount: number | null; videoCount: number | null;
  ownerDepartmentId: string | null; ownerDepartmentName: string | null; status: SocialAccountStatus;
  holderEmployeeId: string | null; holderName: string | null; holderCode: string | null;
  syncedAt: string | null; syncError: string | null;
}

export interface IYouTubeChannelList { apiKeyConfigured: boolean; items: IYouTubeChannel[] }

/** `canManage` = HR (sửa, bàn giao, ngừng dùng; `note` + `history` chỉ có khi HR). */
export interface IYouTubeChannelDetail {
  channel: IYouTubeChannel; description: string | null; publishedAt: string | null; loginHint: string | null; note: string | null; url: string;
  syncAttemptedAt: string | null; syncing: boolean; apiKeyConfigured: boolean; canManage: boolean; canSync: boolean; holderSince: string | null;
  createdAt: string; history: IFacebookAssignment[];
}

export interface IYouTubeVideo {
  videoId: string; title: string; thumbnailUrl: string | null; publishedAt: string; durationSeconds: number | null;
  viewCount: number | null; likeCount: number | null; commentCount: number | null;
}

export interface IYouTubeVideoDetail {
  video: IYouTubeVideo; description: string | null; tags: string[]; url: string; syncedAt: string; channelTitle: string | null;
}

/** `channel` = link kênh, @handle hoặc ID UC… (chưa có khoá → chỉ ID). */
export interface IYouTubeChannelRequest {
  channel: string; name: string; loginHint: string | null; ownerDepartmentId: string | null; note: string | null;
}

export type YouTubeVideoSort = 'newest' | 'views';
