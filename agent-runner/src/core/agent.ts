import type { AgentConfig } from '../config';
import type { ActivitySender } from '../hub/activity';
import type { OfficeHubClient } from '../hub/client';
import type { PresenceReporter } from '../hub/presence';
import type { TranscriptReporter } from '../hub/transcript';
import type { UsageReporter } from '../hub/usage';
import type { TelegramClient } from '../telegram';

export interface AgentState {
  cfg: AgentConfig;
  hub: OfficeHubClient;
  tg: TelegramClient;
  presence: PresenceReporter;
  activity: ActivitySender;
  usage: UsageReporter;
  transcripts?: TranscriptReporter;
  employeeId?: string;
  employeeName?: string;
  enabled: boolean;
  problem?: string;
  model?: string;
  limit?: { until: number; hits: number };
}
