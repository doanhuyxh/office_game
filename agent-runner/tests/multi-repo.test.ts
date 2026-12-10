// Dự án nhiều repo (BE / FE / APP — TEST-268..271): cấu hình `repos`, doctor từng repo, mode worktree / in_place, theo dõi, dọn dẹp.
// Test tích hợp KHÔNG cần mạng: MCP giả (Bun.serve) + CLI agent giả (script sh, adapter custom) + mỗi repo một origin bare tạm.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseConfig, type RunnerConfig } from '../src/config';
import { formatFinding } from '../src/doctor/finding';
import { Runner } from '../src/runner';
import { Store } from '../src/store';
import { sh } from '../src/workspace';

const TOKEN = 'ohk_multirepo_secret_123456',
  TG = '123456789:AAH-multi-repo-token-abcdefghijklmn';
const root = mkdtempSync(join(tmpdir(), 'runner-multi-'));
const pid = (n: number) => `01a1cb11-4644-716a-bf4d-${String(n).padStart(12, '0')}`;
/** Dự án trên OfficeHub giả theo mã. */
const hubProjects: Record<string, string> = { SHOP: pid(1), BROKEN: pid(2), LOCAL: pid(3), ONE: pid(4) };
/** Việc trên OfficeHub giả theo id (kết quả get_task). */
const tasks: Record<string, any> = {};
const comments: { task: string; content: string }[] = [];
const servers: { stop: () => void }[] = [];
let mcpUrl = '';
let fakeCli = '';

const run = async (cmd: string[], cwd: string) => {
  const r = await sh(cmd, cwd, {
    ...process.env,
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
  } as any);
  if (r.code !== 0) throw new Error(`${cmd.join(' ')}: ${r.err}`);
  return r.out;
};

