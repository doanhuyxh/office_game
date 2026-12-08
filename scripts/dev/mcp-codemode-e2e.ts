// E2E TEST-272: MCP Code Mode (?codemode=1 → search_tools + execute) qua Api + Mcp THẬT trên DB tạm, bằng token của tài khoản bot.
// Kiểm tra: tools/list có / không codemode theo hồ sơ (tool ghi của hồ sơ vẫn có, tool đọc ẩn) + kích thước schema; search_tools trả chữ ký;
// execute liệt kê dự án trễ kèm số việc quá hạn (nhiều tool con, song song); execute chặn tool ghi / lỗi cú pháp / return quá 20 KB;
// tool ghi gọi trực tiếp vẫn chạy; nhật ký AI (/api/audit/ai-requests) ghi đúng tên từng tool con, không ghi "execute" cho request con.
// CHỈ DB tạm — dựng như mcp-profiles-e2e.ts (.claude/architecture/e2e.md) + PG_CONTAINER để đặt hạn đã qua bằng SQL (API không cho):
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5181 MCP_BASE=http://localhost:5201 PG_CONTAINER=… ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/mcp-codemode-e2e.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5181';
const MCP_BASE = process.env.MCP_BASE ?? 'http://localhost:5201';
const PG_CONTAINER = process.env.PG_CONTAINER;
if (!PG_CONTAINER) throw new Error('Thiếu PG_CONTAINER (container Postgres tạm)');
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 600) : ''}`);
};
const KEYS_FILE = `${tmpdir()}/officehub-e2e-2fa-keys-${new URL(API).port}.json`;
const keys: Record<string, string> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, 'utf8')) : {};
const cookieOf = (r: Response, name: string) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => c.startsWith(name + '=')).at(-1) ?? '';
const login = async (login: string, password: string): Promise<string> => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password }) });
  const body = await r.json().catch(() => null) as any;
  if (r.status === 403 && body?.title === '2fa_required') {
    if (!keys[login]) throw new Error(`${login} đã bật 2FA nhưng không có khoá trong ${KEYS_FILE}`);
    const r2 = await fetch(`${API}/api/auth/login/2fa`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieOf(r, 'officehub.2fa') },
      body: JSON.stringify({ code: totp(keys[login]), isRecoveryCode: false, rememberMe: true }) });
    return cookieOf(r2, 'officehub.auth');
  }
  let cookie = cookieOf(r, 'officehub.auth');
  if (r.ok && body?.mustSetupTwoFactor) {
    const post = async (path: string, b: unknown) => {
      const x = await fetch(API + path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(b) });
      cookie = cookieOf(x, 'officehub.auth') || cookie;
      return { status: x.status, body: await x.json().catch(() => null) as any };
    };
    const s = await post('/api/auth/2fa/setup', {});
    const e = await post('/api/auth/2fa/enable', { code: totp(s.body?.sharedKey ?? '') });
    if (e.status !== 200) throw new Error(`Không bật được 2FA cho ${login}: ${s.status} ${e.status}`);
    keys[login] = s.body.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
  }
  return cookie;
};
const json = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
const sql = (query: string) => {
  const p = Bun.spawnSync(['docker', 'exec', PG_CONTAINER, 'psql', '-U', 'postgres', '-d', 'officehub', '-tAc', query]);
  if (p.exitCode !== 0) throw new Error(`SQL lỗi: ${p.stderr.toString()}`);
  return p.stdout.toString().trim();
};
const PW = 'E2e-Local-2026';
const stamp = Date.now().toString(36).slice(-5);
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

// ---------- Chuẩn bị: bot có token; 3 dự án: TRỄ (3/4 việc quá hạn), CÓ RỦI RO (1 việc quá hạn), ĐÚNG TIẾN ĐỘ ----------
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const positions = (await json(admin, 'GET', '/api/org/positions')).body;
const posStaff = positions.find((p: any) => p.name === 'Chuyên viên') ?? positions.at(-1);
const dep = (await json(admin, 'POST', '/api/org/departments', { name: `Code Mode ${stamp}`, code: `CM${stamp}`.slice(0, 10) })).body;
const e = (await json(admin, 'POST', '/api/org/employees', { code: `NV7${stamp}`.slice(0, 20), fullName: 'Bot Code Mode', email: `e2e.cm.${stamp}@e2e.test`, phone: null,
  dateOfBirth: null, departmentId: dep, positionId: posStaff.id, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
const user = `e2e.cm.${stamp}`;
const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
await json(await login(user, acc.tempPassword), 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
const botCookie = await login(user, PW);
const token = (await json(botCookie, 'POST', '/api/auth/access-tokens', { name: 'Agent code mode', expiresInDays: 30 })).body?.token as string;
await json(admin, 'PUT', `/api/org/employees/${e.id}/account/bot`, { isBot: true });
ok('bot + token AI', token?.startsWith('ohk_'));

const project = async (code: string, name: string, tasks: number, overdue: number) => {
  const id = (await json(admin, 'POST', '/api/projects', { code, name, kind: 'Internal', startOn: today, memberIds: [e.id], sequential: false })).body as string;
  const taskIds: string[] = [];
  for (let i = 1; i <= tasks; i++) {
    const t = (await json(admin, 'POST', `/api/projects/${id}/tasks`, { title: `${name} việc ${i}`, assigneeEmployeeId: e.id })).body;
    taskIds.push(typeof t === 'string' ? t : t?.id);
  }
  if (overdue > 0) sql(`UPDATE projects.tasks SET "DueOn" = current_date - 5 WHERE "Id" IN (${taskIds.slice(0, overdue).map((x) => `'${x}'`).join(',')})`);
  return { id, code: code.toUpperCase(), taskIds };
};
const late = await project(`cl-${stamp}`, 'Dự án trễ', 4, 3);
const risk = await project(`cr-${stamp}`, 'Dự án rủi ro', 3, 1);
const fine = await project(`cf-${stamp}`, 'Dự án ổn', 2, 0);
ok('3 dự án + việc (đặt hạn đã qua bằng SQL)', !!late.id && !!risk.id && !!fine.id);

// ---------- MCP ----------
let rid = 0;
const rpc = async (query: string, method: string, params: unknown = {}) => {
  const res = await fetch(`${MCP_BASE}/mcp${query}`, { method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rid, method, params }) });
  const text = await res.text();
  const data = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? text;
  try { return JSON.parse(data); } catch { return text; }
};
const list = async (query: string) => {
  const tools: any[] = (await rpc(query, 'tools/list'))?.result?.tools ?? [];
  return { names: tools.map((t) => t.name as string).sort(), bytes: JSON.stringify(tools).length, tools };
};
const call = async (query: string, name: string, args: Record<string, unknown> = {}) => {
  const x = await rpc(query, 'tools/call', { name, arguments: args });
  const text: string = x?.result?.content?.[0]?.text ?? JSON.stringify(x?.error ?? x);
  let j: any = null;
  try { j = JSON.parse(text); } catch { /* chữ thường */ }
  return { err: !!x?.result?.isError || !!x?.error, j, text };
};
await rpc('', 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } });

const CHAT_WRITES = ['send_chat_message', 'mark_chat_read', 'create_task', 'comment_task', 'update_task', 'update_task_status', 'book_meeting_room', 'cancel_meeting', 'go_to'];
const plain = await list(''), chat = await list('?profile=chat'), cmChat = await list('?profile=chat&codemode=1');
const cmMeeting = await list('?profile=meeting&codemode=1'), cmAll = await list('?codemode=1');
console.log(`  schema tools/list: chat ${chat.names.length} tool / ${chat.bytes} B → chat+codemode ${cmChat.names.length} tool / ${cmChat.bytes} B`
  + ` · meeting+codemode ${cmMeeting.names.length} / ${cmMeeting.bytes} B · codemode không hồ sơ ${cmAll.names.length} / ${cmAll.bytes} B · đủ ${plain.names.length} / ${plain.bytes} B`);
ok('không codemode: vẫn 112 tool, không search_tools / execute', plain.names.length === 112 && !plain.names.includes('execute') && !plain.names.includes('search_tools'), plain.names.length);
ok('chat + codemode = search_tools + execute + view_attachment + 9 tool ghi của chat',
  JSON.stringify(cmChat.names) === JSON.stringify(['execute', 'search_tools', 'view_attachment', ...CHAT_WRITES].sort()), cmChat.names);
ok('meeting + codemode giữ speak_in_meeting / pass_turn / assign_turn, không get_my_meeting (đọc → execute)',
  ['speak_in_meeting', 'pass_turn', 'assign_turn', 'execute'].every((n) => cmMeeting.names.includes(n)) && !cmMeeting.names.includes('get_my_meeting'), cmMeeting.names);
ok('schema chat + codemode nhỏ hơn chat thường', cmChat.bytes < chat.bytes / 2, { codemode: cmChat.bytes, chat: chat.bytes });
const execTool = cmChat.tools.find((t) => t.name === 'execute');
ok('execute: schema chỉ có tham số code', JSON.stringify(Object.keys(execTool?.inputSchema?.properties ?? {})) === '["code"]', execTool?.inputSchema);

const CM = '?profile=chat&codemode=1';
const s = await call(CM, 'search_tools', { query: 'dự án tiến độ' });
ok('search_tools → chữ ký officehub.list_projects(...)', !s.err && s.text.includes('officehub.list_projects(args: {'), s.text.slice(0, 300));
const cat = await call(CM, 'search_tools', {});
ok('search_tools không query → danh mục, không có tool ghi', !cat.err && cat.text.includes('list_project_tasks — ') && !cat.text.includes('send_chat_message'), cat.text.slice(0, 200));

const lateScript = `
const projects = await officehub.list_projects({ mine: true });
const lateOnes = projects.filter(p => p.progress && p.progress.health === 'Late');
const rows = await Promise.all(lateOnes.map(async p => {
  const tasks = await officehub.list_project_tasks({ project: p.code });
  return { code: p.code, overdue: tasks.filter(t => t.overdue).length };
}));
return { late: rows, total: projects.length };`;
const started = new Date(Date.now() - 1000).toISOString();
const x = await call(CM, 'execute', { code: lateScript });
ok('execute: dự án trễ kèm số việc quá hạn (chỉ kết quả cuối)', !x.err && x.j?.total === 3 && x.j?.late?.length === 1 && x.j.late[0].code === late.code && x.j.late[0].overdue === 3, x.text);

const blocked = await call(CM, 'execute', { code: `try { await officehub.create_task({ project: '${late.code}', title: 'x' }); return 'chạy'; } catch (e) { return e.message; }` });
ok('execute chặn tool ghi (lỗi bắt được trong script)', !blocked.err && String(blocked.j).includes('tool GHI'), blocked.text);
const syntax = await call(CM, 'execute', { code: 'return (' });
ok('execute lỗi cú pháp → isError', syntax.err && syntax.text.includes('cú pháp'), syntax.text);
const big = await call(CM, 'execute', { code: "return 'x'.repeat(30000);" });
ok('execute return > 20 KB → lỗi bảo lọc / tóm tắt', big.err && big.text.includes('20 KB'), big.text.slice(0, 200));
const noNet = await call(CM, 'execute', { code: 'return [typeof fetch, typeof setTimeout, typeof require, typeof process];' });
ok('sandbox không có fetch / setTimeout / require / process', !noNet.err && JSON.stringify(noNet.j) === '["undefined","undefined","undefined","undefined"]', noNet.text);

const direct = await call(CM, 'comment_task', { task: late.taskIds[0], content: 'Bot code mode: gọi tool ghi trực tiếp' });
ok('codemode: tool ghi của hồ sơ gọi trực tiếp vẫn chạy', !direct.err, direct.text.slice(0, 200));

// ---------- Nhật ký AI: request con ghi tên tool con ----------
await Bun.sleep(1500); // nhật ký ghi qua hàng đợi nền
const logs = ((await json(botCookie, 'GET', '/api/audit/ai-requests?take=100')).body ?? []).filter((r: any) => r.occurredAt >= started);
const byTool = (tool: string) => logs.filter((r: any) => r.tool === tool);
ok('nhật ký AI: list_projects ghi tên tool con', byTool('list_projects').some((r: any) => r.path === '/api/projects'), logs.map((r: any) => `${r.tool} ${r.path}`));
ok('nhật ký AI: list_project_tasks ghi tên tool con (gọi song song)', byTool('list_project_tasks').some((r: any) => r.path.endsWith(`/${late.id}/tasks`)),
  logs.map((r: any) => `${r.tool} ${r.path}`));
ok('nhật ký AI: không request nào mang tên "execute"', byTool('execute').length === 0, byTool('execute'));
ok('nhật ký AI: comment_task gọi trực tiếp', byTool('comment_task').length >= 1);
ok('create_task bị chặn không tới Api', byTool('create_task').length === 0);

console.log(`\n${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
