import { http, httpPost, pageQs } from '@/services/api-client';
import type { IPaged, IPageQuery } from '@/types/api';
import type {
  IFacebookCancelResult, IFacebookCommentList, IFacebookMedia, IFacebookPage, IFacebookPageDetail, IFacebookPagePost, IFacebookPost, IFacebookPostCounts, IFacebookPostRequest, IFacebookReplyResult,
  FacebookMediaKind,
} from '../types/facebook.types';

const base = '/api/assets/social/facebook';

export const facebookKeys = {
  all: ['social', 'facebook'] as const,
  pages: ['social', 'facebook', 'pages'] as const,
  posts: (q: IPageQuery, deleted = false) => ['social', 'facebook', 'posts', deleted, q] as const,
  postCounts: ['social', 'facebook', 'post-counts'] as const,
  mediaUrl: (id: string) => ['social', 'facebook', 'media-url', id] as const,
  page: (id: string) => ['social', 'facebook', 'page', id] as const,
  pagePosts: (id: string, q: IPageQuery, deleted = false) => ['social', 'facebook', 'page', id, 'posts', deleted, q] as const,
  comments: (pageId: string, postId: string) => ['social-comments', 'facebook', pageId, postId] as const,
  replies: (pageId: string, postId: string, commentId: string) => ['social-comments', 'facebook', pageId, postId, commentId] as const,
};

const afterQs = (after: string | null) => (after ? `?after=${encodeURIComponent(after)}` : '');

export const facebookApi = {
  pages: () => http<IFacebookPage[]>(`${base}/pages`),
  posts: (q: IPageQuery, deleted = false) => http<IPaged<IFacebookPost>>(`${base}/posts?${pageQs(q)}${deleted ? '&deleted=true' : ''}`),
  postCounts: () => http<IFacebookPostCounts>(`${base}/posts/counts`),
  remove: (id: string) => http<IFacebookPost>(`${base}/posts/${id}`, { method: 'DELETE' }),
  create: (body: IFacebookPostRequest) => httpPost<IFacebookPost>(`${base}/posts`, body),
  update: (id: string, body: IFacebookPostRequest) => http<IFacebookPost>(`${base}/posts/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  cancel: (id: string) => httpPost<IFacebookCancelResult>(`${base}/posts/${id}/cancel`),
  retry: (targetId: string) => httpPost<IFacebookPost>(`${base}/targets/${targetId}/retry`),
  mediaUrl: (id: string) => http<{ url: string }>(`${base}/media/${id}/url`),
  page: (id: string) => http<IFacebookPageDetail>(`${base}/pages/${id}`),
  pagePosts: (id: string, q: IPageQuery, deleted = false) =>
    http<IPaged<IFacebookPagePost>>(`${base}/pages/${id}/posts?${pageQs(q)}${deleted ? '&deleted=true' : ''}`),
  syncPosts: (id: string) => httpPost<IFacebookPageDetail>(`${base}/pages/${id}/sync-posts`),
  hidePagePost: (id: string, postId: string) => httpPost<IFacebookPagePost>(`${base}/pages/${id}/posts/${postId}/hide`),
  unhidePagePost: (id: string, postId: string) => httpPost<IFacebookPagePost>(`${base}/pages/${id}/posts/${postId}/unhide`),
  deletePagePost: (id: string, postId: string) => http<IFacebookPagePost>(`${base}/pages/${id}/posts/${postId}`, { method: 'DELETE' }),
  comments: (id: string, postId: string, after: string | null) =>
    http<IFacebookCommentList>(`${base}/pages/${id}/posts/${postId}/comments${afterQs(after)}`),
  replies: (id: string, postId: string, commentId: string, after: string | null) =>
    http<IFacebookCommentList>(`${base}/pages/${id}/posts/${postId}/comments/${commentId}/replies${afterQs(after)}`),
  reply: (id: string, postId: string, commentId: string, message: string) =>
    httpPost<IFacebookReplyResult>(`${base}/pages/${id}/posts/${postId}/comments/${commentId}/replies`, { message }),
  /* PUT lên link presigned S3 phải gửi đúng Content-Type server trả. */
  upload: async (file: File) => {
    const t = await httpPost<{ id: string; uploadUrl: string; contentType: string; kind: FacebookMediaKind }>(`${base}/media`, { fileName: file.name, size: file.size });
    const put = await fetch(t.uploadUrl, { method: 'PUT', headers: { 'Content-Type': t.contentType }, body: file });
    if (!put.ok) throw new Error(`Tải "${file.name}" lên kho thất bại (${put.status})`);
    return httpPost<IFacebookMedia>(`${base}/media/${t.id}/confirm`, {});
  },
};
