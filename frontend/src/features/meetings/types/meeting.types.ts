export interface IMeetingRoom {
  id: string;
  name: string;
  capacity: number;
}

export interface IAttendee {
  employeeId: string;
  name: string;
}

export interface IBooking {
  id: string;
  roomId: string;
  roomName: string;
  title: string;
  startAt: string;
  endAt: string;
  organizerEmployeeId: string;
  organizerName: string;
  note: string | null;
  attendees: IAttendee[];
  isMine: boolean;
  canCancel: boolean;
}

export interface ICreateBooking {
  roomId: string;
  title: string;
  startAt: string;
  endAt: string;
  attendeeIds: string[];
  note: string | null;
}

export interface IRoomNow {
  roomId: string;
  roomName: string;
  capacity: number;
  current: IBooking | null;
  next: IBooking | null;
}

export type AgentMeetingStatus = 'Active' | 'Ended';
export type AgentMeetingEndReason = 'Stopped' | 'TurnLimit' | 'TimeLimit' | 'AllPassed';

export interface IAgentMeetingBot {
  employeeId: string;
  name: string;
  isChair: boolean;
  isSpeaking: boolean;
  queuePosition: number | null;
}

export interface IAgentMeeting {
  id: string;
  roomId: string;
  roomName: string;
  topic: string;
  status: AgentMeetingStatus;
  endReason: AgentMeetingEndReason | null;
  openedByEmployeeId: string;
  openedByName: string;
  chairEmployeeId: string;
  bots: IAgentMeetingBot[];
  turnsUsed: number;
  maxTurns: number;
  maxMinutes: number;
  startedAt: string;
  expiresAt: string;
  endedAt: string | null;
  endedByName: string | null;
  canStop: boolean;
  currentSpeakerEmployeeId: string | null;
  turnDeadline: string | null;
}

export interface IOpenAgentMeeting {
  roomId: string;
  topic: string;
  chairEmployeeId: string;
  botIds: string[];
}

export interface IAgentBotOption {
  employeeId: string;
  code: string;
  name: string;
  departmentName: string | null;
  positionName: string | null;
  avatarUrl: string | null;
}

export interface IAgentMeetingSettings {
  maxTurns: number;
  maxMinutes: number;
  isDefault: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
  defaultMaxTurns: number;
  defaultMaxMinutes: number;
  turnsMin: number;
  turnsMax: number;
  minutesMin: number;
  minutesMax: number;
}
