import { BASE, launch } from './cdp';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5341';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const SHOTS = process.env.SHOTS_DIR;
const REPORT_ONLY = process.env.REPORT_ONLY === '1';
const POLLING = [/\/api\/projects\/activity\b/];
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 800) : ''}`);
};
const KEYS_FILE = `${tmpdir()}/officehub-e2e-2fa-keys-${new URL(API).port}.json`;
const keys: Record<string, string> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, 'utf8')) : {};
const cookieOf = (r: Response, name: string) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => c.startsWith(name + '=')).at(-1) ?? '';
const login = async (user: string, password: string): Promise<string> => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: user, password }) });
  const body = await r.json().catch(() => null) as any;
  if (r.status === 403 && body?.title === '2fa_required') {
    const r2 = await fetch(`${API}/api/auth/login/2fa`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieOf(r, 'officehub.2fa') },
      body: JSON.stringify({ code: totp(keys[user]), isRecoveryCode: false, rememberMe: true }) });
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
    await post('/api/auth/2fa/enable', { code: totp(s.body?.sharedKey ?? '') });
    keys[user] = s.body.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
  }
  return cookie;
};
const json = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
const PW = 'E2e-Local-2026';
const stamp = Date.now().toString(36).slice(-5);

const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `NV RQ ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Phòng RQ ${stamp}`, code: `RQ${stamp}` })).body;
const mkEmp = async (code: string, name: string, user: string | null, roles: string[], managerId: string | null = null) => {
  const e = (await json(admin, 'POST', '/api/org/employees', { code, fullName: name, email: `${code.toLowerCase()}@e2e.test`, phone: null, dateOfBirth: '1995-04-12',
    departmentId: dept, positionId: pos, managerId, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: 'Kỹ sư' })).body.employee;
  if (!user) return { e, cookie: '' };
  const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { e, cookie: await login(user, PW) };
};
const Boss = await mkEmp(`RB${stamp}`, 'Quản Lý Yêu Cầu', `e2e.rq.boss.${stamp}`, ['employee', 'hr', 'manager', 'admin']);
const Sub = await mkEmp(`RS${stamp}`, 'Cấp Dưới Yêu Cầu', null, [], Boss.e.id);
const projRes = (await json(Boss.cookie, 'POST', '/api/projects', { code: `RQ${stamp}`, name: `Dự án RQ ${stamp}`, kind: 'Internal', memberIds: [Sub.e.id], sequential: false })).body;
const projectId = typeof projRes === 'string' ? projRes : projRes?.id;
ok('dựng dữ liệu: phòng ban, chức vụ, HR + admin có hồ sơ, cấp dưới có quản lý, dự án', !!Boss.cookie && !!Sub.e?.id && !!projectId, { projRes });

type Req = { url: string; type: string };
let reqs: Req[] = [];
const br = await launch(9441, `${tmpdir()}/officehub-rq-${Date.now()}`, 1440, 900);
await br.send('Network.enable');
br.on('Network.requestWillBeSent', (p) => {
  if ((p.type === 'Fetch' || p.type === 'XHR') && p.request.method === 'GET' && p.request.url.includes('/api/')) reqs.push({ url: p.request.url.replace(/^https?:\/\/[^/]+/, ''), type: p.type });
});
const [cname, ...cval] = Boss.cookie.split('=');
await br.go('about:blank', 300);
await br.send('Network.setCookie', { name: cname, value: cval.join('='), domain: 'localhost', path: '/', httpOnly: true });

const settle = async (maxMs = 20_000, quietMs = 2_500) => {
  const start = Date.now();
  let last = reqs.length, quietSince = Date.now();
  while (Date.now() - start < maxMs) {
    await br.sleep(250);
    if (reqs.length !== last) { last = reqs.length; quietSince = Date.now(); }
    else if (Date.now() - quietSince >= quietMs) break;
  }
};
const dupes = (list: Req[]) => {
  const counts = new Map<string, number>();
  for (const r of list) if (!POLLING.some((re) => re.test(r.url))) counts.set(r.url, (counts.get(r.url) ?? 0) + 1);
  return [...counts].filter(([, n]) => n > 1).map(([u, n]) => `${u} ×${n}`);
};
const clickAt = async (sel: string) => {
  const p = await br.evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`) as { x: number; y: number } | null;
  if (!p) return false;
  for (const type of ['mousePressed', 'mouseReleased']) await br.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  return true;
};
const until = async (expr: string, ms = 10_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await br.evalJs(expr).catch(() => false)) return true; await br.sleep(200); }
  return false;
};
const spaGo = (path: string) => br.evalJs(`history.pushState({}, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate'))`);

