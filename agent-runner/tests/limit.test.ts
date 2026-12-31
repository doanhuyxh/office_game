import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseConfig } from '../src/config';
import type { AgentState } from '../src/core/agent';
import { LIMIT_HOLD_REASON, LIMIT_RETRY_REASON, limitedUntil, pauseAgent } from '../src/core/limit';
import { Sessions } from '../src/core/session';
import { claudeAdapter } from '../src/executor/adapters/claude';
import { codexAdapter } from '../src/executor/adapters/codex';
import { customAdapter } from '../src/executor/adapters/custom';
import { USAGE_LIMIT, usageLimit } from '../src/executor/limit';
import type { RunOutcome } from '../src/executor/run';
import type { ExecResult } from '../src/executor/types';
import { presenceFailure, resultComment } from '../src/jobs/task';
import { Runner } from '../src/runner';
import { Store } from '../src/store';
import { baseRaw } from './fixtures/config';

const CODEX_LIMIT =
  'You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/settings/usage to purchase more credits or try again at 4:33 PM.';

const local = (h: number, m: number, day = 31) => new Date(2026, 11, day, h, m, 0, 0);

test('usageLimit: đọc giờ mở lại theo giờ máy runner; đã qua giờ đó → hôm sau', () => {
  expect(usageLimit(CODEX_LIMIT, local(14, 26))?.retryAt).toEqual(local(16, 33));
  expect(usageLimit(CODEX_LIMIT, local(17, 0))?.retryAt).toEqual(new Date(2027, 0, 1, 16, 33));
  expect(usageLimit('You’ve hit your limit · resets 4pm (Asia/Saigon)', local(14, 0))?.retryAt).toEqual(local(16, 0));
  expect(usageLimit('5-hour limit reached ∙ resets 12:30am', local(23, 0))?.retryAt).toEqual(
    new Date(2027, 0, 1, 0, 30),
  );
  expect(usageLimit('Claude AI usage limit reached|1798709580')?.retryAt).toEqual(new Date(1798709580_000));
});

test('usageLimit: hết hạn mức không kèm giờ → không có retryAt; lỗi khác → không phải hết hạn mức', () => {
  expect(usageLimit('Credit balance is too low')).toEqual({});
  expect(usageLimit('You’ve hit your usage limit. Try again at Jan 5th, 2027 4:33 PM.')).toEqual({});
  expect(usageLimit('stream disconnected before completion')).toBeUndefined();
  expect(usageLimit(undefined)).toBeUndefined();
});

test('codex: turn.failed vì hết hạn mức → usage_limit + giờ mở lại; turn.failed khác giữ turn_failed', () => {
  const r: ExecResult = {};
  codexAdapter.parseLine(JSON.stringify({ type: 'error', message: CODEX_LIMIT }), r);
  expect(r.isError).toBeUndefined();
  codexAdapter.parseLine(JSON.stringify({ type: 'turn.failed', error: { message: CODEX_LIMIT } }), r);
  expect(r.isError).toBe(true);
  expect(r.errorKind).toBe(USAGE_LIMIT);
  expect(r.summary).toBe(CODEX_LIMIT);
  expect(new Date(r.retryAt!).getHours()).toBe(16);
  expect(new Date(r.retryAt!).getMinutes()).toBe(33);

  const other: ExecResult = {};
  codexAdapter.parseLine(JSON.stringify({ type: 'turn.failed', error: { message: 'stream error' } }), other);
  expect(other.errorKind).toBe('turn_failed');
  expect(other.retryAt).toBeUndefined();
});

test('claude: 429 hoặc thông báo giới hạn → usage_limit; 404 model sai giữ nguyên', () => {
  const result = (extra: Record<string, unknown>) => {
    const r: ExecResult = {};
    claudeAdapter.parseLine(JSON.stringify({ type: 'result', subtype: 'success', is_error: true, ...extra }), r);
    return r;
  };
  expect(result({ api_error_status: 429, result: 'API Error: 429' }).errorKind).toBe(USAGE_LIMIT);
  const told = result({ result: 'Claude AI usage limit reached|1798709580' });
  expect(told.errorKind).toBe(USAGE_LIMIT);
  expect(told.retryAt).toBe(new Date(1798709580_000).toISOString());
  const wrongModel = result({ api_error_status: 404, terminal_reason: 'api_error', result: 'selected model' });
  expect(wrongModel.errorKind).toBe('api_error 404');
});

test('custom: is_error kèm thông báo hết hạn mức → usage_limit', () => {
  const r: ExecResult = {};
  customAdapter.parseLine(JSON.stringify({ is_error: true, summary: CODEX_LIMIT }), r);
  expect(r.errorKind).toBe(USAGE_LIMIT);
  const ok: ExecResult = {};
  customAdapter.parseLine(JSON.stringify({ is_error: false, summary: 'đã xem usage limit trong tài liệu' }), ok);
  expect(ok.errorKind).toBeUndefined();
});

