// E2E TEST-276: nghiệm thu mốc còn việc chưa xong — POST /api/projects/milestones/{mid}/accept trả 409 + openTasks + tasks (≤ 10) khi chưa `force`;
// `force: true` → nghiệm thu, ghi chú nối "(Nghiệm thu khi còn N việc chưa xong)"; mốc không còn việc mở → như cũ. Có BASE_URL → thêm Chrome: hộp thoại
// hiện cảnh báo + danh sách việc, "Vẫn nghiệm thu" → Đã nghiệm thu (ảnh ở SHOT_DIR). TẠO DỮ LIỆU THẬT → CHỈ DB tạm (không cần S3):
//   docker run -d --name e2e276-pg -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -e POSTGRES_DB=e2e -p 15476:5432 postgres:17-alpine
//   Api (từ backend/): như đầu scripts/dev/wiki-share-e2e.ts, cổng 5276 + 'ConnectionStrings__Default=Host=127.0.0.1;Port=15476;Database=e2e;Username=e2e;Password=e2e'
//   (UI) Vite: cd frontend && VITE_API_TARGET=http://localhost:5276 bun run dev --port 5176
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5276 ADMIN_LOGIN=… ADMIN_PASSWORD=… [BASE_URL=http://localhost:5176 SHOT_DIR=/tmp] bun scripts/dev/milestone-accept-e2e.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5276';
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

const PW = 'E2e-Local-2026';
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const stamp = Date.now().toString(36).slice(-5);
const vnToday = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

// ---------- Chuẩn bị: PM (quản lý dự án), Mem (thành viên); dự án nội bộ P ----------
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `NV mốc ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Mốc đội ${stamp}`, code: `MS${stamp}` })).body;
let seq = 1;
const mkEmp = async (name: string, user: string, roles: string[]) => {
  const e = (await json(admin, 'POST', '/api/org/employees', { code: `MS${seq++}${stamp}`.slice(0, 20), fullName: name, email: `${user}@e2e.test`, phone: null,
    dateOfBirth: null, departmentId: dept, positionId: pos.id ?? pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
  const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { e, user, cookie: await login(user, PW) };
};
const PM = await mkEmp('Quản Lý Mốc', `e2e.ms.pm.${stamp}`, ['employee', 'manager']);
const Mem = await mkEmp('Thành Viên Mốc', `e2e.ms.mem.${stamp}`, ['employee']);
ok('2 nhân viên đăng nhập', !!PM.cookie && !!Mem.cookie);
const pr = await json(PM.cookie, 'POST', '/api/projects', { code: `MS${stamp}`.toUpperCase(), name: `Mốc ${stamp}`, kind: 'Internal', sequential: false, memberIds: [Mem.e.id] });
const P = (pr.body?.id ?? pr.body) as string;
ok('Tạo dự án', !!P, pr);
const code = `MS${stamp}`.toUpperCase();
const mkMs = async (title: string, note?: string) => (await json(PM.cookie, 'POST', `/api/projects/${P}/milestones`, { title, note })).body as string;
const mkTasks = async (mid: string, n: number) => { for (let i = 1; i <= n; i++) await json(PM.cookie, 'POST', `/api/projects/${P}/tasks`, { title: `Việc ${i} của mốc`, milestoneId: mid }); };
const accept = (mid: string, b: Record<string, unknown> = {}, who = PM.cookie) => json(who, 'POST', `/api/projects/milestones/${mid}/accept`, { acceptedOn: vnToday, ...b });
// Trình duyệt đăng nhập cùng tài khoản PM có thể làm phiên API của script hết hạn (401) → đăng nhập lại rồi đọc.
const ms = async (mid: string): Promise<any> => {
  let r = await json(PM.cookie, 'GET', `/api/projects/${P}`);
  if (r.status === 401) { PM.cookie = await login(PM.user, PW); r = await json(PM.cookie, 'GET', `/api/projects/${P}`); }
  return (r.body.milestones as any[]).find((m) => m.id === mid);
};

// ---------- Mốc còn 2 việc mở ----------
const m1 = await mkMs('Bàn giao MVP', 'Ghi chú kế hoạch');
await mkTasks(m1, 2);
ok('Mốc có tasksOpen = 2', (await ms(m1)).tasksOpen === 2);
ok('Thành viên nghiệm thu → 403 (quyền kiểm trước việc mở)', (await accept(m1, {}, Mem.cookie)).status === 403);
const c1 = await accept(m1, { note: 'Khách ký biên bản' });
ok('Không force → 409 "Mốc còn 2 việc chưa xong"', c1.status === 409 && c1.body?.detail === 'Mốc còn 2 việc chưa xong', c1);
ok('409 có openTasks = 2 + tasks (code, title)', c1.body?.openTasks === 2 && c1.body?.tasks?.length === 2
  && c1.body.tasks[0].code === `${code}-1` && c1.body.tasks[0].title === 'Việc 1 của mốc', c1.body);
ok('force: false tường minh → vẫn 409', (await accept(m1, { force: false })).status === 409);
ok('Mốc vẫn Chưa nghiệm thu, ghi chú giữ nguyên', (await ms(m1)).status === 'Open' && (await ms(m1)).note === 'Ghi chú kế hoạch');
ok('Ngày tương lai + force → 400 (kiểm tra cũ vẫn chạy)', (await accept(m1, { force: true, acceptedOn: '2999-01-01' })).status === 400);
const f1 = await accept(m1, { note: 'Khách ký biên bản', force: true });
const a1 = await ms(m1);
ok('force: true → 204, Đã nghiệm thu', f1.status === 204 && a1.status === 'Accepted', f1);
ok('Ghi chú nối dòng tự động', a1.note === 'Khách ký biên bản\n(Nghiệm thu khi còn 2 việc chưa xong)', a1.note);

// ---------- force không ghi chú → nối vào ghi chú cũ của mốc ----------
const m2 = await mkMs('Giai đoạn 2', 'Kế hoạch GĐ2');
await mkTasks(m2, 1);
ok('force không ghi chú → 204 + nối vào ghi chú cũ', (await accept(m2, { force: true })).status === 204
  && (await ms(m2)).note === 'Kế hoạch GĐ2\n(Nghiệm thu khi còn 1 việc chưa xong)', (await ms(m2)).note);

// ---------- 12 việc mở → liệt kê 10 ----------
const m3 = await mkMs('Lớn');
await mkTasks(m3, 12);
const c3 = await accept(m3);
ok('12 việc mở → 409 openTasks 12, tasks 10', c3.status === 409 && c3.body?.openTasks === 12 && c3.body?.tasks?.length === 10, c3.body);

// ---------- Mốc không có việc mở → như cũ ----------
const m4 = await mkMs('Không việc', 'Giữ nguyên');
const a4 = await accept(m4);
ok('Mốc không còn việc mở → 204, ghi chú không đổi', a4.status === 204 && (await ms(m4)).status === 'Accepted' && (await ms(m4)).note === 'Giữ nguyên', a4);
const m5 = await mkMs('Việc đã xong');
const t5 = (await json(PM.cookie, 'POST', `/api/projects/${P}/tasks`, { title: 'Việc xong', milestoneId: m5 })).body;
const doneCol = ((await json(PM.cookie, 'GET', `/api/projects/${P}`)).body.columns as any[]).find((c) => c.isDone).id;
const mv = await json(PM.cookie, 'POST', `/api/projects/tasks/${t5?.id ?? t5}/move`, { columnId: doneCol, rank: 1 });
ok('Việc gắn mốc đã sang cột hoàn thành', (await ms(m5)).tasksOpen === 0 && (await ms(m5)).tasksDone === 1, mv);
const a5 = await accept(m5, { note: 'OK' });
ok('Mốc chỉ còn việc đã xong → 204, không nối ghi chú', a5.status === 204 && (await ms(m5)).note === 'OK', a5);

// ---------- Chrome: hộp thoại cảnh báo (nút có nhãn loading ẩn → so bằng includes) ----------
if (process.env.BASE_URL) {
  const { launch } = await import('./cdp');
  const shotDir = process.env.SHOT_DIR ?? tmpdir();
  const m6 = await mkMs('Bàn giao bản thử');
  await mkTasks(m6, 2);
  const m7 = await mkMs('Không còn việc');
  const b = await launch(9276, `${tmpdir()}/e2e276-chrome-${stamp}`, 1280, 860);
  try {
    ok('Chrome đăng nhập PM', (await b.login(PM.user, PW)) === 200);
    // Đọc mốc bằng phiên của trình duyệt (đăng nhập lại ở script sẽ làm phiên trình duyệt hết hạn).
    const msUi = async (mid: string): Promise<any> => (await b.evalJs(`fetch('/api/projects/${P}').then(r => r.json())`) as any).milestones.find((m: any) => m.id === mid);
    await b.go(`${process.env.BASE_URL}/projects/${P}?tab=milestones`, 3500);
    const clickAccept = (title: string) => b.evalJs(`(() => { const row = [...document.querySelectorAll('[data-testid=milestone-row]')].find(r => r.textContent.includes(${JSON.stringify(title)}));
      const btn = row && [...row.querySelectorAll('button')].find(x => x.textContent.includes('Nghiệm thu')); btn?.click(); return !!btn; })()`);
    ok('Bấm Nghiệm thu mốc còn 2 việc', await clickAccept('Bàn giao bản thử'));
    await b.sleep(1500);
    const warn = await b.evalJs(`document.querySelector('[data-testid=milestone-open-tasks]')?.textContent ?? ''`) as string;
    ok('Hộp thoại có cảnh báo + 2 việc', warn.includes('Mốc còn 2 việc chưa xong') && warn.includes(`${code}-`) && warn.includes('Việc 2 của mốc'), warn);
    const btns = await b.evalJs(`[...document.querySelectorAll('[role=dialog] button')].map(x => x.textContent.trim())`) as string[];
    ok('Nút "Vẫn nghiệm thu" thay cho "Xác nhận nghiệm thu"', btns.some((x) => x.includes('Vẫn nghiệm thu')) && !btns.some((x) => x.includes('Xác nhận nghiệm thu')), btns);
    await b.shot(`${shotDir}/test-276-canh-bao.png`);
    await b.evalJs(`[...document.querySelectorAll('[role=dialog] button')].find(x => x.textContent.includes('Vẫn nghiệm thu')).click()`);
    await b.sleep(2000);
    const a6 = await msUi(m6);
    ok('UI "Vẫn nghiệm thu" → Đã nghiệm thu + ghi chú tự nối', a6.status === 'Accepted' && a6.note === '(Nghiệm thu khi còn 2 việc chưa xong)', a6);
    await b.shot(`${shotDir}/test-276-da-nghiem-thu.png`);
    ok('Bấm Nghiệm thu mốc không còn việc', await clickAccept('Không còn việc'));
    await b.sleep(1200);
    const none = await b.evalJs(`!document.querySelector('[data-testid=milestone-open-tasks]') && [...document.querySelectorAll('[role=dialog] button')].some(x => x.textContent.includes('Xác nhận nghiệm thu'))`);
    ok('Mốc không còn việc → không cảnh báo, nút "Xác nhận nghiệm thu"', none === true);
    await b.evalJs(`[...document.querySelectorAll('[role=dialog] button')].find(x => x.textContent.includes('Xác nhận nghiệm thu')).click()`);
    await b.sleep(2000);
    ok('UI nghiệm thu như cũ → Đã nghiệm thu', (await msUi(m7)).status === 'Accepted');
    // Realtime (SignalR) không dựng trong script → bỏ lỗi kết nối hub.
    const jsErr = b.errors.filter((e) => !/negotiation|start the connection|502/.test(e));
    ok('Không lỗi JS', jsErr.length === 0, jsErr);
  } finally { b.close(); }
}

console.log(`\n${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
