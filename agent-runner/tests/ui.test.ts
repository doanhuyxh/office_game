// Giao diện web cục bộ (TEST-296): sửa agents.yaml, API (bảo vệ Host / header, không lộ token), truy vấn Store, luồng trực tiếp.
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigError, parseConfig } from '../src/config';
import { LiveFeed } from '../src/core/live';
import { addLogSink, log, registerSecret } from '../src/log';
import { Runner } from '../src/runner';
import { Store } from '../src/store';
import {
  agentView,
  deleteProject,
  patchRunner,
  readRaw,
  saveRaw,
  upsertAgent,
  upsertProject,
  validate,
} from '../src/ui/config-file';
import { UiServer } from '../src/ui/server';
import { vnDayStart } from '../src/ui/views';
import { baseRaw, TG } from './fixtures/config';

const PORT = 7499;
const HOST = `127.0.0.1:${PORT}`;
const TOKEN = 'ohk_abcdefgh12345678';

let dir: string;
let path: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'runner-ui-'));
  path = join(dir, 'agents.yaml');
  writeFileSync(path, `# chú thích\n${Bun.YAML.stringify(baseRaw(), null, 2)}`, { mode: 0o600 });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const agentInput = (over: Record<string, unknown> = {}) => ({
  employeeCode: 'NV120',
  telegramBot: 'Agent_Dev01_Bot',
  workspace: { mode: 'worktree' },
  executor: { kind: 'claude', bin: '/usr/local/bin/claude', model: 'claude-opus-5-5' },
  ...over,
});

describe('sửa agents.yaml', () => {
  test('sửa agent: token bỏ trống = giữ, có giá trị = thay; khoá lạ giữ nguyên', () => {
    const raw = readRaw(path);
    raw.agents[0].executor.extra_args = ['--x'];
    const kept = upsertAgent(raw, 'NV120', agentInput());
    expect(kept.agents[0].token).toBe(TOKEN);
    expect(kept.agents[0].telegram_token).toBe(TG);
    expect(kept.agents[0].executor.model).toBe('claude-opus-5-5');
    expect(kept.agents[0].executor.extra_args).toEqual(['--x']);
    expect(kept.agents[0].projects).toHaveLength(1);
    const replaced = upsertAgent(raw, 'NV120', agentInput({ token: 'ohk_newnewnew12345678' }));
    expect(replaced.agents[0].token).toBe('ohk_newnewnew12345678');
    expect(raw.agents[0].executor.model).toBe('claude-sonnet-5-5'); // bản gốc không bị đổi
  });

  test('thêm agent có repo cần dự án đầu tiên; mode none không cần', () => {
    const raw = readRaw(path);
    const noProject = upsertAgent(
      raw,
      null,
      agentInput({
        employeeCode: 'nv121',
        telegramBot: 'agent_dev02_bot',
        telegramToken: TG.replace('1', '2'),
        token: TOKEN,
      }),
    );
    expect(validate(noProject).problems.join('\n')).toContain('projects');
    const withProject = upsertAgent(
      raw,
      null,
      agentInput({
        employeeCode: 'nv121',
        telegramBot: 'agent_dev02_bot',
        telegramToken: TG.replace('1', '2'),
        token: TOKEN,
        firstProject: { project: 'shop', repo: '/srv/agents/NV121/shop' },
      }),
    );
    expect(validate(withProject).problems).toEqual([]);
    expect(withProject.agents[1].projects).toEqual([{ project: 'SHOP', repo: '/srv/agents/NV121/shop' }]);
    const none = upsertAgent(
      raw,
      null,
      agentInput({
        employeeCode: 'NV130',
        telegramBot: 'agent_ba_bot',
        telegramToken: TG.replace('1', '3'),
        token: TOKEN,
        workspace: { mode: 'none' },
      }),
    );
    expect(validate(none).problems).toEqual([]);
  });

  test('dự án: một repo ↔ nhiều repo, mode theo agent, xoá', () => {
    const raw = readRaw(path);
    const multi = upsertProject(raw, 'NV120', 'TEST', {
      project: 'TEST',
      multi: true,
      repos: [
        { name: 'be', path: '/srv/agents/NV120/test/be' },
        { name: 'fe', path: '/srv/agents/NV120/test/fe' },
      ],
      baseBranch: 'developer',
      mode: 'in_place',
    });
    const p = multi.agents[0].projects[0];
    expect(p.repo).toBeUndefined();
    expect(p.repos).toHaveLength(2);
    expect(p.workspace).toEqual({ mode: 'in_place' });
    expect(validate(multi).problems).toEqual([]);
    const back = upsertProject(multi, 'NV120', 'TEST', {
      project: 'TEST',
      multi: false,
      repos: [{ name: '', path: '/srv/agents/NV120/office_game' }],
      mode: '',
    });
    expect(back.agents[0].projects[0]).toEqual({ project: 'TEST', repo: '/srv/agents/NV120/office_game' });
    expect(validate(deleteProject(back, 'NV120', 'TEST')).problems.join('\n')).toContain('projects');
  });

  test('runner: giá trị mặc định thì bỏ khoá; sai thì báo lỗi', () => {
    const raw = patchRunner(readRaw(path), {
      maxParallel: 3,
      activityStream: false,
      startupCatchup: true,
      logFormat: 'auto',
      mcpCodeMode: ['chat'],
      cleanup: { enabled: true, afterDoneHours: 12, staleDays: 30, logsKeepDays: 14 },
    });
    expect(raw.runner).toMatchObject({ max_parallel: 3, activity_stream: false, mcp_codemode: ['chat'] });
    expect(raw.runner.startup_catchup).toBeUndefined();
    expect(raw.runner.cleanup).toEqual({ after_done_hours: 12, stale_days: 30, logs_keep_days: 14 });
    expect(parseConfig(raw).maxParallel).toBe(3);
    expect(validate(patchRunner(raw, { maxParallel: 50 })).problems).toContain('runner.max_parallel từ 1 đến 10');
  });

  test('ghi: sao lưu bản cũ + chmod 600; không hợp lệ thì không ghi gì', () => {
    const before = readFileSync(path, 'utf8');
    expect(() => saveRaw(path, patchRunner(readRaw(path), { mcpUrl: 'ftp://x' }))).toThrow(ConfigError);
    expect(readFileSync(path, 'utf8')).toBe(before);
    expect(readdirSync(dir)).toEqual(['agents.yaml']);
    const { backup } = saveRaw(path, patchRunner(readRaw(path), { maxParallel: 4 }), new Date(2026, 11, 15, 9, 5, 7));
    expect(backup).toBe(`${path}.bak-20261215-090507`);
    expect(readFileSync(backup, 'utf8')).toBe(before);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(statSync(backup).mode & 0o777).toBe(0o600);
    expect(parseConfig(readRaw(path)).maxParallel).toBe(4);
  });

  test('xem agent: không có token', () => {
    const v = agentView(readRaw(path).agents[0]);
    expect(v).toMatchObject({ employeeCode: 'NV120', hasToken: true, hasTelegramToken: true });
    expect(JSON.stringify(v)).not.toContain(TOKEN);
    expect(JSON.stringify(v)).not.toContain(TG);
  });
});

