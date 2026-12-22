import type { Adapter } from '../types';
import { antigravityAdapter } from './antigravity';
import { claudeAdapter } from './claude';
import { codexAdapter } from './codex';
import { cursorAdapter } from './cursor';
import { customAdapter } from './custom';

export const adapters = {
  claude: claudeAdapter,
  codex: codexAdapter,
  antigravity: antigravityAdapter,
  cursor: cursorAdapter,
  custom: customAdapter,
} satisfies Record<string, Adapter>;
export type ExecutorKind = keyof typeof adapters;
export const isExecutorKind = (v: unknown): v is ExecutorKind => typeof v === 'string' && Object.hasOwn(adapters, v);
