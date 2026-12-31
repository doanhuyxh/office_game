import type { ExecutorConfig } from '../config';
import type { ActivityEvent } from './events';

export interface ExecContext {
  cwd: string;
  jobDir: string;
  promptFile: string;
  prompt: string;
  mcpConfigFile: string;
  resumeSessionId?: string;
  exec: ExecutorConfig;
  noBuiltinTools?: boolean;
  systemPrompt?: string;
  pluginDirs?: string[];
  onActivity?: (message: string) => void;
  onEvent?: (event: ActivityEvent) => void;
}

export interface Command {
  bin: string;
  args: string[];
}

export interface ModelUse {
  costUsd?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

export interface ExecResult {
  sessionId?: string;
  model?: string;
  modelFromConfig?: boolean;
  modelUsage?: Record<string, ModelUse>;
  costUsd?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  turns?: number;
  summary?: string;
  isError?: boolean;
  errorKind?: string;
  retryAt?: string;
}

export interface ModelOption {
  id: string;
  label?: string;
}

export interface ModelCatalog {
  args?: string[];
  parse?(stdout: string): ModelOption[];
  fixed?: ModelOption[];
}

export interface Adapter {
  kind: string;
  caps: {
    resume: boolean;
    toolRestriction: boolean;
    plugins?: boolean;
  };
  configProblems?(exec: ExecutorConfig): string[];
  homeWarnings?(exec: ExecutorConfig, home: string): string[];
  transcriptFile?(home: string, cwd: string, sessionId: string): string;
  sessionPaths?(home: string, cwd: string, sessionId: string): string[];
  cwdPaths?(home: string, cwd: string): string[];
  command(ctx: ExecContext): Command;
  parseLine(line: string, r: ExecResult): void;
  isFinal?(line: string): boolean;
  activity?(line: string, cwd: string): string[];
  events?(cwd: string): (line: string) => ActivityEvent[];
  probe?(exec: ExecutorConfig): Command;
  models?: ModelCatalog;
  hasSession?(home: string, cwd: string, sessionId: string): boolean;
  parseProbe?(stdout: string, stderr?: string): ProbeResult;
  finish?(stdoutTail: string, r: ExecResult, home?: string): void;
}

export interface ProbeResult {
  model?: string;
  error?: string;
  invalidModel?: boolean;
}
