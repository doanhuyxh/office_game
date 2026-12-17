// Public API của module Tài sản công ty (thiết bị + dịch vụ / tài khoản phần mềm).
export { EmployeeHoldings, EmployeeHoldingsDialog } from './components/employee-holdings';
export { useHoldings, useMyAssets } from './hooks/useAssets';
export type { IHoldings, IHeldDevice, IHeldSeat } from './types/asset.types';
// Kênh YouTube — dùng ở menu + trang Mạng xã hội → YouTube (TEST-300)
export { useYouTubeChannels, useYouTubeVideos } from './hooks/useYouTube';
export { YouTubeChannelAvatar } from './components/youtube-channel-avatar';
export { YouTubeNoKeyAlert } from './components/youtube-no-key-alert';
export { ytCompact, ytCount, ytDuration, ytGrowth } from './utils/youtube';
export { SOCIAL_STATUS } from './utils/labels';
export type { IYouTubeChannel, IYouTubeVideo } from './types/youtube.types';
