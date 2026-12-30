// E2E TEST-351: "Mức dùng AI" → "Danh sách phiên" khoá link mã việc khi người xem không có quyền xem dự án; mở thẳng URL không quyền
// thấy thông báo, không sang trang đăng nhập. Ghi lại mọi response 401 khi bấm / mở (tái hiện lỗi bị đá về đăng nhập).
// CHỈ DB tạm. Api (backend/): env ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://localhost:5291
//   'ConnectionStrings__Default=Host=127.0.0.1;Port=55461;Database=e2e;Username=e2e;Password=e2e' Seed__AdminEmail=… Seed__AdminPassword=…
//   Chat__InternalKey=<khoá ≥ 32 ký tự> Telegram__ApiUrl=http://127.0.0.1:9 Firebase__CredentialsPath= Smtp__Host=127.0.0.1 Smtp__Port=1 dotnet run --project src/OfficeHub.Api --no-launch-profile
// Vite (frontend/): VITE_API_TARGET=http://localhost:5291 bunx vite --port 5191 --strictPort
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5291 BASE_URL=http://localhost:5191 ADMIN_LOGIN=… ADMIN_PASSWORD=… INTERNAL_KEY=… bun scripts/dev/ai-usage-lock-e2e.ts
// Không bật Realtime → lỗi kết nối hub bị bỏ qua.
import { BASE, launch } from './cdp';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5291';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const INTERNAL_KEY = process.env.INTERNAL_KEY ?? '';
if (!INTERNAL_KEY) throw new Error('Thiếu INTERNAL_KEY (= Chat__InternalKey của Api tạm)');
const SHOTS = process.env.SHOTS_DIR;
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 600) : ''}`);
};
const cookieOf = (r: Response, name: string) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => c.startsWith(name + '=')).at(-1) ?? '';
let cookieAdmin = '';
const json = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any, cookie: cookieOf(r, 'officehub.auth') };
};
const login = async (user: string, password: string) => (await json('', 'POST', '/api/auth/login', { login: user, password }));

const first = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
cookieAdmin = first.cookie;
const setup = await json(cookieAdmin, 'POST', '/api/auth/2fa/setup', {});
cookieAdmin = setup.cookie || cookieAdmin;
const secret = setup.body?.sharedKey as string;
if (!secret) throw new Error('Cần DB mới (admin chưa bật 2FA)');
const enabled = await json(cookieAdmin, 'POST', '/api/auth/2fa/enable', { code: totp(secret) });
cookieAdmin = enabled.cookie || cookieAdmin;

const PW = 'E2e-Local-2026';
const stamp = Date.now().toString(36).slice(-5).toUpperCase();
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const pos = (await json(cookieAdmin, 'POST', '/api/org/positions', { name: `NV ${stamp}`, level: 7, financePermissions: 0 })).body;
const mkDept = async (code: string) => (await json(cookieAdmin, 'POST', '/api/org/departments', { name: `Phòng ${code} ${stamp}`, code: `${code}${stamp}` })).body;
const deptA = await mkDept('LA'), deptB = await mkDept('LB');
const mkEmp = async (code: string, name: string, departmentId: string) => {
  const user = `e2e.lock.${code.toLowerCase()}.${stamp}`;
  const e = (await json(cookieAdmin, 'POST', '/api/org/employees', { code: `${code}${stamp}`, fullName: name, email: `${user}@e2e.test`, phone: null, dateOfBirth: null,
    departmentId, positionId: pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body?.employee;
  if (!e) throw new Error(JSON.stringify({ pos, departmentId }));
  const acc = (await json(cookieAdmin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
  const c = (await login(user, acc.tempPassword)).cookie;
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  const cookie = (await login(user, PW)).cookie;
  const userId = (await json(cookie, 'GET', '/api/auth/me')).body?.id as string;
  return { id: e.id as string, user, cookie, userId };
};
const member = await mkEmp('LM', 'Thành Viên', deptB);
const outsider = await mkEmp('LO', 'Người Ngoài', deptB);
const viaDept = await mkEmp('LD', 'Nhân Viên Phòng', deptA);
const adminId = (await json(cookieAdmin, 'GET', '/api/auth/me')).body.id as string;

const mkProject = async (code: string, name: string, memberIds: string[], departmentIds: string[]) => {
  const id = (await json(cookieAdmin, 'POST', '/api/projects', { code: `${code}${stamp}`, name, kind: 'Internal', startOn: today, memberIds, departmentIds, sequential: false })).body as string;
  const task = (await json(cookieAdmin, 'POST', `/api/projects/${id}/tasks`, { title: `Việc của ${name}` })).body as string;
  return { id, task, code: `${code}${stamp}-1` };
};
const secretP = await mkProject('BI', 'Dự án kín', [member.id], [deptA]);
const openP = await mkProject('MO', 'Dự án của người ngoài', [outsider.id], []);
const gone = { id: crypto.randomUUID(), task: crypto.randomUUID(), code: `XOA${stamp}-1` };
ok('dựng 2 dự án + việc', [secretP.id, secretP.task, openP.id, openP.task].every((x) => typeof x === 'string'), [secretP, openP]);

// Phiên có mã việc nhưng thiếu id dự án / việc: canOpenTask = false → vẫn khoá, kể cả với admin.
const noId = { id: null, task: null, code: `KHONGID${stamp}-1` };
const sessions = [secretP, openP, gone, noId].map((p, i) => ({
  sourceId: `s${i}-${stamp}`, kind: 'task', executor: 'claude', status: 'done', taskId: p.task, projectId: p.id, taskCode: p.code,
  startedAt: new Date(Date.now() - (i + 2) * 60_000).toISOString(), finishedAt: new Date(Date.now() - (i + 1) * 60_000).toISOString(),
  turns: 1, costUsd: 0.5, models: [{ model: 'claude-opus-5-5', inputTokens: 100, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.5 }],
}));
for (const userId of [member.userId, outsider.userId, viaDept.userId, adminId]) {
  const r = await fetch(`${API}/api/audit/internal/ai-usage`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Internal-Key': INTERNAL_KEY }, body: JSON.stringify({ userId, sessions }) });
  if (r.status !== 200) throw new Error(`Ghi phiên lỗi ${r.status}`);
}

const flags = async (cookie: string, query: string) => {
  const r = await json(cookie, 'GET', `/api/ai-usage/sessions${query}`);
  const items = (r.body?.items ?? r.body) as { taskCode: string; canOpenTask: boolean }[];
  return [secretP, openP, gone].map((p) => items.find((s) => s.taskCode === p.code)?.canOpenTask);
};
const expectFlags = async (name: string, cookie: string, expected: boolean[]) => {
  const paged = await flags(cookie, '?page=1'), plain = await flags(cookie, '');
  ok(`API ${name}: canOpenTask [kín, của người ngoài, đã xoá] = ${expected} (phân trang + mảng)`,
    JSON.stringify(paged) === JSON.stringify(expected) && JSON.stringify(plain) === JSON.stringify(expected), { paged, plain });
};
await expectFlags('người ngoài', outsider.cookie, [false, true, false]);
await expectFlags('thành viên', member.cookie, [true, false, false]);
await expectFlags('phòng ban tham gia', viaDept.cookie, [true, false, false]);
await expectFlags('admin', cookieAdmin, [true, true, false]);
ok('GET dự án không có quyền → 404', (await json(outsider.cookie, 'GET', `/api/projects/${secretP.id}`)).status === 404);

const until = async (br: Awaited<ReturnType<typeof launch>>, expr: string, ms = 8000) => {
  for (let t = 0; t < ms; t += 200) { if (await br.evalJs(expr).catch(() => false)) return true; await br.sleep(200); }
  return false;
};
const open = async (port: number, width = 1440, height = 900) => {
  const br = await launch(port, `${tmpdir()}/officehub-lock-${port}-${Date.now()}`, width, height);
  const unauthorized: string[] = [];
  await br.send('Network.enable');
  br.on('Network.responseReceived', (p) => { if (p.response.status === 401) unauthorized.push(p.response.url.replace(BASE, '')); });
  return { br, unauthorized };
};
const CLICK_TAB = `(() => { const t = document.querySelector('[data-testid="ai-usage-tab-trigger"]'); t.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); t.click(); return true; })()`;
const ROWS = `document.querySelectorAll('[data-testid="ai-usage-session-row"]').length === 4`;
const link = (code: string) => `[...document.querySelectorAll('[data-testid="ai-usage-session-row"] a')].find(a => a.innerText === '${code}')`;
const locked = (code: string) => `[...document.querySelectorAll('[data-testid="ai-usage-task-locked"]')].find(a => a.innerText.trim() === '${code}')`;
const usage = async (br: Awaited<ReturnType<typeof launch>>, asUser = '') => {
  await br.go(`${BASE}/ai-access?tab=usage${asUser}`, 2000);
  return until(br, ROWS);
};

const run = async (port: number, name: string, user: string, password: string, code: string | null, canOpen: typeof secretP[], cannot: typeof secretP[]) => {
  const { br, unauthorized } = await open(port);
  const own = code === null ? '' : `&user=${adminId}`;
  try {
    await br.go(`${BASE}/login`, 1500);
    const status = await br.evalJs(`fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:${JSON.stringify(user)},password:${JSON.stringify(password)}})}).then(r=>r.status)`);
    if (code !== null) await br.evalJs(`fetch('/api/auth/login/2fa',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:'${totp(code)}',isRecoveryCode:false,rememberMe:true})}).then(r=>r.status)`);
    ok(`${name}: đăng nhập`, status === (code === null ? 200 : 403), status);
    unauthorized.length = 0;
    ok(`${name}: danh sách 4 phiên`, await usage(br, own));
    for (const p of cannot) {
      ok(`${name}: ${p.code} có ổ khoá, không phải link`, await br.evalJs(`!!${locked(p.code)} && !!${locked(p.code)}.querySelector('svg') && !${link(p.code)}`));
      const before = await br.evalJs('location.href');
      await br.evalJs(`(${locked(p.code)}.click(), true)`);
      await br.sleep(800);
      ok(`${name}: bấm ${p.code} không đi đâu`, (await br.evalJs('location.href')) === before);
    }
    ok(`${name}: phiên thiếu id (${noId.code}) có ổ khoá, không phải link`, await br.evalJs(`!!${locked(noId.code)} && !!${locked(noId.code)}.querySelector('svg') && !${link(noId.code)}`));
    for (const p of canOpen) {
      await usage(br, own);
      await br.evalJs(`(${link(p.code)}.click(), true)`);
      const opened = await until(br, `location.pathname === '/projects/${p.id}' && !!document.querySelector('[role="dialog"]') && document.querySelector('[role="dialog"]').innerText.toUpperCase().includes('${p.code}')`);
      await br.sleep(1500);
      ok(`${name}: bấm ${p.code} mở đúng việc, không sang đăng nhập`, opened && !(await br.evalJs('location.pathname') as string).startsWith('/login'), await br.evalJs('location.href'));
    }
    for (const p of cannot) {
      await br.go(`${BASE}/projects/${p.id}?task=${p.task}`, 2500);
      const shown = await until(br, `document.querySelector('[data-testid="project-unavailable"]')?.innerText.includes('Dự án không tồn tại hoặc bạn không có quyền xem')`);
      ok(`${name}: mở thẳng URL ${p.code} → thông báo + nút quay lại, không sang đăng nhập`, shown && (await br.evalJs('location.pathname')) === `/projects/${p.id}`, await br.evalJs('location.href'));
      if (SHOTS && port === 9461 && p === secretP) await br.shot(`${SHOTS}/3-direct-url.png`);
      await br.evalJs(`(document.querySelector('[data-testid="project-unavailable"] a').click(), true)`);
      ok(`${name}: nút quay lại → /projects`, await until(br, `location.pathname === '/projects'`));
    }
    ok(`${name}: không có response 401 nào`, unauthorized.length === 0, unauthorized);
    console.log(`  401 (${name}): ${unauthorized.length ? unauthorized.join(', ') : 'không có'}`);
  } finally { br.close(); }
};

await run(9461, 'người ngoài', outsider.user, PW, null, [openP], [secretP, gone]);
await run(9462, 'thành viên', member.user, PW, null, [secretP], [openP, gone]);
await run(9463, 'phòng ban tham gia', viaDept.user, PW, null, [secretP], [openP, gone]);
await new Promise((r) => setTimeout(r, 31_000));
await run(9464, 'admin', ADMIN_LOGIN, ADMIN_PASSWORD, secret, [secretP, openP], [gone]);

if (SHOTS) {
  for (const [port, width, height, dark, file] of [[9465, 1440, 900, false, '1-lock-light'], [9466, 1440, 900, true, '2-lock-dark']] as const) {
    const { br } = await open(port, width, height);
    try {
      await br.go(`${BASE}/login`, 1500);
      await br.evalJs(`fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'${outsider.user}',password:'${PW}'})}).then(r=>r.status)`);
      await br.evalJs(`fetch('/api/me/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({theme:'${dark ? 'dark' : 'light'}'})}).then(r=>r.status)`);
      await usage(br);
      await br.evalJs(`(document.documentElement.classList.toggle('dark', ${dark}), ${locked(secretP.code)}.scrollIntoView({ block: 'center' }), true)`);
      const box = await br.evalJs(`(() => { const b = ${locked(secretP.code)}.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`) as { x: number; y: number };
      await br.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
      ok(`${file}: trỏ vào ổ khoá → tooltip`, await until(br, `document.body.innerText.includes('Bạn không có quyền xem dự án này')`, 3000));
      await br.sleep(400);
      await br.shot(`${SHOTS}/${file}.png`);
    } finally { br.close(); }
  }
}

console.log(`\n${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