const PAGES: [string, string][] = [
  ['Tổng quan', '/'],
  ['Nhân viên', '/employees'],
  ['Chi tiết dự án', `/projects/${projectId}`],
  ['Tài sản', '/assets'],
  ['Kinh doanh', '/sales'],
  ['Hợp đồng lao động', '/contracts'],
  ['Phòng họp', '/meetings'],
];
const summary: string[] = [];
try {
  for (const [label, path] of PAGES) {
    await br.go('about:blank', 200);
    reqs = [];
    await br.go(`${BASE}${path}`, 500);
    await settle();
    const d = dupes(reqs);
    summary.push(`${label} (${path}): ${reqs.length} GET /api`);
    ok(`${label}: không API GET nào bị gọi trùng trong một lần tải trang (${reqs.length} request)`, d.length === 0, d);
    if (path === '/employees') {
      const full = reqs.filter((r) => /^\/api\/org\/employees(\?|$)/.test(r.url) && !/[?&]page=/.test(r.url));
      ok('/employees: không có request danh sách nhân viên không phân trang', full.length === 0, full.map((r) => r.url));
      ok('/employees: URL danh sách không có dấu ? / & thừa', !reqs.some((r) => /\?&|\?$|&&/.test(r.url)), reqs.map((r) => r.url).filter((u) => u.includes('/api/org/employees')));
      if (SHOTS) await br.shot(`${SHOTS}/t341-1-employees.png`);
    }
    if (path.startsWith('/projects/')) ok('chi tiết dự án: không tải cả danh sách nhân viên', !reqs.some((r) => /^\/api\/org\/employees(\?|$)/.test(r.url)), reqs.map((r) => r.url));
  }

  await br.go(`${BASE}/employees`, 500);
  await settle();
  reqs = [];
  await spaGo('/meetings');
  await settle(8_000, 1_500);
  reqs = [];
  await spaGo('/employees');
  await settle(8_000, 1_500);
  ok('quay lại /employees trong 60 giây: không tải lại phòng ban / chức vụ', !reqs.some((r) => /^\/api\/org\/(departments|positions)$/.test(r.url)), reqs.map((r) => r.url));

  await br.go(`${BASE}/employees/${Sub.e.id}`, 500);
  await settle();
  reqs = [];
  await clickAt('[data-testid="employee-edit"]');
  ok('sửa nhân viên: mở hộp thoại mới tải danh sách nhân viên / phòng ban / chức vụ', await until(`!!document.querySelector('[role="dialog"] #departmentId')`)
    && (await settle(8_000, 1_500), reqs.some((r) => /^\/api\/org\/employees$/.test(r.url))), reqs.map((r) => r.url));
  ok('sửa nhân viên: phòng ban + quản lý đang chọn hiện đúng sau khi dữ liệu tải xong',
    await until(`document.querySelector('#departmentId')?.textContent.includes('Phòng RQ ${stamp}') && document.querySelector('#managerId')?.textContent.includes('Quản Lý Yêu Cầu')`),
    await br.evalJs(`({ dept: document.querySelector('#departmentId')?.textContent, mgr: document.querySelector('#managerId')?.textContent })`));
  if (SHOTS) await br.shot(`${SHOTS}/t341-2-edit-dialog.png`);
  await br.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await br.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await until(`!document.querySelector('[role="dialog"]')`, 3_000);

  const newDept = `Phòng Mới ${stamp}`;
  await spaGo('/employees?tab=departments');
  await until(`[...document.querySelectorAll('button')].some(b => b.textContent.includes('Thêm phòng ban'))`);
  await br.evalJs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Thêm phòng ban'))?.click()`);
  await until(`!!document.querySelector('#d-name')`);
  await br.evalJs(`(() => { const el = document.querySelector('#d-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(newDept)}); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await br.evalJs(`[...document.querySelectorAll('[role="dialog"] button[type="submit"]')].at(-1)?.click()`);
  await until(`!document.querySelector('#d-name')`);
  await spaGo(`/employees/${Sub.e.id}`);
  await until(`!!document.querySelector('[data-testid="employee-edit"]')`);
  await clickAt('[data-testid="employee-edit"]');
  await until(`!!document.querySelector('[role="dialog"] #departmentId')`);
  await clickAt('#departmentId');
  ok('thêm phòng ban rồi mở lại ô chọn: thấy phòng ban mới ngay (không chờ staleTime)',
    await until(`[...document.querySelectorAll('[role="option"]')].some(o => o.textContent.includes(${JSON.stringify(newDept)}))`),
    await br.evalJs(`[...document.querySelectorAll('[role="option"]')].map(o => o.textContent)`));
} finally {
  br.close();
}
console.log('\nSố request GET /api mỗi lần tải trang:\n  ' + summary.join('\n  '));
console.log(`\n${pass}/${pass + fail} đạt`);
process.exit(fail && !REPORT_ONLY ? 1 : 0);
