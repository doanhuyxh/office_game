import { http, httpPost } from '@/services/api-client';
import type { ICommentUploadTicket } from '@/features/projects';
import type { IPublicUploadDone, IPublicUploadLink } from '../types/upload-link.types';

const base = (token: string) => `/api/projects/public/upload-links/${encodeURIComponent(token)}`;

export const uploadLinkKeys = { info: (token: string) => ['upload-link', token] as const };

export const uploadLinkApi = {
  info: (token: string) => http<IPublicUploadLink>(base(token)),
  createUpload: (token: string, file: File) => httpPost<ICommentUploadTicket>(`${base(token)}/uploads`, { fileName: file.name, size: file.size }),
  post: (token: string, content: string, uploadIds: string[]) => httpPost<IPublicUploadDone>(`${base(token)}/comments`, { content, uploadIds }),
};