/** Origin bare + bản clone của agent tại `clone` (có danh tính git); trả đường dẫn origin. */
async function makeRepo(name: string, clone: string, branches: string[] = ['main']) {
  const origin = join(root, 'origins', `${name}-${Math.random().toString(36).slice(2, 8)}.git`),
    seed = join(root, 'seeds', `${name}-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(join(root, 'origins'), { recursive: true });
  mkdirSync(seed, { recursive: true });
  await run(['git', 'init', '--bare', '-b', 'main', origin], root);
  await run(['git', 'init', '-b', 'main', seed], root);
  writeFileSync(join(seed, 'AGENTS.md'), `# luật của ${name}\n`);
  writeFileSync(join(seed, `${name}.txt`), `${name}\n`);
  await run(['git', 'add', '.'], seed);
  await run(['git', 'commit', '-m', `init ${name}`], seed);
  await run(['git', 'remote', 'add', 'origin', origin], seed);
  for (const b of branches) {
    if (b !== 'main') await run(['git', 'branch', b], seed);
    await run(['git', 'push', 'origin', b], seed);
  }
  await run(['git', 'clone', origin, clone], root);
  await run(['git', 'config', 'user.name', 'Chu Du An'], clone);
  await run(['git', 'config', 'user.email', 'owner@example.vn'], clone);
  return origin;
}

/** Runner riêng cho một test (data_dir / worktrees_dir riêng), agent NV120 với `projects` cho trước. */
function makeRunner(
  name: string,
  projects: unknown[],
  cleanup?: Record<string, unknown>,
): { runner: Runner; store: Store; config: RunnerConfig } {
  const config = parseConfig({
    git: { executable: Bun.which('git')! },
    officehub: { mcp_url: mcpUrl },
    telegram: { api_url: 'http://localhost:1', group_chat_id: '-1001234567890' },
    runner: {
      data_dir: join(root, `data-${name}`),
      worktrees_dir: join(root, `worktrees-${name}`),
      max_parallel: 1,
      activity_stream: false,
      ...(cleanup ? { cleanup } : {}),
    },
    agents: [
      {
        employee_code: 'NV120',
        telegram_bot: '@agent_dev01_bot',
        telegram_token: TG,
        token: TOKEN,
        projects,
        executor: {
          kind: 'custom',
          bin: fakeCli,
          home: join(root, 'home'),
          timeout_min: 1,
          args: ['run', '--cwd', '{cwd}', '--prompt', '{prompt_file}'],
          output: { format: 'json' },
        },
      },
    ],
  });
  mkdirSync(config.dataDir, { recursive: true });
  const store = new Store(join(config.dataDir, 'runner.db'));
  return { runner: new Runner(config, store), store, config };
}

beforeAll(() => {
  const mcp = Bun.serve({
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path !== '/mcp') return new Response(null, { status: 204 });
      const m = (await req.json()) as any;
      const reply = (result: unknown) => Response.json({ jsonrpc: '2.0', id: m.id, result });
      if (m.method === 'initialize') return reply({ protocolVersion: '2025-06-18', capabilities: {} });
      const { name, arguments: a } = m.params;
      const text = (o: unknown) => reply({ content: [{ type: 'text', text: JSON.stringify(o) }] });
      const fail = (t: string) => reply({ isError: true, content: [{ type: 'text', text: t }] });
      if (name === 'get_my_profile') return text({ employee: { id: 'emp-1', code: 'NV120', fullName: 'Bot Thử' } });
      if (name === 'get_project') {
        const code = String(a.project).toUpperCase();
        return hubProjects[code]
          ? text({ project: { id: hubProjects[code], code, canWork: true } })
          : fail('không thấy');
      }
      if (name === 'get_task') return tasks[a.task] ? text(tasks[a.task]) : fail('không thấy việc');
      if (name === 'comment_task') {
        comments.push({ task: a.task, content: a.content });
        return text({ ok: true });
      }
      return fail('tool lạ');
    },
  });
  servers.push(mcp);
  mcpUrl = `http://localhost:${mcp.port}/mcp`;

  // CLI agent giả: chạy ở `cwd`; file `plans/<mã việc>` liệt kê thư mục con (repo) cần commit — `.` = chính cwd. In dòng JSON kết quả.
  fakeCli = join(root, 'fake-agent.sh');
  mkdirSync(join(root, 'plans'), { recursive: true });
  writeFileSync(
    fakeCli,
    `#!/bin/sh
[ "$1" = "--version" ] && { echo "fake-agent 1.0"; exit 0; }
cwd="$3"; prompt="$5"
cp "$prompt" "$(dirname "$prompt")/prompt-copy.md"
pwd_of_cwd="$cwd"
plan="${root}/plans/$OFFICEHUB_TASK"
if [ -f "$plan" ]; then
  while read sub; do
    [ -z "$sub" ] && continue
    cd "$pwd_of_cwd/$sub" || exit 3
    f=note-$(date +%s%N).txt && echo "đã sửa" > "$f"
    git add "$f" && git commit -qm "agent commit $sub" || exit 4
  done < "$plan"
fi
echo '{"session_id":"sess-multi","model":"fake-model-1","cost_usd":0.1,"input_tokens":10,"output_tokens":2}'
`,
  );
  chmodSync(fakeCli, 0o755);
});

afterAll(() => {
  for (const s of servers) s.stop();
  rmSync(root, { recursive: true, force: true });
});

/**
 * HEAD của `dir`, hash ngắn (7 ký tự) có cả chữ số lẫn chữ cái: `commitRefs` bỏ chuỗi hex toàn số / toàn chữ
 * (tránh nhầm số thường) → hash ngẫu nhiên như "1234567" (~4%) làm test chập chờn. Không đạt → đổi message, commit lại.
 */
const refHead = async (dir: string) => {
  for (let i = 0; ; i++) {
    const h = await run(['git', 'rev-parse', 'HEAD'], dir);
    if (/\d/.test(h.slice(0, 7)) && /[a-f]/.test(h.slice(0, 7))) return h;
    await run(['git', 'commit', '-q', '--amend', '-m', `retry ${i}`], dir);
  }
};

