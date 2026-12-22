import type { OfficeMapV2 } from './mapTypes';

export interface VoiceChannelInfo { id: string; name: string; meeting: boolean; screen: boolean }

export const OPEN_CHANNEL = 'open';

export function voiceChannelAt(map: OfficeMapV2, x: number, z: number): VoiceChannelInfo {
  const room = map.rooms.find((r) => r.walls && x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
  return room ? { id: room.id, name: room.name, meeting: room.voice === 'room', screen: true }
    : { id: OPEN_CHANNEL, name: 'Khu mở', meeting: false, screen: false };
}

export const VOICE_NEAR = 2;
export const VOICE_FAR = 6;
export function voiceVolume(dist: number) {
  if (dist <= VOICE_NEAR) return 1;
  if (dist >= VOICE_FAR) return 0;
  const t = (dist - VOICE_NEAR) / (VOICE_FAR - VOICE_NEAR);
  return (1 - t) * (1 - t);
}

export function canHear(map: OfficeMapV2, x1: number, z1: number, x2: number, z2: number, slack = 0): boolean {
  const a = voiceChannelAt(map, x1, z1);
  if (a.id !== voiceChannelAt(map, x2, z2).id) return false;
  if (a.meeting) return true;
  const range = VOICE_FAR + slack, dx = x1 - x2, dz = z1 - z2;
  return dx * dx + dz * dz <= range * range;
}
