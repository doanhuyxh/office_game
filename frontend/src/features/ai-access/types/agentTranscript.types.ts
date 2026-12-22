
export type AgentTranscriptKind = 'task' | 'chat' | 'meeting';

export interface IAgentTranscriptFilter {
  userId: string | null;
  kind: AgentTranscriptKind | null;
}

export interface IAgentTranscript {
  id: string;
  userId: string;
  userName: string | null;
  fullName: string | null;
  key: string;
  kind: AgentTranscriptKind;
  sessionId: string;
  branch: string | null;
  summary: string | null;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}
