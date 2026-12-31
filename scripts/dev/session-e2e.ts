// E2E TEST-356: đăng nhập nhiều thiết bị — phiên theo thiết bị, xem / đá phiên qua API.
// TẠO TÀI KHOẢN THẬT → CHỈ chạy trên DB tạm + SMTP = Mailpit (env Api như security-e2e.ts, Development + Database__MigrateOnStartup=true):
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5256 MAILPIT_URL=http://127.0.0.1:18056 PG_CONTAINER=e2e356-pg bun scripts/dev/session-e2e.ts
// Kiểm cookie cấp trước khi nâng cấp: thêm `UPGRADE=1`, mở Api bản cũ (commit trước 39d8a4df) rồi chạy script; khi script báo chờ thì
// tắt Api cũ, mở Api bản mới trên cùng cổng + DB + DataProtection__KeysPath. Cookie cũ chỉ nằm trong bộ nhớ, không ghi ra tệp.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { $ } from 'bun';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5256';
const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:18056';
const PG = process.env.PG_CONTAINER ?? 'e2e356-pg';
const ADMIN = process.env.ADMIN_LOGIN ?? 'e2e356-admin@officehub-e2e.vn', ADMIN_PW = process.env.ADMIN_PASSWORD ?? 'E2e356-Admin-2026';
const PW = 'E2e356-User-2026', PW2 = 'E2e356-User-2027', PW3 = 'E2e356-User-2028';
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 600) : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sql = async (q: string) => (await $`docker exec ${PG} psql -U e2e -d e2e -tAc ${q}`.text()).trim();

const UA = {
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  phone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
};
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
const login = async (user: string, password: string, ua = UA.chrome, cookie = ''): Promise<string> => {
  const r = await call(cookie, 'POST', '/api/auth/login', { login: user, password }, ua);
  if (r.status === 403 && r.body?.title === '2fa_required') {
    const r2 = await call(cookieOf(r.res, 'officehub.2fa'), 'POST', '/api/auth/login/2fa', { code: totp(keys[user]), isRecoveryCode: false, rememberMe: true }, ua);
    return cookieOf(r2.res, 'officehub.auth');
  }
  if (r.status !== 200) throw new Error(`Đăng nhập ${user} lỗi ${r.status} ${JSON.stringify(r.body)}`);
  let session = cookieOf(r.res, 'officehub.auth');
  if (r.body?.mustSetupTwoFactor) {
    const s = await call(session, 'POST', '/api/auth/2fa/setup', {}, ua);
    session = cookieOf(s.res, 'officehub.auth') || session;
    const e = await call(session, 'POST', '/api/auth/2fa/enable', { code: totp(s.body?.sharedKey ?? '') }, ua);
    if (e.status !== 200) throw new Error(`Không bật được 2FA cho ${user}: ${e.status}`);
    keys[user] = s.body.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
    session = cookieOf(e.res, 'officehub.auth') || session;
  }
  return session;
};
const alive = async (c: string) => (await call(c, 'GET', '/api/auth/me')).status === 200;
const list = async (c: string) => (await call(c, 'GET', '/api/auth/sessions')).body as
  { confirmRequired: boolean; maxDevices: number; sessions: { id: string; browser: string; os: string; ip: string; current: boolean }[] };
const current = async (c: string) => (await list(c)).sessions.find((s) => s.current)!.id;
const ageSessions = (user: string) => sql(`UPDATE identity.user_sessions SET "SignedInAt" = now() - interval '1 hour' WHERE "UserId" = (SELECT "Id" FROM identity.users WHERE "UserName" = '${user}')`);

const hasSessionApi = async () => (await fetch(`${API}/api/auth/sessions`).catch(() => null))?.status === 401;

if (process.env.UPGRADE === '1') {
  if (await hasSessionApi()) throw new Error('UPGRADE=1 phải bắt đầu với Api bản cũ');
  const legacy = await login(ADMIN, ADMIN_PW);
  ok('Api bản cũ cấp cookie', await alive(legacy));
  console.log('… chờ đổi sang Api bản mới (tối đa 15 phút)');
  for (const until = Date.now() + 15 * 60_000; !(await hasSessionApi()); await sleep(5000))
    if (Date.now() > until) throw new Error('Hết giờ chờ Api bản mới');
  const [x, y, z] = await Promise.all([1, 2, 3].map(() => call(legacy, 'GET', '/api/auth/me')));
  ok('cookie cũ không có mã phiên vẫn dùng được sau nâng cấp (3 request song song)', [x, y, z].every((r) => r.status === 200), [x.status, y.status, z.status]);
  const l = await list(legacy);
  ok('cookie cũ → đúng 1 phiên, đánh dấu hiện tại', l.sessions.length === 1 && l.sessions[0].current, l);
  const renewed = cookieOf(x.res, 'officehub.auth');
  ok('cookie cấp lại (có mã phiên) vẫn là phiên đó', !!renewed && (await current(renewed)) === l.sessions[0].id);
  ok('đăng xuất bằng cookie cấp lại → 204', (await call(renewed, 'POST', '/api/auth/logout')).status === 204);
  ok('bản sao cookie cũ không sống lại sau đăng xuất', !(await alive(legacy)));
}

