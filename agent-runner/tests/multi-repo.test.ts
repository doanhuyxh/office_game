// Dự án nhiều repo (BE / FE / APP — TEST-268..271): cấu hình `repos`, doctor từng repo, mode worktree / in_place, theo dõi, dọn dẹp.
// Test tích hợp KHÔNG cần mạng: MCP giả (Bun.serve) + CLI agent giả (script sh, adapter custom) + mỗi repo một origin bare tạm.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
function makeRunner(name: string, projects: unknown[]): { runner: Runner; store: Store; config: RunnerConfig } {
  const config = parseConfig({
    git: { executable: Bun.which('git')! },
    officehub: { mcp_url: mcpUrl },
    telegram: { api_url: 'http://localhost:1', group_chat_id: '-1001234567890' },
    runner: {
      data_dir: join(root, `data-${name}`),
      worktrees_dir: join(root, `worktrees-${name}`),
      max_parallel: 1,
      activity_stream: false,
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
