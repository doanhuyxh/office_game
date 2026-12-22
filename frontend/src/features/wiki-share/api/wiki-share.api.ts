import { ApiError, http, httpPost } from '@/services/api-client';
import type { IPublicWikiPage, IPublicWikiShare } from '../types/wiki-share.types';

const base = (token: string) => `/api/projects/public/wiki-shares/${encodeURIComponent(token)}`;

export const wikiShareKeys = {
  info: (token: string) => ['wiki-share', token] as const,
  page: (token: string, pageId: string) => ['wiki-share', token, 'page', pageId] as const,
};

export type PublicPageResult = { locked: false; page: IPublicWikiPage } | { locked: true };

export const wikiShareApi = {
  info: (token: string) => http<IPublicWikiShare>(base(token)),
  unlock: (token: string, password: string) => httpPost<void>(`${base(token)}/unlock`, { password }),
  page: async (token: string, pageId: string): Promise<PublicPageResult> => {
    try {
      return { locked: false, page: await http<IPublicWikiPage>(`${base(token)}/pages/${pageId}`) };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return { locked: true };
      throw err;
    }
  },
};
