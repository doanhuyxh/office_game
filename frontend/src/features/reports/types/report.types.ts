import type { IPaged } from '@/types/api';

export interface IReportEmployee {
  id: string;
  code: string;
  fullName: string;
  departmentName: string | null;
  isActive: boolean;
  joinedAt: string;
  leftAt: string | null;
}

export interface IOvertimePayRow {
  employee: IReportEmployee;
  contractNumber: string | null;
  salary: number | null;
  standardDays: number;
  hourlyWage: number | null;
  weekdayMinutes: number;
  restDayMinutes: number;
  holidayMinutes: number;
  totalMinutes: number;
  weekdayAmount: number | null;
  restDayAmount: number | null;
  holidayAmount: number | null;
  totalAmount: number | null;
  warning: string | null;
}

export interface IOvertimePayLine {
  employeeId: string;
  workDate: string;
  startTime: string;
  endTime: string;
  minutes: number;
  kind: 'Weekday' | 'RestDay' | 'Holiday';
  percent: number;
  hourlyWage: number | null;
  amount: number | null;
  reason: string;
}

export interface IOvertimePayReport {
  month: string;
  rows: IOvertimePayRow[];
  lines: IOvertimePayLine[];
  totalMinutes: number;
  totalAmount: number;
  missingSalaryRows: number;
}

export interface ILeavePayoutRow {
  employee: IReportEmployee;
  year: number;
  entitlement: number;
  accrued: number;
  carried: number;
  adjusted: number;
  used: number;
  pending: number;
  available: number;
  asOf: string;
  salary: number | null;
  standardDays: number;
  dailyWage: number | null;
  payoutAmount: number | null;
  payoutDue: boolean;
  warning: string | null;
}

export interface IOvertimePayPage extends IPaged<IOvertimePayRow> {
  month: string;
  totalMinutes: number;
  totalAmount: number;
  missingSalaryRows: number;
}

export interface ILeavePayoutPage extends IPaged<ILeavePayoutRow> {
  due: ILeavePayoutRow[];
}

export type AiUsageKind = 'tool' | 'api';
export type AiUsageSort = 'total' | 'writes' | 'errors' | 'blocked' | 'ips' | 'last' | 'name';

export interface IAiUsageFilter {
  from: string;
  to: string;
  departmentId?: string | null;
  client?: string | null;
  kind?: AiUsageKind | null;
}

export interface IAiUsageSummary {
  total: number;
  users: number;
  writes: number;
  errors: number;
  blocked: number;
  avgDurationMs: number;
  lastAt: string | null;
}

export interface IAiUsageDay { date: string; total: number; errors: number; blocked: number }
export interface IAiUsageTool { tool: string | null; total: number; errors: number; users: number }
export interface IAiUsageClient { clientName: string; total: number; users: number }
export interface IAiUsageIp { ip: string; total: number; lastAt: string }

export interface IAiUsageReport {
  from: string;
  to: string;
  summary: IAiUsageSummary;
  daily: IAiUsageDay[];
  byTool: IAiUsageTool[];
  byClient: IAiUsageClient[];
  ips: IAiUsageIp[] | null;
}

export interface IAiUsageUserRow {
  userId: string;
  fullName: string | null;
  userName: string | null;
  employeeCode: string | null;
  departmentName: string | null;
  isBot: boolean;
  total: number;
  writes: number;
  errors: number;
  blocked: number;
  ips: number;
  topClient: string | null;
  lastAt: string;
}

export type IAiUsageUsersPage = IPaged<IAiUsageUserRow>;

export type AiAlertRule = 'blocked' | 'errors' | 'burst_writes' | 'bot_approval' | 'chat_spam';

export interface IAiAlert {
  id: string;
  createdAt: string;
  userId: string;
  fullName: string | null;
  userName: string | null;
  departmentName: string | null;
  isBot: boolean;
  rule: AiAlertRule | string;
  title: string;
  body: string;
  count: number;
  total: number;
  windowStart: string;
  windowEnd: string;
}

export type IAiAlertPage = IPaged<IAiAlert>;

export interface IAiAlertSettingsRequest {
  blockedThreshold: number;
  errorsThreshold: number;
  errorsPercent: number;
  burstWritesThreshold: number;
  chatSpamThreshold: number;
  windowMinutes: number;
  cooldownMinutes: number;
}

export interface IAiAlertSettings extends IAiAlertSettingsRequest {
  isDefault: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
  defaults: IAiAlertSettingsRequest;
  ranges: Record<keyof IAiAlertSettingsRequest, { min: number; max: number }>;
  intervalMinutes: number;
}
