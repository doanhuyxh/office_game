import type { RunnerConfig } from '../config';
import type { Runner } from '../runner';
import type { Store } from '../store';

export interface CliFlags {
  agent?: string;
  task?: string;
  days?: string;
  since?: string;
  telegram: boolean;
  modelCheck: boolean;
  catchUp: boolean;
  dryRun: boolean;
  ui: boolean;
  port?: string;
}

export interface CliContext {
  config: RunnerConfig;
  store: Store;
  runner: Runner;
  flags: CliFlags;
  args: string[];
  configPath: string;
}

export type Command = (ctx: CliContext) => Promise<number>;
