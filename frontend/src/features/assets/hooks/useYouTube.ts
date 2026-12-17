import { useQuery } from '@tanstack/react-query';
import { youtubeApi, youtubeKeys, type IYouTubeVideoQuery } from '../api/youtube.api';

/** Kênh YouTube (TEST-297). Ghi dữ liệu: `useAssetMutation` (useAssets.ts) + `youtubeApi`. */
export const useYouTubeChannels = (enabled = true) => useQuery({ queryKey: youtubeKeys.channels, queryFn: youtubeApi.channels, enabled });
export const useYouTubeChannel = (id: string) => useQuery({ queryKey: youtubeKeys.channel(id), queryFn: () => youtubeApi.channel(id), retry: false });
export const useYouTubeVideos = (id: string, q: IYouTubeVideoQuery, enabled = true) =>
  useQuery({ queryKey: youtubeKeys.videos(id, q), queryFn: () => youtubeApi.videos(id, q), placeholderData: (prev) => prev, enabled });
export const useYouTubeStats = (id: string, days: number, enabled = true) =>
  useQuery({ queryKey: youtubeKeys.stats(id, days), queryFn: () => youtubeApi.stats(id, days), placeholderData: (prev) => prev, enabled });
export const useYouTubeVideo = (id: string, videoId: string | null) =>
  useQuery({ queryKey: youtubeKeys.video(id, videoId ?? ''), queryFn: () => youtubeApi.video(id, videoId!), enabled: !!videoId, retry: false });
