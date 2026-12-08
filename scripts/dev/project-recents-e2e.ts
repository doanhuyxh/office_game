// E2E TEST-275: danh sách dự án cá nhân hoá — dự án người xem làm việc gần nhất lên đầu, mỗi người một thứ tự (GET /api/projects, cả mine=true).
// "Làm việc" = tạo / sửa / xoá / chuyển việc, sửa việc phải chờ, thêm / xoá bình luận — kể cả qua token AI (đúng tài khoản). Theo dõi / chỉ xem không tính.
// TẠO DỮ LIỆU THẬT → CHỈ DB tạm (không cần S3):
//   docker run -d --name e2e275-pg -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -e POSTGRES_DB=e2e -p 15475:5432 postgres:17-alpine
//   Api (từ backend/): như đầu scripts/dev/wiki-share-e2e.ts, cổng 5275 + 'ConnectionStrings__Default=Host=127.0.0.1;Port=15475;Database=e2e;Username=e2e;Password=e2e'
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5275 PG_CONTAINER=e2e275-pg ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/project-recents-e2e.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5275';
const PG = process.env.PG_CONTAINER ?? 'e2e275-pg';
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
type Res = { status: number; body: any };
const call = async (headers: Record<string, string>, method: string, path: string, body?: unknown): Promise<Res> => {
  const r = await fetch(API + path, { method, headers: { ...headers, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
const json = (cookie: string, method: string, path: string, body?: unknown) => call({ cookie }, method, path, body);
const tk = (token: string, method: string, path: string, body?: unknown) => call({ authorization: `Bearer ${token}` }, method, path, body);
const sql = (q: string) => {
  const r = Bun.spawnSync(['docker', 'exec', PG, 'psql', '-U', 'e2e', '-d', 'e2e', '-tA', '-v', 'ON_ERROR_STOP=1', '-c', q]);
  if (r.exitCode !== 0) throw new Error(`psql lỗi: ${r.stderr.toString()}`);
  return r.stdout.toString().trim();
};
const tick = () => new Promise((r) => setTimeout(r, 30)); // mốc thời gian khác nhau giữa hai thao tác

const PW = 'E2e-Local-2026';
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const stamp = Date.now().toString(36).slice(-5);

// ---------- Chuẩn bị: A, B (người), Bot (token AI); 3 dự án X, Y, Z (A, B, Bot đều là thành viên) ----------
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `NV recents ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Recents đội ${stamp}`, code: `RC${stamp}` })).body;
let seq = 1;
const mkEmp = async (name: string, user: string, roles: string[]) => {
  const e = (await json(admin, 'POST', '/api/org/employees', { code: `RC${seq++}${stamp}`.slice(0, 20), fullName: name, email: `${user}@e2e.test`, phone: null,
    dateOfBirth: null, departmentId: dept, positionId: pos.id ?? pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
  const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  const cookie = await login(user, PW);
  const t = (await json(cookie, 'POST', '/api/auth/access-tokens', { name: `Agent ${user}`, expiresInDays: 30 })).body;
  return { e, cookie, token: t?.token as string };
};
const A = await mkEmp('Người A', `e2e.rc.a.${stamp}`, ['employee', 'manager']);
const B = await mkEmp('Người B', `e2e.rc.b.${stamp}`, ['employee']);
const Bot = await mkEmp('Bot Recents', `e2e.rc.bot.${stamp}`, ['employee']);
ok('3 nhân viên đăng nhập + token bot', [A, B, Bot].every((x) => !!x.cookie) && !!Bot.token);
const mkProject = async (code: string, name: string) => {
  const r = await json(A.cookie, 'POST', '/api/projects', { code: `${code}${stamp}`.toUpperCase(), name, kind: 'Internal', sequential: false, memberIds: [B.e.id, Bot.e.id] });
  return (r.body?.id ?? r.body) as string;
};
// Tên đặt để thứ tự cũ (tên) là X < Y < Z
const X = await mkProject('RX', `RC ${stamp} X`), Y = await mkProject('RY', `RC ${stamp} Y`), Z = await mkProject('RZ', `RC ${stamp} Z`);
ok('A tạo 3 dự án', !!X && !!Y && !!Z);
const mine = [X, Y, Z];
// Tạo dự án không phải "làm việc" → chưa có mốc
ok('Tạo dự án không ghi mốc', sql(`SELECT count(*) FROM projects.project_recents WHERE "ProjectId" IN ('${X}','${Y}','${Z}')`) === '0');

const order = async (cookie: string, mineOnly = true) => {
  const r = await json(cookie, 'GET', `/api/projects${mineOnly ? '?mine=true' : ''}`);
  return (r.body as any[]).filter((p) => mine.includes(p.id)).map((p) => p.id as string);
};
const name = (ids: string[]) => ids.map((i) => (i === X ? 'X' : i === Y ? 'Y' : i === Z ? 'Z' : '?')).join(',');
const expectOrder = async (label: string, cookie: string, want: string, mineOnly = true) => {
  const got = name(await order(cookie, mineOnly));
  ok(`${label}: ${want}`, got === want, got);
};

await expectOrder('Chưa làm gì → thứ tự cũ (tên)', A.cookie, 'X,Y,Z');
await expectOrder('B chưa làm gì', B.cookie, 'X,Y,Z');

// Tạo việc (A ở Z) → Z lên đầu với A
const cols = (id: string) => json(A.cookie, 'GET', `/api/projects/${id}`).then((r) => r.body.columns as { id: string; name: string }[]);
const mkTask = async (who: string, project: string, title: string) => (await json(who, 'POST', `/api/projects/${project}/tasks`, { title })).body as string;
const tz = await mkTask(A.cookie, Z, 'Việc Z');
await expectOrder('A tạo việc ở Z → Z đầu', A.cookie, 'Z,X,Y');
await expectOrder('B không đổi', B.cookie, 'X,Y,Z');
const zDto = (await json(A.cookie, 'GET', '/api/projects?mine=true')).body.find((p: any) => p.id === Z);
ok('ProjectDto có lastWorkedAt (UTC …Z) cho dự án đã làm', typeof zDto?.lastWorkedAt === 'string' && zDto.lastWorkedAt.endsWith('Z'), zDto?.lastWorkedAt);
const xDto = (await json(A.cookie, 'GET', '/api/projects?mine=true')).body.find((p: any) => p.id === X);
ok('Dự án chưa làm → lastWorkedAt null', xDto && xDto.lastWorkedAt == null, xDto?.lastWorkedAt);

// Việc ở X, Y do B tạo (B làm X rồi Y)
await tick();
const tx = await mkTask(B.cookie, X, 'Việc X');
await tick();
const ty = await mkTask(B.cookie, Y, 'Việc Y');
await expectOrder('B tạo việc ở X rồi Y → Y,X,Z', B.cookie, 'Y,X,Z');
await expectOrder('A vẫn Z đầu (B làm không đổi của A)', A.cookie, 'Z,X,Y');

// A bình luận ở X → X đầu
await tick();
const c1 = await json(A.cookie, 'POST', `/api/projects/tasks/${tx}/comments`, { content: 'A bình luận X' });
ok('A bình luận X → 201', c1.status === 201, c1);
await expectOrder('A bình luận X → X,Z,Y', A.cookie, 'X,Z,Y');

// A chuyển việc ở Y → Y đầu
await tick();
const yc = await cols(Y);
const mv = await json(A.cookie, 'POST', `/api/projects/tasks/${ty}/move`, { columnId: yc[1].id });
ok('A chuyển việc Y → 204', mv.status === 204, mv);
await expectOrder('A chuyển việc Y → Y,X,Z', A.cookie, 'Y,X,Z');

// A sửa việc ở Z → Z đầu
await tick();
const up = await json(A.cookie, 'PUT', `/api/projects/tasks/${tz}`, { title: 'Việc Z (sửa)' });
ok('A sửa việc Z → 204', up.status === 204, up);
await expectOrder('A sửa việc Z → Z,Y,X', A.cookie, 'Z,Y,X');

// A đặt việc phải chờ ở X → X đầu
await tick();
const tx2 = await mkTask(B.cookie, X, 'Việc X2'); // B làm (không ảnh hưởng A)
await tick();
const dep = await json(A.cookie, 'PUT', `/api/projects/tasks/${tx2}/dependencies`, { dependsOn: [tx] });
ok('A đặt việc phải chờ ở X → 204', dep.status === 204, dep);
await expectOrder('A sửa việc phải chờ ở X → X,Z,Y', A.cookie, 'X,Z,Y');

// A xoá bình luận (chính mình) ở Y → Y đầu
const cy = await json(A.cookie, 'POST', `/api/projects/tasks/${ty}/comments`, { content: 'A bình luận Y' });
await tick();
await json(A.cookie, 'POST', `/api/projects/tasks/${tx}/comments`, { content: 'A bình luận X lần 2' }); // X lên đầu lại
await expectOrder('A bình luận X lần 2 → X,Y,Z', A.cookie, 'X,Y,Z');
await tick();
const dc = await json(A.cookie, 'DELETE', `/api/projects/comments/${cy.body}`);
ok('A xoá bình luận ở Y → 204', dc.status === 204, dc);
await expectOrder('A xoá bình luận ở Y → Y,X,Z', A.cookie, 'Y,X,Z');

// A xoá việc (chính mình tạo) ở Z → Z đầu
await tick();
const dz = await json(A.cookie, 'DELETE', `/api/projects/tasks/${tz}`);
ok('A xoá việc Z → 204', dz.status === 204, dz);
await expectOrder('A xoá việc Z → Z,Y,X', A.cookie, 'Z,Y,X');

// Theo dõi / chỉ xem không tính
await tick();
await json(A.cookie, 'GET', `/api/projects/tasks/${tx}`);
await json(A.cookie, 'POST', `/api/projects/tasks/${tx}/followers/${A.e.id}`);
await expectOrder('A xem + theo dõi việc X → không đổi (Z,Y,X)', A.cookie, 'Z,Y,X');

// Tab "Tất cả tôi xem được" cũng theo thứ tự này
await expectOrder('Tab Tất cả (mine=false) cùng thứ tự', A.cookie, 'Z,Y,X', false);

// Token AI: bot bình luận ở X → chỉ thứ tự của bot đổi
await expectOrder('Bot chưa làm gì', Bot.cookie, 'X,Y,Z');
await tick();
const bc = await tk(Bot.token, 'POST', `/api/projects/tasks/${ty}/comments`, { content: 'Bot bình luận Y' });
ok('Bot bình luận Y qua token AI → 201', bc.status === 201, bc);
await expectOrder('Bot bình luận Y qua token → Y đầu với bot (xem bằng token)', Bot.cookie, 'Y,X,Z');
await expectOrder('A không đổi', A.cookie, 'Z,Y,X');
await expectOrder('B không đổi (B làm X sau cùng)', B.cookie, 'X,Y,Z');
const botRows = sql(`SELECT count(*) FROM projects.project_recents WHERE "EmployeeId" = '${Bot.e.id}'`);
ok('Bot có đúng 1 mốc (dự án Y)', botRows === '1', botRows);

// Xoá dự án? Không có endpoint xoá dự án — FK cascade kiểm bằng SQL trên DB tạm
const before = sql(`SELECT count(*) FROM projects.project_recents WHERE "ProjectId" = '${Z}'`);
sql(`DELETE FROM projects.projects WHERE "Id" = '${Z}'`);
const after = sql(`SELECT count(*) FROM projects.project_recents WHERE "ProjectId" = '${Z}'`);
ok('Xoá dự án → mốc xoá theo (FK cascade)', before !== '0' && after === '0', { before, after });

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
