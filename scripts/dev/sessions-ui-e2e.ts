// E2E TEST-357: thẻ "Thiết bị đăng nhập" ở Hồ sơ cá nhân, 2 Chrome cùng một tài khoản.
// TẠO TÀI KHOẢN THẬT → CHỈ chạy trên DB tạm (Api + Vite chạy sẵn, admin seed chưa bật 2FA hoặc khoá còn trong tmpdir):
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5271 BASE_URL=http://localhost:5191 PG_CONTAINER=e2e357-pg ADMIN_LOGIN=… ADMIN_PASSWORD=… \
//   SHOT_DIR=… bun scripts/dev/sessions-ui-e2e.ts
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { $ } from 'bun';
import { launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5271';
const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const PG = process.env.PG_CONTAINER ?? 'e2e357-pg';
const SHOTS = process.env.SHOT_DIR ?? join(tmpdir(), 'e2e357-shots');
const ADMIN = process.env.ADMIN_LOGIN!, ADMIN_PW = process.env.ADMIN_PASSWORD!;
const PW = 'E2e357-User-2026';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (name: string, cond: unknown, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 600) : ''}`);
};

const cookieOf = (r: Response, name: string) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => c.startsWith(name + '=')).at(-1) ?? '';
const call = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any, res: r };
};
const KEYS_FILE = `${tmpdir()}/officehub-e2e-2fa-keys-${new URL(API).port}.json`;
const keys: Record<string, string> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, 'utf8')) : {};
const login = async (user: string, password: string): Promise<string> => {
  const r = await call('', 'POST', '/api/auth/login', { login: user, password });
  if (r.status === 403 && r.body?.title === '2fa_required') {
    const r2 = await call(cookieOf(r.res, 'officehub.2fa'), 'POST', '/api/auth/login/2fa', { code: totp(keys[user]), isRecoveryCode: false, rememberMe: true });
    return cookieOf(r2.res, 'officehub.auth');
  }
  if (r.status !== 200) throw new Error(`Đăng nhập ${user} lỗi ${r.status} ${JSON.stringify(r.body)}`);
  let session = cookieOf(r.res, 'officehub.auth');
  if (r.body?.mustSetupTwoFactor) {
    const s = await call(session, 'POST', '/api/auth/2fa/setup', {});
    session = cookieOf(s.res, 'officehub.auth') || session;
    const e = await call(session, 'POST', '/api/auth/2fa/enable', { code: totp(s.body.sharedKey) });
    if (e.status !== 200) throw new Error(`Không bật được 2FA: ${e.status}`);
    keys[user] = s.body.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
    session = cookieOf(e.res, 'officehub.auth') || session;
  }
  return session;
};

const admin = await login(ADMIN, ADMIN_PW);
const stamp = Date.now().toString(36).slice(-4);
const user = `e2e.ui${stamp}`;
const emp = await call(admin, 'POST', '/api/org/employees', { code: `UI-${stamp}`, fullName: `Thiết bị ${stamp}`, email: `${user}@officehub-e2e.vn`,
  phone: null, dateOfBirth: null, departmentId: null, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null });
if (emp.status >= 300) throw new Error(`Tạo nhân viên lỗi: ${JSON.stringify(emp.body)}`);
const acc = await call(admin, 'POST', `/api/org/employees/${emp.body.employee.id}/account`, { mode: 'password', roles: ['employee'], userName: user });
const temp = await login(user, acc.body.tempPassword);
const changed = await call(temp, 'POST', '/api/auth/change-password', { currentPassword: acc.body.tempPassword, newPassword: PW });
if (changed.status !== 204) throw new Error(`Đổi mật khẩu tạm lỗi ${changed.status}`);
await call(cookieOf(changed.res, 'officehub.auth'), 'POST', '/api/auth/logout');

const sql = async (q: string) => (await $`docker exec ${PG} psql -U e2e -d e2e -tAc ${q}`.text()).trim();
const ageSessions = () => sql(`UPDATE identity.user_sessions SET "SignedInAt" = now() - interval '1 hour' WHERE "UserId" = (SELECT "Id" FROM identity.users WHERE "UserName" = '${user}')`);

const open = (w: number, h: number) => launch(0, mkdtempSync(join(tmpdir(), 'e2e357-chrome-')), w, h);
type Browser = Awaited<ReturnType<typeof open>>;
const a = await open(1280, 900), b = await open(1280, 900);
await b.send('Network.enable');
await b.send('Network.setUserAgentOverride', { userAgent: PHONE });

const q = (s: string) => JSON.stringify(s);
const until = async (br: Browser, expr: string, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; await br.sleep(200))
    if (await br.evalJs(expr).catch(() => false)) return true;
  return false;
};
const exists = (sel: string) => `!!document.querySelector(${q(sel)})`;
const rows = `[...document.querySelectorAll('[data-testid=session-row]')].map(e => e.innerText)`;
const rowCount = (n: number) => `document.querySelectorAll('[data-testid=session-row]').length === ${n}`;
const clickRevokeOne = `[...document.querySelectorAll('[data-testid=session-row] button')][0].click()`;
const click = (br: Browser, sel: string) => br.evalJs(`document.querySelector(${q(sel)}).click()`);
const type = async (br: Browser, sel: string, text: string) => {
  await br.evalJs(`(() => { const el = document.querySelector(${q(sel)}); el.focus(); el.select(); })()`);
  await br.send('Input.insertText', { text });
};
const goto = (br: Browser, path: string) => br.evalJs(`history.pushState({}, '', ${q(path)}); dispatchEvent(new PopStateEvent('popstate'))`);
const profile = async (br: Browser) => {
  await br.go(`${BASE}/profile`, 500);
  return until(br, exists('[data-testid=session-row]'), 30000);
};
const showCard = (br: Browser) => br.evalJs(`document.querySelector('[data-testid=sessions-card]').scrollIntoView({ block: 'center' })`);
const onLoginWithNotice = (br: Browser) => until(br, `location.pathname === '/login' && ${exists('[data-testid=session-ended]')}`);
const uiLogin = async (br: Browser) => {
  await type(br, '#login', user);
  await type(br, '#password', PW);
  await br.evalJs(`document.querySelector('#password').closest('form').requestSubmit()`);
  return until(br, `location.pathname !== '/login'`);
};

try {
  await a.go(`${BASE}/login`, 1500);
  ok('trình duyệt mới: màn đăng nhập không có thông báo phiên kết thúc', await until(a, exists('#login')) && !(await a.evalJs(exists('[data-testid=session-ended]'))));
  ok('A đăng nhập', await uiLogin(a));
  await b.go(`${BASE}/login`, 1500);
  ok('B đăng nhập', await uiLogin(b));

  ok('A thấy thẻ Thiết bị đăng nhập', await profile(a));
  const list = await a.evalJs(rows) as string[];
  ok('đúng 2 phiên, phiên này đứng đầu và có nhãn', list.length === 2 && list[0].includes('Thiết bị này') && !list[1].includes('Thiết bị này') && list[1].includes('iOS'), list);
  ok('hiện IP, lúc đăng nhập, hoạt động gần nhất', /IP .+Đăng nhập \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}.+Hoạt động gần nhất/s.test(list[0]), list[0]);
  ok('hiện 2 / tối đa 5', (await a.evalJs(`document.querySelector('[data-testid=sessions-count]').innerText`)).includes('2 / tối đa 5'));
  ok('có icon điện thoại cho phiên B', await a.evalJs(exists('[data-testid=session-row] [aria-label="Điện thoại"]')));
  ok('B: nhãn Thiết bị này nằm ở phiên iOS', await profile(b) && (await b.evalJs(rows) as string[])[0].match(/iOS[\s\S]*Thiết bị này/));
  await showCard(a);
  await a.shot(join(SHOTS, 'danh-sach-sang.png'));

  await a.evalJs(clickRevokeOne);
  ok('vừa đăng nhập: hộp xác nhận không có ô mật khẩu',
    await until(a, exists('[data-testid=confirm-dialog]')) && !(await a.evalJs(exists('#session-confirm'))));
  await click(a, '[data-testid=confirm-dialog-ok]');
  ok('A còn 1 phiên + toast', await until(a, `${rowCount(1)} && document.body.innerText.includes('Đã đăng xuất thiết bị')`));
  ok('chỉ còn một phiên: ẩn "Đăng xuất mọi thiết bị khác"', !(await a.evalJs(exists('[data-testid=sessions-revoke-others]'))));
  await goto(b, '/');
  ok('B bị đá: request kế tiếp → màn đăng nhập có thông báo', await onLoginWithNotice(b));
  await b.shot(join(SHOTS, 'bi-da-thong-bao.png'));
  ok('B đăng nhập lại được', await uiLogin(b));

  await profile(a);
  await ageSessions();
  await a.evalJs(clickRevokeOne);
  await until(a, exists('[data-testid=confirm-dialog]'));
  await click(a, '[data-testid=confirm-dialog-ok]');
  ok('danh sách cũ (chưa biết phải xác nhận): BE từ chối → mở hộp có ô mật khẩu', await until(a, exists('#session-confirm')));
  await a.evalJs(`[...document.querySelectorAll('[data-testid=session-confirm-dialog] button')].find(x => x.innerText.trim() === 'Huỷ').click()`);
  await until(a, `!${exists('#session-confirm')}`);

  await profile(a);
  await click(a, '[data-testid=sessions-revoke-others]');
  ok('phiên đăng nhập lâu: mở thẳng hộp có ô "Mật khẩu hoặc mã 2FA"',
    await until(a, `${exists('#session-confirm')} && document.body.innerText.includes('Mật khẩu hoặc mã 2FA')`));
  await type(a, '#session-confirm', 'sai-mat-khau');
  await a.evalJs(`document.querySelector('#session-confirm').closest('form').requestSubmit()`);
  ok('sai mật khẩu: lỗi hiện tại ô, hộp vẫn mở', await until(a,
    `document.querySelector('[data-testid=session-confirm-dialog]')?.innerText.includes('Nhập đúng mật khẩu')`));
  await a.shot(join(SHOTS, 'sai-mat-khau.png'));
  ok('B vẫn còn phiên sau lần nhập sai', (await b.evalJs(`fetch('/api/auth/me').then(r => r.status)`)) === 200);
  await type(a, '#session-confirm', PW);
  await a.evalJs(`document.querySelector('#session-confirm').closest('form').requestSubmit()`);
  ok('đúng mật khẩu: đăng xuất mọi thiết bị khác + toast',
    await until(a, `${rowCount(1)} && !${exists('#session-confirm')} && document.body.innerText.includes('Đã đăng xuất 1 thiết bị khác')`));
  await b.go(`${BASE}/profile`, 500);
  ok('B tải lại trang → màn đăng nhập có thông báo', await onLoginWithNotice(b));

  await uiLogin(b);
  await profile(a);
  for (const [name, scheme] of [['375-sang', 'light'], ['375-toi', 'dark']] as const) {
    await a.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await a.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    await a.evalJs(`document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add('${scheme}')`);
    await a.sleep(500);
    await showCard(a);
    await a.sleep(300);
    ok(`${name}: thẻ không tràn ngang`, await a.evalJs(`(() => { const c = document.querySelector('[data-testid=sessions-card]'); return c.getBoundingClientRect().right <= 375 && c.scrollWidth <= c.clientWidth; })()`));
    await a.shot(join(SHOTS, `${name}.png`));
  }

  await b.evalJs(`fetch('/api/auth/me')`);
  await a.go(`${BASE}/login`, 1500);
  await a.evalJs(`fetch('/api/auth/logout', { method: 'POST' })`);
  await b.go(`${BASE}/profile`, 500);
  await until(b, exists('[data-testid=sessions-card]'), 30000);
  await b.evalJs(`document.querySelector('[data-sidebar=footer] button')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))`);
  const hasMenu = await until(b, `[...document.querySelectorAll('[role=menuitem]')].some(x => x.innerText.includes('Đăng xuất'))`, 5000);
  if (hasMenu) {
    await b.evalJs(`[...document.querySelectorAll('[role=menuitem]')].find(x => x.innerText.includes('Đăng xuất')).click()`);
    await until(b, exists('[data-testid=confirm-dialog]'), 2000);
    await b.evalJs(`document.querySelector('[data-testid=confirm-dialog-ok]')?.click()`);
    ok('tự đăng xuất: màn đăng nhập không báo phiên bị kết thúc',
      await until(b, `location.pathname === '/login' && ${exists('#login')}`) && !(await b.evalJs(exists('[data-testid=session-ended]'))));
  } else ok('mở được menu người dùng để đăng xuất', false);
} finally {
  a.close();
  b.close();
}
console.log(`\n${pass} đạt, ${fail} lỗi. Ảnh: ${SHOTS}`);
process.exit(fail ? 1 : 0);