test('pauseAgent: có giờ mở lại → cộng 60 giây; không có → lùi dần 15 / 30 / 60 phút', () => {
  const now = Date.parse('2026-12-31T07:26:00Z');
  const s: Pick<AgentState, 'limit'> = {};
  expect(pauseAgent(s, '2026-12-31T09:33:00Z', now).toISOString()).toBe('2026-12-31T09:34:00.000Z');
  expect(limitedUntil(s, now)).toBe(Date.parse('2026-12-31T09:34:00Z'));
  expect(limitedUntil(s, Date.parse('2026-12-31T09:35:00Z'))).toBeUndefined();

  const blind: Pick<AgentState, 'limit'> = {};
  const minutes = () => (pauseAgent(blind, undefined, now).getTime() - now) / 60_000;
  expect([minutes(), minutes(), minutes(), minutes()]).toEqual([15, 30, 60, 60]);
  expect(pauseAgent({}, '2026-12-31T07:00:00Z', now).getTime() - now).toBe(15 * 60_000);
});

const limitedOut = (retryAt: string): RunOutcome => ({
  exitCode: 1,
  timedOut: false,
  durationSec: 120,
  isError: true,
  errorKind: USAGE_LIMIT,
  summary: CODEX_LIMIT,
  retryAt,
  inputTokens: 1000,
  outputTokens: 10,
});

test('bình luận + văn phòng 3D: ghi HẾT HẠN MỨC AI kèm giờ chạy lại và lỗi thật của CLI', () => {
  const out = limitedOut(local(16, 34).toISOString());
  const c = resultComment({ agent: 'NV011' }, out, undefined, '', false);
  expect(c).toContain('HẾT HẠN MỨC AI, runner tự chạy lại sau 16:34 31/12');
  expect(c).toContain('- Lỗi CLI: You’ve hit your usage limit.');
  expect(presenceFailure(out)).toBe('Hết hạn mức AI');
  const plain = resultComment(
    { agent: 'NV011' },
    { ...out, errorKind: 'turn_failed', summary: 'stream error' },
    undefined,
    '',
    false,
  );
  expect(plain).toContain('phiên lỗi');
  expect(plain).toContain('- Lỗi CLI: stream error');
});

function harness() {
  const dir = mkdtempSync(join(tmpdir(), 'runner-limit-'));
  const store = new Store(join(dir, 'runner.db'));
  const config = { ...parseConfig(baseRaw()), dataDir: dir };
  const runner = new Runner(config, store);
  const s = [...runner.agents.values()][0]!;
  const quiet = { ...s, usage: { flush: async () => {} }, transcripts: undefined } as unknown as AgentState;
  const close = () => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  };
  return {
    store,
    runner,
    s,
    quiet,
    agent: s.cfg.employeeCode,
    sessions: new Sessions(config, store, runner.git),
    close,
  };
}

test('phiên hết hạn mức → job failed ghi lý do, xếp job mới cùng việc chờ tới giờ mở lại; lượt họp không xếp lại', () => {
  const h = harness();
  try {
    const until = new Date(Date.now() + 3600_000).toISOString();
    h.store.enqueue(h.agent, 'k1', 'TEST-354', 'p1', 'follow');
    const job = h.store.claimNext(1, [h.agent])!;
    expect(h.sessions.finish(h.quiet, job, limitedOut(until))).toBe(false);
    const done = h.store.getJob(job.id)!;
    expect(done.status).toBe('failed');
    expect(done.reason).toStartWith('hết hạn mức AI — chạy lại sau ');
    const queued = h.store.listJobs({ status: 'queued', limit: 10 }).jobs;
    expect(queued.length).toBe(1);
    expect(queued[0]).toMatchObject({ key: 'k1', label: 'TEST-354', kind: 'follow', reason: LIMIT_RETRY_REASON });
    expect(queued[0]!.not_before).toBe(until);
    expect(h.store.claimNext(1, [h.agent])).toBeNull();

    h.store.enqueue(h.agent, 'm1', 'meeting:1', '', 'meeting');
    const meeting = h.store.claimNext(1, [h.agent])!;
    h.sessions.finish(h.quiet, meeting, limitedOut(until), { retry: false });
    expect(h.store.listJobs({ status: 'queued', limit: 10 }).jobs.length).toBe(1);
  } finally {
    h.close();
  }
});

test('agent đang tạm nghỉ → job khác bị hoãn, không chạy CLI; bỏ tạm nghỉ → chạy lại ngay', async () => {
  const h = harness();
  try {
    let ran = 0;
    const handler = { run: async () => void ran++ };
    (h.runner as unknown as { handlerOf: () => unknown }).handlerOf = () => handler;
    h.s.limit = { until: Date.now() + 3600_000, hits: 1 };
    h.store.enqueue(h.agent, 'k2', 'TEST-355', 'p1', 'task');
    const job = h.store.claimNext(1, [h.agent])!;
    await h.runner.process(job);
    expect(ran).toBe(0);
    const held = h.store.getJob(job.id)!;
    expect(held.status).toBe('queued');
    expect(held.reason).toBe(LIMIT_HOLD_REASON);
    expect(held.not_before).toBe(new Date(h.s.limit.until).toISOString());
    expect(h.store.claimNext(1, [h.agent])).toBeNull();

    expect(h.runner.liftLimit(h.s)).toBe(1);
    expect(h.s.limit).toBeUndefined();
    const again = h.store.claimNext(1, [h.agent])!;
    expect(again.id).toBe(job.id);
    h.store.requeue(again.id, 'thử');
  } finally {
    h.close();
  }
});
