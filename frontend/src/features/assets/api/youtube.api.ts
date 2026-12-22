import { http, httpPost, pageQs } from '@/services/api-client';
import type { IPaged, IPageQuery } from '@/types/api';
import type { SocialAccountStatus } from '../types/asset.types';
import type {
  IYouTubeChannelDetail, IYouTubeChannelList, IYouTubeChannelRequest, IYouTubeChannelStat, IYouTubeVideo, IYouTubeVideoDetail, YouTubeVideoSort,
} from '../types/youtube.types';
import { base as assetsBase, json } from './asset.api';

const base = `${assetsBase}/social/youtube/channels`;

export interface IYouTubeVideoQuery extends IPageQuery { search: string; sort: YouTubeVideoSort }

export const youtubeKeys = {
  channels: ['assets', 'youtube-channels'] as const,
  channel: (id: string) => ['assets', 'youtube-channel', id] as const,
  videos: (id: string, q: IYouTubeVideoQuery) => ['assets', 'youtube-channel', id, 'videos', q] as const,
  video: (id: string, videoId: string) => ['assets', 'youtube-channel', id, 'video', videoId] as const,
  stats: (id: string, days: number) => ['assets', 'youtube-channel', id, 'stats', days] as const,
};

export const youtubeApi = {
  channels: () => http<IYouTubeChannelList>(base),
  channel: (id: string) => http<IYouTubeChannelDetail>(`${base}/${id}`),
  save: (id: string | undefined, body: IYouTubeChannelRequest) =>
    id ? http<IYouTubeChannelDetail>(`${base}/${id}`, json('PUT', body)) : httpPost<IYouTubeChannelDetail>(base, body),
  sync: (id: string) => httpPost<IYouTubeChannelDetail>(`${base}/${id}/sync`),
  assign: (id: string, employeeId: string, note: string | null) => httpPost<IYouTubeChannelDetail>(`${base}/${id}/assign`, { employeeId, note }),
  return: (id: string) => httpPost<IYouTubeChannelDetail>(`${base}/${id}/return`, { note: null }),
  setStatus: (id: string, status: SocialAccountStatus) => httpPost<IYouTubeChannelDetail>(`${base}/${id}/status`, { status }),
  videos: (id: string, q: IYouTubeVideoQuery) => {
    const s = new URLSearchParams({ sort: q.sort });
    if (q.search.trim()) s.set('search', q.search.trim());
    return http<IPaged<IYouTubeVideo>>(`${base}/${id}/videos?${pageQs(q)}&${s}`);
  },
  video: (id: string, videoId: string) => http<IYouTubeVideoDetail>(`${base}/${id}/videos/${encodeURIComponent(videoId)}`),
  stats: (id: string, days: number) => http<IYouTubeChannelStat[]>(`${base}/${id}/stats?days=${days}`),
};
