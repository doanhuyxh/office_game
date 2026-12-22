import type { AgentMeetingEndReason, IAgentMeeting } from '../types/meeting.types';

export function endReasonText(m: IAgentMeeting): string {
  const reasons: Record<AgentMeetingEndReason, string> = {
    Stopped: `${m.endedByName ?? 'người mở'} dừng cuộc họp`,
    TurnLimit: `đã dùng hết ${m.maxTurns} lượt phát biểu`,
    TimeLimit: `hết ${m.maxMinutes} phút`,
    AllPassed: 'không còn ai phát biểu',
  };
  return m.endReason ? reasons[m.endReason] : 'đã đóng';
}

export function remaining(untilIso: string, now: number): string {
  const s = Math.max(0, Math.floor((new Date(untilIso).getTime() - now) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