test('TEST-268: doctor kiểm tra TỪNG repo của dự án — một repo lỗi thì cả dự án tắt, dự án khác vẫn chạy', async () => {
  const shop = join(root, 'doctor/shop'),
    broken = join(root, 'doctor/broken');
  for (const r of ['be', 'fe', 'app']) await makeRepo(r, join(shop, r));
  await makeRepo('be', join(broken, 'be'));
  await makeRepo('fe', join(broken, 'fe'));
  await run(['git', 'remote', 'remove', 'origin'], join(broken, 'fe')); // fe của BROKEN không có origin
  const { runner, store } = makeRunner('doctor', [
    {
      project: 'SHOP',
      repos: ['be', 'fe', 'app'].map((name) => ({ name, path: join(shop, name) })),
    },
    {
      project: 'BROKEN',
      repos: ['be', 'fe'].map((name) => ({ name, path: join(broken, name) })),
    },
  ]);
  try {
    const lines = (await runner.checkAgents({ only: 'NV120', telegram: false })).map(formatFinding);
    const text = lines.join('\n');
    expect(lines.filter((l) => l.startsWith('✘'))).toEqual([]);
    for (const r of ['be', 'fe', 'app']) {
      expect(text).toContain(`✔ NV120 (dự án SHOP · ${r}): nhánh gốc main`);
      expect(text).toContain(`✔ NV120 (dự án SHOP · ${r}): repo ${join(shop, r)}, hook pre-push`);
    }
    expect(text).toContain(`⚠ NV120 (dự án BROKEN · fe): ${join(broken, 'fe')} không phải git repo có remote origin`);
    const s = runner.agents.get('NV120')!;
    expect(s.enabled).toBe(true);
    expect(s.cfg.projects.map((p) => p.problem)).toEqual([
      undefined,
      `repo fe: ${join(broken, 'fe')} không phải git repo có remote origin`,
    ]);
    // hook cài cho từng repo của dự án
    for (const r of ['be', 'fe', 'app'])
      expect(await Bun.file(join(shop, r, '.git/hooks/pre-push')).text()).toContain('officehub-agent-runner');
  } finally {
    runner.stop();
    store.db.close();
  }
}, 60000);

const tid = (n: number) => `01a1ced9-7777-7c5f-a773-${String(n).padStart(12, '0')}`;

/** Đặt việc trên OfficeHub giả + kế hoạch của CLI giả (repo nào commit), rồi nhận tin + chạy job. Trả job và prompt agent nhận. */
async function runTask(
  r: { runner: Runner; store: Store; config: RunnerConfig },
  n: number,
  project: string,
  code: string,
  plan: string[],
) {
  const id = tid(n);
  tasks[id] = {
    task: {
      id,
      projectId: hubProjects[project],
      assigneeEmployeeId: 'emp-1',
      done: false,
      title: `Việc ${code}`,
      code,
    },
    dependsOn: [],
  };
  writeFileSync(join(root, 'plans', code), plan.join('\n') + '\n');
  const wake = {
    kind: 'task' as const,
    employee_code: 'NV120',
    project_id: hubProjects[project]!,
    task_id: id,
    task_code: code,
  };
  const jobId = (await r.runner.accept(r.runner.agents.get('NV120')!, wake))!;
  await r.runner.process(r.store.claimNext(1, ['NV120'])!);
  const job = r.store.getJob(jobId)!;
  const promptFile = join(r.config.dataDir, 'jobs', String(jobId), 'prompt-copy.md');
  const prompt = existsSync(promptFile) ? readFileSync(promptFile, 'utf8') : '';
  return { job, prompt, comment: comments.filter((c) => c.task === id).at(-1)?.content ?? '' };
}

const onOrigin = async (origin: string, branch: string) =>
  (await sh(['git', 'ls-remote', '--heads', origin, branch], root)).out !== '';