describe('API', () => {
  const server = (mode: 'live' | 'config' = 'config') => {
    const config = parseConfig(readRaw(path));
    const store = new Store(':memory:');
    const runner = new Runner(config, store);
    return { ui: new UiServer({ config, store, runner, configPath: path, mode }, { port: PORT }), store, runner };
  };
  const req = (
    method: string,
    p: string,
    o: { body?: unknown; host?: string; header?: boolean; origin?: string } = {},
  ) =>
    new Request(`http://${HOST}${p}`, {
      method,
      headers: {
        host: o.host ?? HOST,
        ...(o.header === false ? {} : { 'x-runner-ui': '1' }),
        ...(o.origin ? { origin: o.origin } : {}),
        ...(o.body ? { 'content-type': 'application/json' } : {}),
      },
      body: o.body ? JSON.stringify(o.body) : undefined,
    });

  test('chặn Host lạ, request ghi thiếu header / Origin lạ', async () => {
    const { ui } = server();
    expect((await ui.handle(req('GET', '/api/state', { host: 'evil.example:7499' }))).status).toBe(403);
    expect((await ui.handle(req('POST', '/api/cleanup', { header: false, body: { dryRun: true } }))).status).toBe(403);
    const cross = req('POST', '/api/cleanup', { origin: 'http://evil.example', body: { dryRun: true } });
    expect((await ui.handle(cross)).status).toBe(403);
    expect((await ui.handle(req('GET', '/', { header: false }))).headers.get('content-type')).toContain('text/html');
  });

  test('cấu hình không lộ token; lưu qua API', async () => {
    const { ui } = server();
    const res = await ui.handle(req('GET', '/api/config'));
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain(TG);
    const bad = await ui.handle(req('PUT', '/api/config/runner', { body: { maxParallel: 99 } }));
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { problems: string[] }).problems).toContain('runner.max_parallel từ 1 đến 10');
    const ok = await ui.handle(req('PUT', '/api/config/runner', { body: { maxParallel: 3 } }));
    expect(ok.status).toBe(200);
    expect(parseConfig(readRaw(path)).maxParallel).toBe(3);
    const state = (await (await ui.handle(req('GET', '/api/state'))).json()) as { configChanged: boolean };
    expect(state.configChanged).toBe(true);
  });

  test('job: lọc, huỷ job đang chờ; dừng / chạy ngay cần runner đang chạy', async () => {
    const { ui, store } = server();
    const a = store.enqueue('NV120', 't1', 'TEST-1', 'p')!;
    store.enqueue('NV120', 'c1', 'chat:c1', '', 'chat');
    const list = (await (await ui.handle(req('GET', '/api/jobs?kind=task'))).json()) as { total: number };
    expect(list.total).toBe(1);
    expect((await ui.handle(req('POST', `/api/jobs/${a}/cancel`))).status).toBe(200);
    expect(store.getJob(a)!.status).toBe('skipped');
    expect((await ui.handle(req('POST', `/api/jobs/${a}/cancel`))).status).toBe(409);
    expect((await ui.handle(req('POST', `/api/jobs/${a}/stop`))).status).toBe(409);
    expect((await ui.handle(req('POST', '/api/run-now', { body: { agent: 'NV120', task: 'TEST-1' } }))).status).toBe(
      409,
    );
    expect((await ui.handle(req('GET', '/api/nope'))).status).toBe(404);
  });
});

