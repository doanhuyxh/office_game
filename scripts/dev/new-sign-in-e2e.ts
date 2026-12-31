// E2E TEST-358: thông báo đăng nhập trên thiết bị mới + HR đăng xuất mọi thiết bị của nhân viên (API + giao diện).
// TẠO TÀI KHOẢN THẬT → CHỈ chạy trên DB tạm + SMTP = Mailpit (Api + Vite chạy sẵn, admin seed chưa bật 2FA hoặc khoá còn trong tmpdir):
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5288 BASE_URL=http://localhost:5198 MAILPIT_URL=http://127.0.0.1:18058 \
//   ADMIN_LOGIN=… ADMIN_PASSWORD=… SHOT_DIR=… bun scripts/dev/new-sign-in-e2e.ts
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5288';
const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:18058';
const SHOTS = process.env.SHOT_DIR ?? join(tmpdir(), 'e2e358-shots');
const ADMIN = process.env.ADMIN_LOGIN!, ADMIN_PW = process.env.ADMIN_PASSWORD!;
const PW = 'E2e358-User-2026';
const TITLE = 'Đăng nhập trên thiết bị mới';
mkdirSync(SHOTS, { recursive: true });

const UA = {
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  chromeNext: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  phone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
};

let pass = 0, fail = 0;
const ok = (name: string, cond: unknown, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 600) : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cookieOf = (r: Response, name: string) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => c.startsWith(name + '=')).at(-1) ?? '';
const call = async (cookie: string, method: string, path: string, body?: unknown, ua = UA.chrome) => {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(API + path, {
      method, headers: { cookie, 'content-type': 'application/json', 'user-agent': ua }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 429 && attempt < 6) { await sleep(15000); continue; }
    return { status: r.status, body: await r.json().catch(() => null) as any, res: r };
  }
};
const KEYS_FILE = `${tmpdir()}/officehub-e2e-2fa-keys-${new URL(API).port}.json`;
const keys: Record<string, string> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, 'utf8')) : {};
const login = async (user: string, password = PW, ua = UA.chrome): Promise<string> => {
  const r = await call('', 'POST', '/api/auth/login', { login: user, password }, ua);
  if (r.status === 403 && r.body?.title === '2fa_required') {
    const r2 = await call(cookieOf(r.res, 'officehub.2fa'), 'POST', '/api/auth/login/2fa', { code: totp(keys[user]), isRecoveryCode: false, rememberMe: true }, ua);
    return cookieOf(r2.res, 'officehub.auth');
  }
  if (r.status !== 200) throw new Error(`Đăng nhập ${user} lỗi ${r.status} ${JSON.stringify(r.body)}`);
  let session = cookieOf(r.res, 'officehub.auth');
  if (r.body?.mustSetupTwoFactor) {
    const s = await call(session, 'POST', '/api/auth/2fa/setup', {}, ua);
    session = cookieOf(s.res, 'officehub.auth') || session;
    const e = await call(session, 'POST', '/api/auth/2fa/enable', { code: totp(s.body.sharedKey) }, ua);
    if (e.status !== 200) throw new Error(`Không bật được 2FA cho ${user}: ${e.status}`);
    keys[user] = s.body.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
    session = cookieOf(e.res, 'officehub.auth') || session;
  }
  return session;
};
const logout = (c: string) => call(c, 'POST', '/api/auth/logout');
const status = async (c: string) => (await call(c, 'GET', '/api/auth/me')).status;

const alerts = async (c: string) => ((await call(c, 'GET', '/api/notifications?take=100')).body.items as
  { title: string; body: string; category: string; target: { type: string; params: Record<string, string> } }[]).filter((n) => n.title === TITLE);
