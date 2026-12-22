import { http } from '@/services/api-client';
import type { AvatarLook } from '../engine/avatarLook';

export const avatarApi = {
  save: (look: AvatarLook) => http<AvatarLook>('/api/auth/avatar', { method: 'PUT', body: JSON.stringify(look) }),
  reset: () => http<void>('/api/auth/avatar', { method: 'DELETE' }),
};
