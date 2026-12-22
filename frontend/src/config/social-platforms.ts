import type { LucideIcon } from 'lucide-react';
import { Megaphone, MessageCircle, Music2, SquarePlay } from 'lucide-react';
import type { StatusTone } from '@/components/common/StatusBadge';
import { PATHS } from './paths';

export type SocialPlatformKey = 'facebook' | 'zalo-oa' | 'tiktok' | 'youtube';
export interface SocialPlatformInfo {
  key: SocialPlatformKey;
  name: string;
  label: string;
  tabLabel: string;
  path: string;
  icon: LucideIcon;
  supported: boolean;
  note: string;
}

export const SOCIAL_PLATFORMS: readonly SocialPlatformInfo[] = [
  {
    key: 'facebook', name: 'Facebook', label: 'Facebook Business Manager (BM)', tabLabel: 'Facebook BM', path: PATHS.socialFacebook, icon: Megaphone,
    supported: true, note: 'Đăng bài lên các Fanpage Facebook của BM.',
  },
  {
    key: 'zalo-oa', name: 'Zalo OA', label: 'Zalo OA', tabLabel: 'Zalo OA', path: PATHS.socialZaloOa, icon: MessageCircle,
    supported: false, note: 'Chưa kết nối. Zalo cá nhân không có API — chỉ Zalo Official Account mới kết nối được.',
  },
  {
    key: 'tiktok', name: 'TikTok', label: 'TikTok', tabLabel: 'TikTok', path: PATHS.socialTiktok, icon: Music2,
    supported: false, note: 'Chưa kết nối.',
  },
  {
    key: 'youtube', name: 'YouTube', label: 'Kênh YouTube', tabLabel: 'YouTube', path: PATHS.socialYoutube, icon: SquarePlay,
    supported: true, note: 'Ai giữ kênh nào, số liệu kênh và video công khai (đồng bộ từ YouTube Data API).',
  },
];

export const FACEBOOK_PLATFORM = SOCIAL_PLATFORMS[0];
export const PLATFORM_UNSUPPORTED: { label: string; tone: StatusTone } = { label: 'Chưa hỗ trợ', tone: 'muted' };
export const socialPlatform = (key: SocialPlatformKey) => SOCIAL_PLATFORMS.find((p) => p.key === key)!;
export const SOCIAL_PATHS: readonly string[] = SOCIAL_PLATFORMS.map((p) => p.path);
export const SOCIAL_MENU_PLATFORMS = [...SOCIAL_PLATFORMS].sort((a, b) => Number(b.supported) - Number(a.supported));