const admin = await login(ADMIN, ADMIN_PW);
const stamp = Date.now().toString(36).slice(-4);
const makeUser = async (key: string) => {
  const user = `e2e.${key}${stamp}`;
  const emp = await call(admin, 'POST', '/api/org/employees', { code: `${key}-${stamp}`, fullName: `Phiên ${key} ${stamp}`, email: `${user}@officehub-e2e.vn`,
    phone: null, dateOfBirth: null, departmentId: null, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null });
  if (emp.status >= 300) throw new Error(`Tạo nhân viên lỗi: ${JSON.stringify(emp.body)}`);
  const id = emp.body.employee.id as string;
  const acc = await call(admin, 'POST', `/api/org/employees/${id}/account`, { mode: 'password', roles: ['employee'], userName: user });
  const temp = await login(user, acc.body.tempPassword);
  const ch = await call(temp, 'POST', '/api/auth/change-password', { currentPassword: acc.body.tempPassword, newPassword: PW });
  if (ch.status !== 204) throw new Error(`Đổi mật khẩu tạm lỗi ${ch.status}`);
  await call(cookieOf(ch.res, 'officehub.auth'), 'POST', '/api/auth/logout');
  return { user, id };
};
const A = await makeUser('sa'), B = await makeUser('sb');

// ---- hai thiết bị ----
const d1 = await login(A.user, PW), d2 = await login(A.user, PW, UA.phone);
ok('2 thiết bị cùng dùng được', (await alive(d1)) && (await alive(d2)));
const l1 = await list(d1);
ok('danh sách 2 phiên, phiên hiện tại đứng đầu, mặc định tối đa 5', l1.sessions.length === 2 && l1.sessions[0].current && !l1.sessions[1].current && l1.maxDevices === 5, l1.sessions.map((s) => [s.browser, s.current]));
ok('tách trình duyệt / hệ điều hành + IP', l1.sessions[0].browser === 'Chrome 131' && l1.sessions[0].os === 'Windows' && l1.sessions[1].os === 'iOS' && !!l1.sessions[0].ip, l1.sessions);
ok('vừa đăng nhập → không cần xác nhận', l1.confirmRequired === false);
const s2 = l1.sessions[1].id;

