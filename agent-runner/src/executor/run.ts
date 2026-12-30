import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { log, redact } from '../log';
import { EXIT_DRAIN_SEC, RESULT_LINGER_SEC } from '../policy';
import { adapters } from './adapters';
import { killTree } from './kill';
import type { Adapter, ExecContext, ExecResult } from './types';

export { adapters, type ExecutorKind, isExecutorKind } from './adapters';

export interface RunOutcome extends ExecResult {
  exitCode: number | null;
  timedOut: boolean;
  durationSec: number;
}

const DEFAULT_WAITS = { drainMs: EXIT_DRAIN_SEC * 1000, lingerMs: RESULT_LINGER_SEC * 1000 };

export function runExecutor(
  ctx: ExecContext,
  env: Record<string, string>,
  signal?: AbortSignal,
  waits = DEFAULT_WAITS,
): Promise<RunOutcome> {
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
    let lingerTimer: ReturnType<typeof setTimeout> | undefined;
    let drainTimer: ReturnType<typeof setTimeout> | undefined;
    let lingered = false;
    const killGroup = () => {
      const pid = child.pid;
      if (!pid) return;
      killTree(pid, 'SIGTERM');
      killTimer = setTimeout(() => killTree(pid, 'SIGKILL'), 10_000);
    };
    const warn = (message: string) => {
      logFile.write(`[runner] ${message}\n`);
      log('warn', message, { dir: ctx.jobDir });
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
      clearTimeout(lingerTimer);
      if (adapter.isFinal?.(line) && child.exitCode === null) {
        lingerTimer = setTimeout(() => {
          lingered = true;
          warn('CLI đã trả kết quả cuối nhưng không thoát — dừng cây tiến trình');
          killGroup();
        }, waits.lingerMs);
      }
      if (ctx.onActivity && adapter.activity) for (const a of adapter.activity(line, ctx.cwd)) ctx.onActivity(a);
      if (extract) {
        try {
          for (const e of extract(line)) ctx.onEvent!(e);
        } catch {}
      }
    });
    child.stderr!.on('data', (d: Buffer) => logFile.write('[stderr] ' + redact(d.toString())));
    child.on('exit', () => {
      clearTimeout(lingerTimer);
      drainTimer = setTimeout(() => {
        warn('CLI đã thoát nhưng tiến trình con còn giữ stdout / stderr — đóng phiên');
        if (child.pid) killTree(child.pid, 'SIGKILL');
        child.stdout!.destroy();
        child.stderr!.destroy();
      }, waits.drainMs);
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      logFile.end();
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      clearTimeout(killTimer);
      clearTimeout(lingerTimer);
      clearTimeout(drainTimer);
      adapter.finish?.(tail, r, env.HOME);
      if (!r.model && ctx.exec.model) {
        r.model = ctx.exec.model;
        r.modelFromConfig = true;
      }
      logFile.end();
      resolveRun({
        ...r,
        exitCode: lingered && !timedOut ? 0 : code,
        timedOut,
        durationSec: Math.round((Date.now() - started) / 1000),
      });
    });
  });
}