test('TEST-269: worktree nhiều repo — thư mục cha chứa worktree từng repo; repo nào có commit thì push repo đó; máy mới lấy lại nhánh từ origin', async () => {
  const base = join(root, 'wt');
  const origins: Record<string, string> = {};
  for (const name of ['be', 'fe', 'app']) origins[name] = await makeRepo(name, join(base, name), ['main', 'develop']);
  const r = makeRunner('wt', [
    {
      project: 'SHOP',
      base_branch: 'develop',
      repos: ['be', 'fe', 'app'].map((name) => ({ name, path: join(base, name) })),
    },
  ]);
  try {
    await r.runner.checkAgents({ only: 'NV120', telegram: false, modelCheck: false });
    // chỉ sửa FE → chỉ FE được push, be / app: không đổi
    const fe = await runTask(r, 1, 'SHOP', 'SHOP-1', ['fe']);
    expect(fe.job.status).toBe('done');
    const dir = join(r.config.worktreesDir, 'NV120/SHOP-1');
    expect(existsSync(join(dir, '.git'))).toBe(false); // thư mục cha không phải repo
    for (const name of ['be', 'fe', 'app']) {
      expect(existsSync(join(dir, name, `${name}.txt`))).toBe(true);
      expect((await sh(['git', 'symbolic-ref', '--short', 'HEAD'], join(dir, name))).out).toBe('agent/nv120/shop-1');
    }
    expect(await onOrigin(origins.fe!, 'agent/nv120/shop-1')).toBe(true);
    expect(await onOrigin(origins.be!, 'agent/nv120/shop-1')).toBe(false);
    expect(await onOrigin(origins.app!, 'agent/nv120/shop-1')).toBe(false);
    expect(fe.comment).toContain('be: không đổi');
    expect(fe.comment).toContain('app: không đổi');
    expect(fe.comment).toMatch(/fe: .*\(1 commit\)/);
    expect(fe.comment).not.toContain('- PR:');
    expect(fe.prompt).toContain('be/, fe/, app/');
    expect(fe.prompt).toContain('AGENTS.md / CLAUDE.md của RIÊNG repo đó');

    // sửa BE + FE → cả hai được push, app không
    const both = await runTask(r, 2, 'SHOP', 'SHOP-2', ['be', 'fe']);
    expect(both.job.status).toBe('done');
    expect(await onOrigin(origins.be!, 'agent/nv120/shop-2')).toBe(true);
    expect(await onOrigin(origins.fe!, 'agent/nv120/shop-2')).toBe(true);
    expect(await onOrigin(origins.app!, 'agent/nv120/shop-2')).toBe(false);
    expect(both.comment).toMatch(/be: .*\(1 commit\).* · fe: .*\(1 commit\).* · app: không đổi/);

    // máy mới: mất worktree + nhánh local → be / fe lấy lại nhánh từ origin, app tạo mới từ develop; prompt bảo làm tiếp
    const dir2 = join(r.config.worktreesDir, 'NV120/SHOP-2');
    const beFile = (await sh(['git', 'log', '-1', '--format=%H'], join(dir2, 'be'))).out;
    for (const name of ['be', 'fe', 'app']) {
      await run(['git', 'worktree', 'remove', '--force', join(dir2, name)], join(base, name));
      await run(['git', 'branch', '-D', 'agent/nv120/shop-2'], join(base, name));
    }
    rmSync(dir2, { recursive: true, force: true });
    r.store.db.run(`DELETE FROM task_sessions`);
    const again = await runTask(r, 2, 'SHOP', 'SHOP-2', []);
    expect(again.job.status).toBe('done');
    expect((await sh(['git', 'rev-parse', 'HEAD'], join(dir2, 'be'))).out).toBe(beFile);
    expect((await sh(['git', 'rev-list', '--count', 'origin/develop..HEAD'], join(dir2, 'fe'))).out).toBe('1');
    expect((await sh(['git', 'rev-list', '--count', 'origin/develop..HEAD'], join(dir2, 'app'))).out).toBe('0');
    expect(again.prompt).toContain('ĐÃ TỪNG LÀM');
    expect(again.comment).toMatch(/be: .*\(1 commit\).* · fe: .*\(1 commit\).* · app: không đổi/); // nhánh vẫn đi trước develop 1 commit
  } finally {
    r.runner.stop();
    r.store.db.close();
  }
}, 90000);