// ---- token AI, người khác ----
const tok = await call(d1, 'POST', '/api/auth/access-tokens', { name: 'ai', expiresInDays: 30 });
const bearer = async (method: string, path: string) =>
  (await fetch(API + path, { method, headers: { authorization: `Bearer ${tok.body.token}`, 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' })).status;
const st = [await bearer('GET', '/api/auth/sessions'), await bearer('DELETE', `/api/auth/sessions/${s2}`), await bearer('POST', '/api/auth/sessions/revoke-others')];
ok('token AI gọi 3 endpoint → 403', st.every((s) => s === 403), st);
const bc = await login(B.user, PW);
const other = await call(bc, 'DELETE', `/api/auth/sessions/${s2}`, {});
ok('người khác đá phiên của A → 404, A không mất phiên', other.status === 404 && (await alive(d2)), other.status);
ok('người khác không thấy phiên của A', (await list(bc)).sessions.every((s) => s.id !== s2));
ok('đá phiên hiện tại → 409', (await call(d1, 'DELETE', `/api/auth/sessions/${l1.sessions[0].id}`, {})).status === 409);

// ---- xác nhận lại ----
await ageSessions(A.user);
ok('phiên đăng nhập lâu rồi → confirmRequired', (await list(d1)).confirmRequired === true);
const noC = await call(d1, 'DELETE', `/api/auth/sessions/${s2}`);
ok('thiếu confirm (không body) → 400 errors.confirm', noC.status === 400 && !!noC.body?.errors?.confirm, noC);
const badC = await call(d1, 'POST', '/api/auth/sessions/revoke-others', { confirm: 'sai-mat-khau-1' });
ok('confirm sai → 400 errors.confirm', badC.status === 400 && !!badC.body?.errors?.confirm, badC);
ok('confirm sai / thiếu → tăng AccessFailedCount, thiết bị 2 còn sống',
  Number(await sql(`SELECT "AccessFailedCount" FROM identity.users WHERE "UserName" = '${A.user}'`)) >= 2 && (await alive(d2)));
const tk = await call(d1, 'POST', '/api/auth/access-tokens', { name: 'cũ', expiresInDays: 30 });
ok('tạo token AI theo lúc đăng nhập của PHIÊN: phiên cũ → 400 confirm', tk.status === 400 && !!tk.body?.errors?.confirm, tk);
const d3 = await login(A.user, PW, UA.phone);
ok('thiết bị khác vừa đăng nhập không làm phiên cũ thành "mới đăng nhập"', (await list(d1)).confirmRequired === true);
const okC = await call(d1, 'DELETE', `/api/auth/sessions/${s2}`, { confirm: PW });
ok('confirm đúng → 204', okC.status === 204, okC);
ok('thiết bị bị đá → 401 ở request kế tiếp', (await call(d2, 'GET', '/api/auth/me')).status === 401);
ok('thiết bị đá và thiết bị thứ 3 vẫn dùng', (await alive(d1)) && (await alive(d3)));
ok('đá lại phiên đã đá → 404', (await call(d1, 'DELETE', `/api/auth/sessions/${s2}`, { confirm: PW })).status === 404);
await sleep(1500);
ok('audit: ghi lần thu hồi (ai, phiên nào, từ phiên nào)', Number(await sql(`SELECT count(*) FROM audit.changes WHERE "Entity" = 'UserSession' AND "EntityId" = '${s2}'`)) === 1);

// ---- đăng xuất chỉ phiên hiện tại ----
ok('đăng xuất thiết bị 1 → 204', (await call(d1, 'POST', '/api/auth/logout')).status === 204);
ok('bản sao cookie thiết bị 1 → 401', !(await alive(d1)));
ok('thiết bị 3 không bị ảnh hưởng', await alive(d3));
const again = await login(A.user, PW, UA.chrome, d3);
const after = (await list(again)).sessions;
ok('đăng nhập lại trên cùng trình duyệt thay phiên cũ, không cộng dồn', after.length === 1 && !(await alive(d3)), after.map((s) => [s.id, s.browser, s.current]));
await call(again, 'POST', '/api/auth/logout');

// ---- giới hạn thiết bị ----
const devices: string[] = [];
for (let i = 0; i < 5; i++) { devices.push(await login(A.user, PW)); await sleep(50); }
const first = await current(devices[0]);
await sql(`UPDATE identity.user_sessions SET "LastSeenAt" = now() - interval '2 hours' WHERE "Id" = '${await current(devices[1])}'`);
devices.push(await login(A.user, PW));
ok('thiết bị thứ 6 đăng nhập được', await alive(devices[5]));
ok('phiên lâu không hoạt động nhất bị thu hồi (không phải phiên cũ nhất)', !(await alive(devices[1])) && (await alive(devices[0])) && !!first);
ok('còn đúng 5 phiên', (await list(devices[5])).sessions.length === 5);
ok('lý do DeviceLimit', Number(await sql(`SELECT count(*) FROM identity.user_sessions WHERE "EndReason" = 'DeviceLimit'`)) >= 1);
const ro = await call(devices[5], 'POST', '/api/auth/sessions/revoke-others');
ok('đăng xuất mọi thiết bị khác (vừa đăng nhập, không body) → revoked 4', ro.status === 200 && ro.body?.revoked === 4, ro);
ok('chỉ còn thiết bị hiện tại', (await alive(devices[5])) && !(await alive(devices[0])) && !(await alive(devices[4])));
await call(devices[5], 'POST', '/api/auth/logout');

// ---- sự kiện bảo mật ----
const two = async (password: string) => [await login(A.user, password), await login(A.user, password, UA.phone)] as const;
let [x, y] = await two(PW);
const cp = await call(x, 'POST', '/api/auth/change-password', { currentPassword: PW, newPassword: PW2 });
const x2 = cookieOf(cp.res, 'officehub.auth');
ok('tự đổi mật khẩu: giữ phiên hiện tại, thiết bị khác chết', cp.status === 204 && (await alive(x2)) && !(await alive(y)), cp.status);
ok('danh sách còn 1 phiên', (await list(x2)).sessions.length === 1);
await call(x2, 'POST', '/api/auth/logout');

const allDead = async (name: string, run: () => Promise<number>, password: string) => {
  const [p, q] = await two(password);
  const status = await run();
  ok(`${name} → mọi phiên chết`, status < 300 && !(await alive(p)) && !(await alive(q)), status);
  ok(`${name} → không còn phiên mở trong DB`,
    Number(await sql(`SELECT count(*) FROM identity.user_sessions WHERE "RevokedAt" IS NULL AND "UserId" = (SELECT "Id" FROM identity.users WHERE "UserName" = '${A.user}')`)) === 0);
};

await allDead('đổi vai trò', async () => (await call(admin, 'PUT', `/api/org/employees/${A.id}/account/roles`, { roles: ['employee', 'manager'] })).status, PW2);

await allDead('đặt lại mật khẩu qua link', async () => {
  await call('', 'POST', '/api/auth/forgot-password', { email: `${A.user}@officehub-e2e.vn` });
  for (let i = 0; i < 60; i++) {
    const found = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${A.user}@officehub-e2e.vn`)}`)).json() as any;
    for (const m of found.messages ?? []) {
      const body = await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json() as any;
      const link = body.HTML?.match(/href="([^"]+reset-password[^"]+)"/)?.[1]?.replaceAll('&amp;', '&');
      if (!link) continue;
      const q = new URL(link).searchParams;
      return (await call('', 'POST', '/api/auth/reset-password', { userId: q.get('uid'), token: q.get('token'), newPassword: PW3 })).status;
    }
    await sleep(1000);
  }
  return 599;
}, PW2);

let temp = '';
await allDead('HR cấp mật khẩu tạm', async () => {
  const r = await call(admin, 'POST', `/api/org/employees/${A.id}/account/reset-password`);
  temp = r.body?.tempPassword;
  return r.status;
}, PW3);
const t = await login(A.user, temp);
const changed = await call(t, 'POST', '/api/auth/change-password', { currentPassword: temp, newPassword: PW });
await call(cookieOf(changed.res, 'officehub.auth'), 'POST', '/api/auth/logout');

// ---- 2FA: phiên tạo sau bước 2, bật 2FA đá phiên khác, HR đặt lại 2FA đá hết ----
const [f1, f2] = await two(PW);
const setup = await call(f1, 'POST', '/api/auth/2fa/setup', {});
const f1b = cookieOf(setup.res, 'officehub.auth') || f1;
const en = await call(f1b, 'POST', '/api/auth/2fa/enable', { code: totp(setup.body.sharedKey) });
const f1c = cookieOf(en.res, 'officehub.auth');
ok('bật 2FA: giữ phiên hiện tại, phiên khác chết', en.status === 200 && (await alive(f1c)) && !(await alive(f2)), en.status);
const step1 = await call('', 'POST', '/api/auth/login', { login: A.user, password: PW });
ok('mật khẩu đúng + đã bật 2FA → chưa tạo phiên', step1.status === 403 && (await list(f1c)).sessions.length === 1, step1.status);
const step2 = await call(cookieOf(step1.res, 'officehub.2fa'), 'POST', '/api/auth/login/2fa', { code: en.body.recoveryCodes[0], isRecoveryCode: true, rememberMe: true });
const f3 = cookieOf(step2.res, 'officehub.auth');
ok('qua bước 2 → 2 phiên cùng dùng được', step2.status === 200 && (await alive(f3)) && (await alive(f1c)) && (await list(f3)).sessions.length === 2, step2.status);
const rs = await call(admin, 'POST', `/api/org/employees/${A.id}/account/reset-2fa`);
ok('HR đặt lại 2FA → mọi phiên chết', rs.status < 300 && !(await alive(f3)) && !(await alive(f1c)), rs.status);

// ---- cấu hình maxDevices ----
const bad = await call(admin, 'PUT', '/api/system/settings/session', { values: { idleHours: 168, maxDays: 0, maxDevices: 21 } });
ok('maxDevices 21 → 400', bad.status === 400, bad);
const set = await call(admin, 'PUT', '/api/system/settings/session', { values: { idleHours: 168, maxDays: 0, maxDevices: 1 } });
const [m1, m2] = await two(PW);
ok('maxDevices = 1 → đăng nhập mới đá phiên cũ', set.status < 300 && !(await alive(m1)) && (await alive(m2)), set);
const rounds: string[] = [];
for (let i = 0; i < 3; i++) {
  const hold = sql('BEGIN; LOCK TABLE identity.user_sessions IN SHARE MODE; SELECT pg_sleep(5); COMMIT;');
  await sleep(1000);
  const pair = await Promise.all([login(B.user, PW), login(B.user, PW, UA.phone)]);
  await hold;
  const living = (await Promise.all(pair.map(alive))).filter(Boolean).length;
  const open = await sql(`SELECT count(*) FROM identity.user_sessions WHERE "RevokedAt" IS NULL AND "UserId" = (SELECT "Id" FROM identity.users WHERE "UserName" = '${B.user}')`);
  rounds.push(`${living}/${open}`);
}
ok('maxDevices = 1, hai đăng nhập ghi phiên cùng lúc → còn đúng 1 phiên (3 lượt)', rounds.every((r) => r === '1/1'), rounds);
await call(admin, 'PUT', '/api/system/settings/session', { values: { idleHours: 168, maxDays: 0, maxDevices: 5 } });

await allDead('khoá tài khoản', async () => (await call(admin, 'POST', `/api/org/employees/${A.id}/resign`,
  { leftAt: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }) })).status, PW);

console.log(`\n${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
