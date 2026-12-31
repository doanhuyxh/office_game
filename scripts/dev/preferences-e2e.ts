// E2E: theme giao diện theo tài khoản (TEST-317) + display { toastPosition, sheetCloseOutside } (TEST-332) — GET / PUT /api/me/preferences: chưa lưu → null, lưu + đọc lại ở "máy khác"
// (phiên đăng nhập mới), chuẩn hoá (hex chữ thường, kẹp số, bỏ khoá lạ), 400 cho CSS / hex sai / bảng màu lạ / thân > 4 KB,
// người A không thấy của người B, xoá bằng theme null, token AI bị chặn (403).
// TẠO TÀI KHOẢN THẬT → CHỈ chạy trên DB tạm (admin seed của DB tạm CHƯA bật 2FA):
//   docker run -d --name e2e-pref-pg -e POSTGRES_DB=e2e -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -p 127.0.0.1:55451:5432 postgres:18-alpine
//   cd backend && ConnectionStrings__Default='Host=127.0.0.1;Port=55451;Database=e2e;Username=e2e;Password=e2e' Smtp__Port=1 \
//     Seed__AdminEmail=adminpref@officehub.test Seed__AdminPassword=AdminPref123 \
//     ASPNETCORE_URLS=http://localhost:5191 dotnet run --project src/OfficeHub.Api --no-launch-profile
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5191 ADMIN_LOGIN=adminpref@officehub.test ADMIN_PASSWORD=AdminPref123 bun scripts/dev/preferences-e2e.ts
//   docker rm -f e2e-pref-pg
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5191';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN ?? 'adminpref@officehub.test';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'AdminPref123';
const PW = 'E2e-Pref-2026';
const RUN = Date.now().toString(36).slice(-4).toUpperCase();

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 500) : ''}`);
};

/** Trình duyệt giả: giữ cookie theo mọi Set-Cookie. */
class Client {
  jar = new Map<string, string>();
  bearer?: string;
  async req(method: string, path: string, body?: unknown, raw?: string) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.bearer) headers.authorization = `Bearer ${this.bearer}`;
    else if (this.jar.size) headers.cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const r = await fetch(API + path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    for (const c of r.headers.getSetCookie()) {
      const [kv, ...attrs] = c.split(';');
      const i = kv.indexOf('='), k = kv.slice(0, i).trim(), v = kv.slice(i + 1);
      const expired = !v || attrs.some((a) => /expires=thu, 01 jan 1970/i.test(a.trim()));
      expired ? this.jar.delete(k) : this.jar.set(k, v);
    }
    return { status: r.status, body: (await r.json().catch(() => null)) as any };
  }
  get = (p: string) => this.req('GET', p);
  post = (p: string, b?: unknown) => this.req('POST', p, b ?? {});
  put = (p: string, b?: unknown) => this.req('PUT', p, b);
  login = (login: string, password: string) => this.post('/api/auth/login', { login, password });
}

// ---------- Chuẩn bị: admin seed (bật 2FA bắt buộc) + 2 nhân viên ----------
const admin = new Client();
const al = await admin.login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (al.status !== 200) throw new Error(`Không đăng nhập được admin seed (${al.status}) — DB tạm mới chưa?`);
const s = await admin.post('/api/auth/2fa/setup');
await admin.post('/api/auth/2fa/enable', { code: totp(s.body.sharedKey) });

const mkEmp = async (n: number): Promise<{ user: string; c: Client }> => {
  const user = `e2e.pref${n}.${RUN.toLowerCase()}`;
  const e = (await admin.post('/api/org/employees', { code: `NVP${n}${RUN}`.slice(0, 10), fullName: `Người Thử Màu ${n}`, email: `${user}@e2e-pref.vn`,
    phone: null, dateOfBirth: null, departmentId: null, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null })).body?.employee;
  if (!e) throw new Error('Không tạo được nhân viên thử');
  const acc = (await admin.post(`/api/org/employees/${e.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
  const c = new Client();
  await c.login(user, acc.tempPassword);
  await c.post('/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { user, c };
};
const A = await mkEmp(1), B = await mkEmp(2);
const P = '/api/me/preferences';

// ---------- Đọc / ghi ----------
const g0 = await A.c.get(P);
ok('chưa lưu → 200 theme null', g0.status === 200 && g0.body?.theme === null, g0);

const peach = { mode: 'dark', palette: 'rose', custom: { name: ' Của tôi ', seeds: { primary: '#BE185D', surface: '#be185d', tint: 99, radius: 0.6 } }, extra: 1 };
const p1 = await A.c.put(P, { theme: peach, junk: true });
ok('lưu "Hoa đào" + tối → 200, chuẩn hoá (hex thường, tint kẹp 5, radius bước 0.125, tên trim, bỏ khoá lạ)',
  p1.status === 200 && p1.body?.theme?.palette === 'rose' && p1.body.theme.mode === 'dark' && p1.body.theme.custom?.seeds?.primary === '#be185d'
  && p1.body.theme.custom.seeds.tint === 5 && p1.body.theme.custom.seeds.radius === 0.625 && p1.body.theme.custom.name === 'Của tôi'
  && p1.body.theme.extra === undefined, p1);

// "Máy khác": phiên đăng nhập mới, localStorage trống → lấy được bản đã lưu.
A.c = new Client();
await A.c.login(A.user, PW);
const g1 = await A.c.get(P);
ok('máy khác (phiên mới) đọc đúng "Hoa đào" + tối', g1.status === 200 && g1.body?.theme?.palette === 'rose' && g1.body.theme.mode === 'dark', g1);

const gB = await B.c.get(P);
ok('người B không thấy tuỳ chọn của A (theme null)', gB.status === 200 && gB.body?.theme === null, gB);
await B.c.put(P, { theme: { mode: 'light', palette: 'ocean', custom: null } });
const g2 = await A.c.get(P);
ok('B lưu của B không đổi của A', g2.body?.theme?.palette === 'rose', g2);

// ---------- Sai → 400 ----------
for (const [name, theme, field] of [
  ['màu là CSS ("red;}") → 400 theme.custom', { mode: 'dark', palette: 'custom', custom: { name: 'x', seeds: { primary: 'red;}', surface: '#ffffff', tint: 1, radius: 0.5 } } }, 'theme.custom'],
  ['hex 3 ký tự → 400', { mode: 'dark', palette: 'rose', custom: { name: 'x', seeds: { primary: '#fff', surface: '#ffffff', tint: 1, radius: 0.5 } } }, 'theme.custom'],
  ['chế độ lạ → 400 theme.mode', { mode: 'night', palette: 'rose', custom: null }, 'theme.mode'],
  ['bảng màu lạ → 400 theme.palette', { mode: 'dark', palette: 'neon', custom: null }, 'theme.palette'],
  ['custom mà thiếu màu tự chỉnh → 400', { mode: 'dark', palette: 'custom', custom: null }, 'theme.custom'],
] as const) {
  const r = await A.c.put(P, { theme });
  ok(name, r.status === 400 && !!r.body?.errors?.[field], r);
}
const big = await A.c.req('PUT', P, undefined, JSON.stringify({ theme: { mode: 'dark', palette: 'rose', custom: null }, pad: 'x'.repeat(10 * 1024) }));
ok('thân 10 KB → 400 body', big.status === 400 && !!big.body?.errors?.body, big);
const g3 = await A.c.get(P);
ok('request lỗi không đổi bản đã lưu', g3.body?.theme?.palette === 'rose' && g3.body.theme.custom?.seeds?.tint === 5, g3);

// ---------- Display (TEST-332) ----------
const d1 = await A.c.put(P, { display: { toastPosition: 'bottom-left', sheetCloseOutside: true, junk: 1 } });
ok('lưu display → 200, bỏ khoá lạ, theme giữ nguyên (không gửi theme)',
  d1.status === 200 && d1.body?.display?.toastPosition === 'bottom-left' && d1.body.display.sheetCloseOutside === true
  && d1.body.display.junk === undefined && d1.body.theme?.palette === 'rose', d1);
const d2 = await A.c.put(P, { theme: { mode: 'light', palette: 'teal', custom: null } });
ok('client cũ chỉ gửi { theme } không làm mất display', d2.status === 200 && d2.body?.theme?.palette === 'teal'
  && d2.body?.display?.toastPosition === 'bottom-left', d2);
const d3 = await A.c.put(P, { display: { toastPosition: 'middle' } });
ok('toastPosition "middle" → 400 display.toastPosition', d3.status === 400 && !!d3.body?.errors?.['display.toastPosition'], d3);
const d4 = await A.c.put(P, { display: { sheetCloseOutside: 'yes' } });
ok('sheetCloseOutside sai kiểu → 400', d4.status === 400 && !!d4.body?.errors?.['display.sheetCloseOutside'], d4);
const d5 = await A.c.put(P, { display: {} });
ok('display rỗng → mặc định top-right / false', d5.status === 200 && d5.body?.display?.toastPosition === 'top-right'
  && d5.body.display.sheetCloseOutside === false, d5);
await A.c.put(P, { display: { toastPosition: 'top-center', sheetCloseOutside: true } });
const dB = await B.c.get(P);
ok('B không thấy display của A', dB.body?.display === null, dB);
const d6 = await A.c.put(P, { theme: null });
ok('theme null còn display → giữ dòng, display còn', d6.status === 200 && d6.body?.theme === null
  && (await A.c.get(P)).body?.display?.toastPosition === 'top-center', d6);
const d7 = await A.c.put(P, { display: null });
ok('display null khi theme đã null → xoá hết', d7.status === 200 && d7.body?.display === null && d7.body?.theme === null, d7);
await A.c.put(P, { theme: { mode: 'dark', palette: 'rose', custom: null } });

// ---------- Bảng màu "Thạch anh tím" (TEST-353) ----------
const am = await A.c.put(P, { theme: { mode: 'light', palette: 'amethyst', custom: null } });
ok('lưu "amethyst" → 200', am.status === 200 && am.body?.theme?.palette === 'amethyst', am);
A.c = new Client();
await A.c.login(A.user, PW);
const am2 = await A.c.get(P);
ok('đăng nhập lại vẫn giữ "amethyst"', am2.body?.theme?.palette === 'amethyst', am2);

// ---------- Xoá + quyền ----------
const del = await A.c.put(P, { theme: null });
ok('theme null → xoá (200, theme null)', del.status === 200 && del.body?.theme === null && (await A.c.get(P)).body?.theme === null, del);
ok('chưa đăng nhập → 401', (await new Client().get(P)).status === 401);
const tok = (await A.c.post('/api/auth/access-tokens', { name: 'e2e pref', expiresInDays: 30 })).body?.token;
const ai = new Client();
ai.bearer = tok;
ok('token AI → 403 (không có trong allowlist)', !!tok && (await ai.get(P)).status === 403 && (await ai.put(P, { theme: null })).status === 403, tok);

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
