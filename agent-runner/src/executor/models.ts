import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute } from 'node:path';
import { sh } from '../workspace';
import { adapters, type ExecutorKind } from './run';
import type { ModelOption } from './types';

const LIST_TIMEOUT_MS = 30_000;

export interface ModelList {
  models: ModelOption[];
  error?: string;
}

export function failureLine(output: string): string | undefined {
  const lines = Bun.stripANSI(output)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return (lines.find((l) => /error|not authenticated|unauthorized/i.test(l)) ?? lines[0])?.slice(0, 240);
}

export async function listModels(kind: ExecutorKind, bin: string, env: Record<string, string>): Promise<ModelList> {
  const catalog = adapters[kind].models;
  if (catalog?.fixed) return { models: catalog.fixed };
  if (!catalog?.args || !catalog.parse) return { models: [], error: `adapter ${kind} không liệt kê được model` };
  if (!bin || !isAbsolute(bin) || !existsSync(bin)) return { models: [], error: `không thấy file chạy ${bin}` };
  try {
    const run = await sh([bin, ...catalog.args], tmpdir(), env, LIST_TIMEOUT_MS);
    const models = catalog.parse(run.out);
    if (models.length) return { models };
    return { models, error: failureLine(run.err || run.out) || `CLI không trả model nào (mã thoát ${run.code})` };
  } catch (e) {
    return { models: [], error: e instanceof Error ? e.message : String(e) };
  }
}
