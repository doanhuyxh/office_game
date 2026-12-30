import { describe, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runExecutor } from '../src/executor/run';

const RESULT = JSON.stringify({ type: 'result', subtype: 'success', result: 'xong', session_id: 's1' });
const WAITS = { drainMs: 300, lingerMs: 600 };

async function run(script: string, waits = WAITS) {
  const dir = mkdtempSync(join(tmpdir(), 'runner-linger-'));
  try {
    const bin = join(dir, 'fake-claude');
    writeFileSync(bin, `#!${process.execPath}\n${script}\n`);
    chmodSync(bin, 0o755);
    const exec = { kind: 'claude', bin, extraArgs: [], timeoutMin: 1 } as any;
    const ctx = {
      cwd: dir,
      jobDir: dir,
      promptFile: join(dir, 'p.md'),
      prompt: 'P',
      mcpConfigFile: join(dir, 'mcp.json'),
      exec,
    };
    const out = await runExecutor(ctx, { PATH: process.env.PATH! }, undefined, waits);
    await Bun.sleep(50);
    return { ...out, log: readFileSync(join(dir, 'output.log'), 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const say = (line: string) => `process.stdout.write(${JSON.stringify(`${line}\n`)});`;
const orphan = (detached: boolean) =>
  `require('node:child_process').spawn('sleep', ['8'], { stdio: 'inherit', detached: ${detached} }).unref();`;

describe.skipIf(process.platform === 'win32')('phiên không treo vì tiến trình còn sót', () => {
  for (const detached of [false, true]) {
    const where = detached ? 'ngoài nhóm tiến trình' : 'cùng nhóm tiến trình';
    test(`CLI đã thoát, tiến trình con ${where} còn giữ stdout → phiên vẫn kết thúc`, async () => {
      const out = await run(say(RESULT) + orphan(detached));
      expect(out.exitCode).toBe(0);
      expect(out.summary).toBe('xong');
      expect(out.durationSec).toBeLessThan(4);
    });
  }

  test('đã có kết quả cuối mà CLI không thoát → dừng CLI, phiên vẫn tính là thành công', async () => {
    const out = await run(`${say(RESULT)}setTimeout(() => {}, 8000);`);
    expect(out.exitCode).toBe(0);
    expect(out.timedOut).toBe(false);
    expect(out.summary).toBe('xong');
    expect(out.durationSec).toBeLessThan(4);
    expect(out.log).toContain('[runner]');
  });

  test('còn output sau kết quả → chưa phải kết quả cuối, không dừng CLI', async () => {
    const out = await run(
      `${say(RESULT)}setTimeout(() => { ${say('{"type":"system"}')} }, 100);
setTimeout(() => { ${say(RESULT.replace('xong', 'xong hẳn'))} process.exit(0); }, 1200);`,
    );
    expect(out.summary).toBe('xong hẳn');
    expect(out.log).not.toContain('[runner]');
  });
});