test('TEST-270: in_place nhiều repo — CLI ở thư mục cha; repo bẩn / khác nhánh → skipped nêu tên repo; push lỗi một repo không chặn repo khác', async () => {
  const parent = join(root, 'ip');
  const origins: Record<string, string> = {};
  for (const name of ['be', 'fe', 'app']) {
    origins[name] = await makeRepo(name, join(parent, name));
    await run(['git', 'checkout', '-q', '-b', 'feat-x'], join(parent, name));
  }
  const r = makeRunner('ip', [
    {
      project: 'LOCAL',
      workspace: { mode: 'in_place' },
      repos: ['be', 'fe', 'app'].map((name) => ({ name, path: join(parent, name) })),
    },
  ]);
  try {
    const lines = (await r.runner.checkAgents({ only: 'NV120', telegram: false, modelCheck: false })).map(
      formatFinding,
    );
    expect(lines.filter((l) => l.startsWith('✘') || l.includes('TẮT'))).toEqual([]);
    expect(lines.join('\n')).toContain(
      `✔ NV120 (dự án LOCAL): workspace in_place nhiều repo — CLI chạy ở thư mục cha ${parent}`,
    );

    // cả 3 sạch, cùng nhánh, chỉ sửa BE → chỉ BE được push
    const be = await runTask(r, 11, 'LOCAL', 'LOCAL-1', ['be']);
    expect(be.job.status).toBe('done');
    expect(be.prompt).toContain('be/, fe/, app/');
    expect(be.prompt).toContain('cùng nhánh feat-x');
    expect(await onOrigin(origins.be!, 'feat-x')).toBe(true);
    expect(await onOrigin(origins.fe!, 'feat-x')).toBe(false);
    expect(await onOrigin(origins.app!, 'feat-x')).toBe(false);
    expect(be.comment).toMatch(
      /- be: 1 commit mới trên nhánh `feat-x` \(đã push lên origin\): `[0-9a-f]+ agent commit be` · fe: không đổi · app: không đổi/,
    );

    // FE còn file chưa commit → skipped + bình luận nêu fe, không chạy CLI
    writeFileSync(join(parent, 'fe', 'dang-do.txt'), 'x\n');
    const dirty = await runTask(r, 12, 'LOCAL', 'LOCAL-2', ['be']);
    expect(dirty.job.status).toBe('skipped');
    expect(dirty.comment).toContain('KHÔNG chạy: repo fe: repo còn 1 thay đổi chưa commit');
    rmSync(join(parent, 'fe', 'dang-do.txt'));

    // APP khác tên nhánh → skipped
    await run(['git', 'checkout', '-q', '-b', 'feat-y'], join(parent, 'app'));
    const branch = await runTask(r, 13, 'LOCAL', 'LOCAL-3', ['be']);
    expect(branch.job.status).toBe('skipped');
    expect(branch.comment).toContain('các repo không cùng tên nhánh (be: feat-x, fe: feat-x, app: feat-y)');
    await run(['git', 'checkout', '-q', 'feat-x'], join(parent, 'app'));

    // push lỗi ở FE (origin mất) → BE vẫn push, bình luận ghi fe: CHƯA push
    await run(['git', 'remote', 'set-url', 'origin', join(root, 'khong-co.git')], join(parent, 'fe'));
    const fail = await runTask(r, 14, 'LOCAL', 'LOCAL-4', ['be', 'fe']);
    expect(fail.job.status).toBe('done');
    expect(fail.comment).toMatch(/be: 1 commit mới .*\(đã push lên origin\)/);
    expect(fail.comment).toMatch(/fe: 1 commit mới .*\(⚠ CHƯA push — git push lỗi/);
    expect(fail.comment).toContain(' · app: không đổi');
    expect((await sh(['git', 'rev-list', '--count', 'origin/feat-x..feat-x'], join(parent, 'be'))).out).toBe('0');
    await run(['git', 'remote', 'set-url', 'origin', origins.fe!], join(parent, 'fe'));

    // doctor: .env trong một repo con → dự án tắt (agent chỉ có dự án này → agent tắt)
    writeFileSync(join(parent, 'app', '.env'), 'SECRET=1\n');
    const env = (await r.runner.checkAgents({ only: 'NV120', telegram: false, modelCheck: false })).map(formatFinding);
    expect(env.join('\n')).toContain('⚠ NV120 (dự án LOCAL · app): workspace in_place nhưng repo có .env');
    expect(env.some((l) => l.startsWith('✘ NV120') && l.includes('không dự án nào'))).toBe(true);
    rmSync(join(parent, 'app', '.env'));
    // .env ở thư mục cha → cũng tắt
    writeFileSync(join(parent, '.env'), 'SECRET=1\n');
    const envParent = (await r.runner.checkAgents({ only: 'NV120', telegram: false, modelCheck: false })).map(
      formatFinding,
    );
    expect(envParent.join('\n')).toContain(
      `⚠ NV120 (dự án LOCAL): workspace in_place nhưng thư mục cha ${parent} có .env`,
    );
    rmSync(join(parent, '.env'));
  } finally {
    r.runner.stop();
    r.store.db.close();
  }
}, 90000);

test('TEST-271: theo dõi nhiều repo — worktree chỉ đọc của mọi repo, chờ commit có trên origin của bất kỳ repo; dọn dẹp giữ cả việc khi một repo chưa push', async () => {
  const base = join(root, 'fl');
  const origins: Record<string, string> = {};
  for (const name of ['be', 'fe', 'app']) origins[name] = await makeRepo(name, join(base, name));
  const r = makeRunner(
    'fl',
    [{ project: 'SHOP', repos: ['be', 'fe', 'app'].map((name) => ({ name, path: join(base, name) })) }],
    { after_done_hours: 0 },
  );
  r.runner.followCommitWait = { pollMs: 100, maxMs: 20_000 };
  try {
    await r.runner.checkAgents({ only: 'NV120', telegram: false, modelCheck: false });
    const s = r.runner.agents.get('NV120')!;

    // người làm (máy khác) đã commit ở BE + FE: BE đã push, FE push sau
    const commitAs = async (name: string) => {
      const dev = join(root, `dev-${name}`);
      await run(['git', 'clone', '-q', origins[name]!, dev], root);
      await run(['git', 'checkout', '-q', '-b', 'viec-dev'], dev);
      writeFileSync(join(dev, 'ket-qua.txt'), 'xong\n');
      await run(['git', 'add', '.'], dev);
      await run(['git', 'commit', '-q', '-m', `feat: ${name}`], dev);
      return { dev, hash: await refHead(dev) };
    };
    const be = await commitAs('be');
    const fe = await commitAs('fe');
    await run(['git', 'push', '-q', 'origin', 'viec-dev'], be.dev);
    const id = tid(31);
    tasks[id] = {
      task: {
        id,
        projectId: hubProjects.SHOP,
        assigneeEmployeeId: 'emp-9',
        done: false,
        title: 'Việc review',
        code: 'SHOP-31',
        columnId: 'c-rev',
      },
      columns: [{ id: 'c-doing' }, { id: 'c-rev', wakeFollowers: true }],
      followers: [{ employeeId: 'emp-1' }],
      comments: [
        {
          id: 'c-kq',
          authorName: 'Dev Thử',
          byBot: true,
          content: `BE \`${be.hash.slice(0, 7)}\` · FE \`${fe.hash.slice(0, 7)}\``,
        },
      ],
      activities: [],
      dependsOn: [],
    };
    const wake = {
      kind: 'follow' as const,
      employee_code: 'NV120',
      project_id: hubProjects.SHOP!,
      task_id: id,
      task_code: 'SHOP-31',
    };
    const jobId = (await r.runner.accept(s, wake))!;
    expect(jobId).not.toBeNull();
    const t0 = Date.now();
    setTimeout(() => void run(['git', 'push', '-q', 'origin', 'viec-dev'], fe.dev), 800);
    await r.runner.process(r.store.claimNext(1, ['NV120'])!);
    expect(r.store.getJob(jobId)!.status).toBe('done');
    expect(Date.now() - t0).toBeGreaterThanOrEqual(800); // đã chờ FE push (BE có sẵn không đủ)
    const dir = join(r.config.worktreesDir, 'NV120/FOLLOW-SHOP-31');
    expect(existsSync(join(dir, '.git'))).toBe(false);
    for (const name of ['be', 'fe', 'app'])
      expect((await sh(['git', 'symbolic-ref', '-q', 'HEAD'], join(dir, name))).code).not.toBe(0); // detached
    expect((await sh(['git', 'cat-file', '-t', fe.hash], join(dir, 'fe'))).out).toBe('commit');
    const prompt = readFileSync(join(r.config.dataDir, 'jobs', String(jobId), 'prompt-copy.md'), 'utf8');
    expect(prompt).toContain('mỗi repo là một worktree TẠM chỉ đọc');
    expect(prompt).toContain('be/, fe/, app/');
    // push bị hook chặn ở phiên chỉ đọc (từng repo)
    const push = await sh(['git', 'push', 'origin', 'HEAD:refs/heads/thu'], join(dir, 'app'), {
      ...process.env,
      OFFICEHUB_READONLY: '1',
    } as any);
    expect(push.code).not.toBe(0);
    expect(push.err).toContain('phiên review chỉ đọc');

    // dọn dẹp: việc Xong nhưng FE còn commit chưa push → giữ CẢ việc; push xong → gỡ mọi worktree con + nhánh local
    const work = await runTask(r, 32, 'SHOP', 'SHOP-32', ['be', 'fe']);
    expect(work.job.status).toBe('done');
    const wdir = join(r.config.worktreesDir, 'NV120/SHOP-32');
    writeFileSync(join(wdir, 'fe', 'them.txt'), 'x\n');
    await run(['git', 'add', '.'], join(wdir, 'fe'));
    await run(['git', 'commit', '-q', '-m', 'chưa push'], join(wdir, 'fe'));
    tasks[tid(32)].task.done = true;
    r.store.db.run(`UPDATE task_sessions SET transcript_pending = 0`);
    const dry = await r.runner.cleanup({ dryRun: true });
    const item = dry.items.find((i) => i.key === tid(32))!;
    expect(item.repos).toEqual(['app', 'be', 'fe']);
    expect(item.kept).toBe('repo fe: 1 commit chưa có trên origin');
    await r.runner.cleanup();
    expect(existsSync(join(wdir, 'be'))).toBe(true);
    await run(['git', 'push', '-q', 'origin', 'agent/nv120/shop-32'], join(wdir, 'fe'));
    const done = await r.runner.cleanup();
    expect(done.items.find((i) => i.key === tid(32))?.kept).toBeUndefined();
    expect(existsSync(wdir)).toBe(false);
    for (const name of ['be', 'fe', 'app'])
      expect(
        (await sh(['git', 'rev-parse', '--verify', '-q', 'refs/heads/agent/nv120/shop-32'], join(base, name))).code,
      ).not.toBe(0);
  } finally {
    r.runner.stop();
    r.store.db.close();
  }
}, 90000);
