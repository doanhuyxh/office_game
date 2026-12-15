// Dừng phiên CLI (kể cả Windows) và job kết thúc sau khi runner đã đóng DB để khởi động lại
import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseConfig } from '../src/config';
import { RunnerStopped } from '../src/core/session';
import { killTree } from '../src/executor/kill';
import { Runner } from '../src/runner';
import { Store } from '../src/store';
import { baseRaw } from './fixtures/config';

test('Windows: dừng cả cây tiến trình bằng taskkill', () => {
  const calls: string[][] = [];
  killTree(1234, 'SIGTERM', 'win32', (cmd, args) => calls.push([cmd, ...args]));
  expect(calls).toEqual([['taskkill', '/PID', '1234', '/T', '/F']]);
});

for (const closed of [true, false]) {
  test(`phiên dừng ${closed ? 'sau khi DB đã đóng → không lỗi, không đụng thư mục job' : 'khi DB còn mở → job về hàng đợi'}`, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'runner-stop-'));
    const path = join(dir, 'runner.db');
    const store = new Store(path);
    try {
      const config = { ...parseConfig(baseRaw()), dataDir: dir };
      const runner = new Runner(config, store);
      const agent = [...runner.agents.keys()][0]!;
      store.enqueue(agent, 'k1', 'TEST-1', 'p1', 'task');
      const job = store.claimNext(1, [agent])!;
      const prompt = join(dir, 'jobs', String(job.id), 'prompt.md');
      mkdirSync(join(prompt, '..'), { recursive: true });
      writeFileSync(prompt, 'x');
      const handler = {
        runsDuringMeeting: true,
        run: async () => {
          if (closed) store.close();
          throw new RunnerStopped();
        },
      };
      (runner as unknown as { handlerOf: () => unknown }).handlerOf = () => handler;
      await runner.process(job);
      expect(runner.runningCount).toBe(0);
      expect(existsSync(prompt)).toBe(closed);
      const after = closed ? new Store(path) : store;
      expect(after.getJob(job.id)?.status).toBe(closed ? 'running' : 'queued');
      if (closed) {
        expect(after.recoverRunning()).toBe(1);
        after.close();
      }
    } finally {
      if (!store.closed) store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
