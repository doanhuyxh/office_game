import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { redact } from '../log';
import { adapters } from './adapters';
import { killTree } from './kill';
import type { Adapter, ExecContext, ExecResult } from './types';

export { adapters, type ExecutorKind, isExecutorKind } from './adapters';

export interface RunOutcome extends ExecResult {
  exitCode: number | null;
  timedOut: boolean;
  durationSec: number;
}

export function runExecutor(ctx: ExecContext, env: Record<string, string>, signal?: AbortSignal): Promise<RunOutcome> {
  const adapter: Adapter = adapters[ctx.exec.kind];
  const cmd = adapter.command(ctx);
  const started = Date.now();
  const r: ExecResult = {};
  const logFile = createWriteStream(join(ctx.jobDir, 'output.log'));
  let tail = '';
  const extract = ctx.onEvent ? adapter.events?.(ctx.cwd) : undefined;
  return new Promise((resolveRun, reject) => {
    const child = spawn(cmd.bin, cmd.args, { cwd: ctx.cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let timedOut = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const killGroup = () => {
      const pid = child.pid;
      if (!pid) return;
      killTree(pid, 'SIGTERM');
      killTimer = setTimeout(() => killTree(pid, 'SIGKILL'), 10_000);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup();
    }, ctx.exec.timeoutMin * 60_000);
    if (signal?.aborted) killGroup();
    else signal?.addEventListener('abort', killGroup, { once: true });
    createInterface({ input: child.stdout! }).on('line', (line) => {
      logFile.write(redact(line) + '\n');
      tail = (tail + line + '\n').slice(-4000);
      adapter.parseLine(line, r);
      if (ctx.onActivity && adapter.activity) for (const a of adapter.activity(line, ctx.cwd)) ctx.onActivity(a);
      if (extract) {
        try {
          for (const e of extract(line)) ctx.onEvent!(e);
        } catch {}
      }
    });
    child.stderr!.on('data', (d: Buffer) => logFile.write('[stderr] ' + redact(d.toString())));
    child.on('error', (e) => {
      clearTimeout(timer);
      logFile.end();
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      adapter.finish?.(tail, r, env.HOME);
      if (!r.model && ctx.exec.model) {
        r.model = ctx.exec.model;
        r.modelFromConfig = true;
      }
      logFile.end();
      resolveRun({ ...r, exitCode: code, timedOut, durationSec: Math.round((Date.now() - started) / 1000) });
    });
  });
}