describe('store + luồng trực tiếp', () => {
  test('listJobs tìm theo nhãn (ký tự % _ là chữ thường), đếm, chi phí theo ngày giờ VN', () => {
    const s = new Store(':memory:');
    const a = s.enqueue('NV1', 't1', 'TEST-1', 'p')!;
    s.enqueue('NV1', 't2', 'SHOP_2', 'p');
    s.enqueue('NV2', 't3', 'TEST-3', 'p', 'follow');
    expect(s.listJobs({ q: 'test' }).total).toBe(2);
    expect(s.listJobs({ q: '_' }).total).toBe(1);
    expect(s.listJobs({ q: '%' }).total).toBe(0);
    expect(s.listJobs({ kind: 'follow' }).jobs[0]!.agent).toBe('NV2');
    s.claimNext(2, ['NV1']);
    s.finish(a, 'done', { cost_usd: 0.5 });
    s.db.run(`UPDATE jobs SET finished_at = '2026-12-14T18:30:00.000Z' WHERE id = ?`, [a]); // 01:30 ngày 15 giờ VN
    expect(s.dailyCosts('2026-01-01', 420)).toEqual([{ day: '2026-12-15', agent: 'NV1', cost: 0.5, jobs: 1 }]);
    expect(s.jobCounts('2026-12-14T17:00:00.000Z')).toEqual({ queued: 2, running: 0, doneSince: 1 });
  });

  test('nửa đêm giờ VN', () => {
    expect(vnDayStart(1, Date.parse('2026-12-15T02:00:00Z'))).toBe('2026-12-14T17:00:00.000Z');
    expect(vnDayStart(7, Date.parse('2026-12-14T18:00:00Z'))).toBe('2026-12-08T17:00:00.000Z');
  });

  test('log runner vào luồng trực tiếp: che bí mật, giữ vòng đệm', () => {
    const feed = new LiveFeed();
    const seen: string[] = [];
    feed.subscribe((i) => seen.push(i.type));
    registerSecret('super-secret-value-1234');
    const off = addLogSink((level, msg, fields) => feed.log(level, msg, fields));
    log('info', 'thử super-secret-value-1234', { agent: 'NV1', token: 'ohk_abcdefghijklmnop' });
    off();
    log('info', 'không vào luồng');
    expect(feed.logs).toHaveLength(1);
    expect(feed.logs[0]!.msg).toBe('thử ***');
    expect(feed.logs[0]!.agent).toBe('NV1');
    expect(feed.logs[0]!.detail).not.toContain('ohk_abcdefghijklmnop');
    feed.event('NV1', 3, 'TEST-1', { id: 'session', kind: 'session_start' });
    expect(feed.eventsOf(3)).toHaveLength(1);
    expect(seen).toEqual(['log', 'event']);
  });
});