const mails = async (email: string) => ((await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}&limit=100`)).json()) as any)
  .messages as { ID: string; Subject: string }[];
const mailText = async (id: string) => ((await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as any).Text as string;
const alertMails = async (email: string) => (await mails(email)).filter((m) => m.Subject.includes(TITLE));
const waitFor = async <T>(get: () => Promise<T>, done: (v: T) => boolean, ms = 30000) => {
  let v = await get();
  for (const end = Date.now() + ms; !done(v) && Date.now() < end; v = await get()) await sleep(1000);
  return v;
};

const admin = await login(ADMIN, ADMIN_PW);
const stamp = Date.now().toString(36).slice(-4);
const adminStart = (await alerts(admin)).length;
const makeEmployee = async (key: string) => {
  const user = `e2e.${key}${stamp}`, email = `${user}@officehub-e2e.vn`;
  const emp = await call(admin, 'POST', '/api/org/employees', { code: `${key}-${stamp}`, fullName: `Nhân viên ${key} ${stamp}`, email,
    phone: null, dateOfBirth: null, departmentId: null, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null });
  if (emp.status >= 300) throw new Error(`Tạo nhân viên lỗi: ${JSON.stringify(emp.body)}`);
  return { user, email, id: emp.body.employee.id as string };
};
const withPassword = async (key: string, roles = ['employee']) => {
  const e = await makeEmployee(key);
  const acc = await call(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: e.user });
  const temp = await login(e.user, acc.body.tempPassword);
  const ch = await call(temp, 'POST', '/api/auth/change-password', { currentPassword: acc.body.tempPassword, newPassword: PW });
  if (ch.status !== 204) throw new Error(`Đổi mật khẩu tạm lỗi ${ch.status}`);
  await logout(cookieOf(ch.res, 'officehub.auth'));
  return { ...e, userId: acc.body.userId as string };
};

const invited = await makeEmployee('inv');
const inv = await call(admin, 'POST', `/api/org/employees/${invited.id}/account`, { mode: 'invite', roles: ['employee'], userName: invited.user });
const invite = (await waitFor(() => mails(invited.email), (m) => m.length > 0))[0];
const link = new URL((await mailText(invite.ID)).match(/https?:\/\/\S+accept-invite\?[^\s)\]"<]+/)![0].replace(/&amp;/g, '&'));
const accepted = await call('', 'POST', '/api/auth/reset-password', { userId: link.searchParams.get('uid'), token: link.searchParams.get('token'), newPassword: PW });
ok('nhận lời mời đặt mật khẩu', inv.status === 200 && accepted.status === 204, [inv.status, accepted.status]);
const first = await login(invited.user);
ok('đăng nhập đầu tiên sau lời mời: không có chuông', (await alerts(first)).length === 0, await alerts(first));

const A = await withPassword('a'), B = await withPassword('b'), bot = await withPassword('bot');
const a1 = await login(A.user);
ok('đăng nhập lại cùng thiết bị, không phiên khác (đã từng đăng nhập): không gửi', (await alerts(a1)).length === 0, await alerts(a1));
await logout(a1);
const a2 = await login(A.user, PW, UA.chromeNext);
ok('trình duyệt lên phiên bản mới, không phiên khác: không gửi', (await alerts(a2)).length === 0, await alerts(a2));

const a3 = await login(A.user, PW, UA.phone);
const second = await alerts(a3);
ok('thiết bị thứ hai → đúng 1 chuông cho chính chủ', second.length === 1, second);
ok('nội dung có thiết bị, IP, giờ VN, lời nhắc', /Safari 18\.1 · iOS \(IP .+\).+lúc \d{2}:\d{2} ngày \d{2}\/\d{2}\/\d{4} \(giờ Việt Nam\)\. Không phải bạn\? Đăng xuất thiết bị đó và đổi mật khẩu\./.test(second[0]?.body ?? ''), second[0]?.body);
const vnHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hourCycle: 'h23' }).format(new Date());
ok('giờ trong nội dung là giờ Việt Nam', second[0]?.body.includes(`lúc ${vnHour}:`), [vnHour, second[0]?.body]);
ok('target mở trang Hồ sơ, mục thiết bị', second[0]?.category === 'new_device_sign_in' && second[0].target.type === 'page' && second[0].target.params.key === 'profile' && second[0].target.params.section === 'sessions', second[0]?.target);
const got = await waitFor(() => alertMails(A.email), (m) => m.length > 0);
ok('email tới chính chủ, có link /profile?section=sessions', got.length === 1 && (await mailText(got[0].ID)).includes('/profile?section=sessions'), got.length);
const b1 = await login(B.user);
ok('người khác không nhận chuông / email', (await alerts(b1)).length === 0 && (await alertMails(B.email)).length === 0 && (await alerts(admin)).length === adminStart);

await logout(a2);
await logout(a3);
const a4 = await login(A.user, PW, UA.firefox);
ok('thiết bị chưa từng thấy, không phiên khác: vẫn gửi', (await alerts(a4)).length === 2, (await alerts(a4)).map((n) => n.body));

await call(admin, 'PUT', `/api/org/employees/${bot.id}/account/bot`, { isBot: true });
await login(bot.user);
const bot2 = await login(bot.user, PW, UA.phone);
await sleep(8000);
ok('tài khoản bot: không chuông, không email', (await alerts(bot2)).length === 0 && (await alertMails(bot.email)).length === 0);

const adminBefore = (await alerts(admin)).length;
const admin2 = await login(ADMIN, ADMIN_PW, UA.phone);
ok('đăng nhập qua bước 2FA trên thiết bị thứ hai cũng gửi', (await alerts(admin2)).length === adminBefore + 1, [adminBefore, (await alerts(admin2)).length]);

const hr = await withPassword('hr', ['employee', 'hr']), mgr = await withPassword('mgr', ['employee', 'manager']), boss = await withPassword('adm', ['employee', 'admin']);
const hrC = await login(hr.user), mgrC = await login(mgr.user);
const d1 = await login(B.user, PW, UA.phone);
const token = async (c: string, user: string, password = PW) => {
  const r = await call(c, 'POST', '/api/auth/access-tokens', { name: 'e2e', expiresInDays: 30, confirm: password });
  if (!r.body?.token) throw new Error(`Tạo token ${user} lỗi ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.token as string;
};
const bearer = async (t: string, method: string, path: string) =>
  (await fetch(API + path, { method, headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' } })).status;
const empToken = await token(b1, B.user), hrToken = await token(hrC, hr.user);
const path = (id: string) => `/api/org/employees/${id}/account/sign-out-all`;

ok('nhân viên gọi endpoint HR → 403', (await call(b1, 'POST', path(A.id))).status === 403);
ok('manager gọi endpoint HR → 403', (await call(mgrC, 'POST', path(B.id))).status === 403);
ok('token AI (của HR) → 403', (await bearer(hrToken, 'POST', path(B.id))) === 403);
ok('HR tự đăng xuất chính mình qua endpoint này → 403', (await call(hrC, 'POST', path(hr.id))).status === 403);
ok('HR (không phải admin) với tài khoản admin → 403', (await call(hrC, 'POST', path(boss.id))).status === 403);
ok('nhân viên không tồn tại → 404', (await call(hrC, 'POST', path(crypto.randomUUID()))).status === 404);
ok('các lần bị từ chối không ngắt phiên nào', (await status(b1)) === 200 && (await status(d1)) === 200);

const baseline = (await alerts(d1)).length;
const out = await call(hrC, 'POST', path(B.id));
ok('HR đăng xuất mọi thiết bị → 204, không trả dữ liệu thiết bị', out.status === 204 && out.body === null, [out.status, out.body]);
ok('mọi phiên của nhân viên → 401', (await status(b1)) === 401 && (await status(d1)) === 401, [await status(b1), await status(d1)]);
ok('token AI của nhân viên vẫn dùng được', (await bearer(empToken, 'GET', '/api/auth/me')) === 200);
ok('phiên của HR và người khác không bị ảnh hưởng', (await status(hrC)) === 200 && (await status(a4)) === 200);
const changes = (await call(admin, 'GET', `/api/audit/changes?entity=AppUser&entityId=${B.userId}`)).body as any[];
const audit = changes.find((c) => JSON.stringify(c).includes('Đăng xuất mọi thiết bị'));
ok('audit: ghi người làm, không có IP / thiết bị', !!audit && audit.userName.includes('Nhân viên hr') && !/Safari|Chrome|127\.0\.0\.1/.test(JSON.stringify(audit)), audit ?? changes);
const back = await login(B.user);
ok('đăng nhập lại bằng thiết bị quen sau khi HR đăng xuất: không thêm thông báo', (await alerts(back)).length === baseline, [baseline, (await alerts(back)).length]);

const open = (w: number, h: number) => launch(0, mkdtempSync(join(tmpdir(), 'e2e358-chrome-')), w, h);
type Browser = Awaited<ReturnType<typeof open>>;
const q = (s: string) => JSON.stringify(s);
const until = async (br: Browser, expr: string, ms = 30000) => {
  for (const end = Date.now() + ms; Date.now() < end; await br.sleep(200))
    if (await br.evalJs(expr).catch(() => false)) return true;
  return false;
};
const exists = (sel: string) => `!!document.querySelector(${q(sel)})`;
const clickAt = async (br: Browser, el: string) => {
  const p = await br.evalJs(`(() => { const r = (${el}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await br.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
};
const byText = (sel: string, text: string) => `[...document.querySelectorAll(${q(sel)})].find((x) => x.innerText.includes(${q(text)}))`;

const U = await withPassword('ui');
const user = await open(1280, 800), boss2 = await open(1280, 900);
try {
  ok('trình duyệt nhân viên đăng nhập', (await user.login(U.user, PW)) === 200);
  await login(U.user, PW, UA.phone);
  await user.go(`${BASE}/`, 500);
  await until(user, exists('[data-testid=notification-unread]'));
  await clickAt(user, `document.querySelector('[data-testid=notification-bell]')`);
  ok('chuông có thông báo đăng nhập thiết bị mới', await until(user, `!!(${byText('[data-testid=notification-item]', TITLE)})`));
  await user.sleep(500);
  await user.shot(join(SHOTS, 'chuong.png'));
  await clickAt(user, byText('[data-testid=notification-item]', 'iOS'));
  ok('bấm chuông → /profile?section=sessions', await until(user, `location.pathname === '/profile' && location.search.includes('section=sessions') && ${exists('[data-testid=session-row]')}`));
  await user.sleep(2500);
  const top = await user.evalJs(`document.querySelector('[data-testid=sessions-card]').getBoundingClientRect().top`);
  ok('thẻ Thiết bị đăng nhập nằm trong khung nhìn', top >= 0 && top < 500, top);
  await user.shot(join(SHOTS, 'the-thiet-bi.png'));

  await boss2.go(`${BASE}/login`, 500);
  const [name, value] = [admin.slice(0, admin.indexOf('=')), admin.slice(admin.indexOf('=') + 1)];
  await boss2.send('Network.setCookie', { name, value, url: BASE, httpOnly: true });
  await boss2.go(`${BASE}/employees/${U.id}`, 500);
  const trigger = `document.querySelector('[data-testid=employee-menu]')`;
  ok('hồ sơ nhân viên có nút thao tác', await until(boss2, `!!${trigger}`));
  await boss2.evalJs(`${trigger}.scrollIntoView({ block: 'center' })`);
  await clickAt(boss2, trigger);
  const item = byText('[role=menuitem]', 'Đăng xuất mọi thiết bị');
  ok('menu có "Đăng xuất mọi thiết bị"', await until(boss2, `!!(${item})`));
  await boss2.sleep(400);
  await boss2.shot(join(SHOTS, 'menu-hr.png'));
  await clickAt(boss2, item);
  ok('mở hộp xác nhận', await until(boss2, exists('[data-testid=confirm-dialog]')));
  await boss2.sleep(400);
  await boss2.shot(join(SHOTS, 'xac-nhan-hr.png'));
  await clickAt(boss2, `document.querySelector('[data-testid=confirm-dialog-ok]')`);
  ok('toast báo đã đăng xuất', await until(boss2, `document.body.innerText.includes('Đã đăng xuất mọi thiết bị của')`));
  await user.evalJs(`history.pushState({}, '', '/'); dispatchEvent(new PopStateEvent('popstate'))`);
  ok('trình duyệt nhân viên về màn đăng nhập', await until(user, `location.pathname === '/login'`));
  const mail = (await waitFor(() => alertMails(U.email), (m) => m.length > 0))[0];
  await user.go(`${MAILPIT}/view/${mail.ID}.html`, 1500);
  await user.shot(join(SHOTS, 'email.png'));
} finally {
  user.close();
  boss2.close();
}

console.log(`\n${pass} đạt, ${fail} lỗi · ảnh: ${SHOTS}`);
process.exit(fail ? 1 : 0);
