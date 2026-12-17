// E2E: tách nhiệm vụ HR / bảo vệ admin — TEST-312 (HR không tự gán chức vụ có quyền tài chính / quản lý cột việc, cả sửa hàng loạt)
// + TEST-313 (không tự cho mình nghỉ việc, chỉ admin cho admin nghỉ / đánh dấu bot cho admin, nghỉ hàng loạt vi phạm → cả nhóm không đổi).
// "Còn ≥ 1 admin hoạt động" chỉ kiểm bằng unit test (admin seed không có hồ sơ nên không khoá được qua API).
// TẠO TÀI KHOẢN THẬT → CHỈ chạy trên DB tạm (admin seed CHƯA bật 2FA):
//   docker run -d --name e2e-guard-pg -e POSTGRES_DB=e2e -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -p 127.0.0.1:55461:5432 postgres:18-alpine
//   cd backend && ConnectionStrings__Default='Host=127.0.0.1;Port=55461;Database=e2e;Username=e2e;Password=e2e' Smtp__Port=1 \
//     Seed__AdminEmail=adminguard@officehub.test Seed__AdminPassword=AdminGuard123 \
//     ASPNETCORE_URLS=http://localhost:5193 dotnet run --project src/OfficeHub.Api --no-launch-profile
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5193 ADMIN_LOGIN=adminguard@officehub.test ADMIN_PASSWORD=AdminGuard123 bun scripts/dev/admin-guard-e2e.ts
//   docker rm -f e2e-guard-pg
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5193';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN ?? 'adminguard@officehub.test';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'AdminGuard123';
const PW = 'E2e-Guard-2026';
const RUN = Date.now().toString(36).slice(-4).toUpperCase();

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 500) : ''}`);
};

class Client {
  jar = new Map<string, string>();
  async req(method: string, path: string, body?: unknown) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.jar.size) headers.cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const r = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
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
const enroll = async (c: Client) => {
  const s = await c.post('/api/auth/2fa/setup');
  return (await c.post('/api/auth/2fa/enable', { code: totp(s.body.sharedKey) })).status;
};

// ---------- Chuẩn bị ----------
const admin = new Client();
if ((await admin.login(ADMIN_LOGIN, ADMIN_PASSWORD)).status !== 200) throw new Error('Không đăng nhập được admin seed — DB tạm mới chưa?');
await enroll(admin);

const finance = (await admin.post('/api/org/positions', { name: `Kế toán ${RUN}`, level: 3, financePermissions: 4 })).body;
const columns = (await admin.post('/api/org/positions', { name: `Điều phối ${RUN}`, level: 4, manageTaskColumns: true })).body;
const plain = (await admin.post('/api/org/positions', { name: `Nhân viên ${RUN}`, level: 7 })).body;
if (![finance, columns, plain].every((x) => typeof x === 'string')) throw new Error(`Không tạo được chức vụ: ${JSON.stringify([finance, columns, plain])}`);

const mkEmp = async (n: string, name: string, roles: string[]) => {
  const user = `e2e.guard${n}.${RUN.toLowerCase()}`;
  const e = (await admin.post('/api/org/employees', { code: `NG${n}${RUN}`.slice(0, 10), fullName: name, email: `${user}@e2e-guard.vn`, phone: null,
    dateOfBirth: null, departmentId: null, positionId: plain, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null })).body?.employee;
  if (!e) throw new Error('Không tạo được nhân viên thử');
  const acc = (await admin.post(`/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = new Client();
  await c.login(user, acc.tempPassword);
  await c.post('/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  if (roles.includes('hr') || roles.includes('admin')) await enroll(c);
  return { id: e.id as string, c };
};
const hr = await mkEmp('1', 'HR Thử Tách Quyền', ['hr']);
const adm2 = await mkEmp('2', 'Admin Thứ Hai', ['admin']);
const staff = await mkEmp('3', 'Nhân Viên Thường', ['employee']);
const staff2 = await mkEmp('4', 'Nhân Viên Thường 2', ['employee']);

const form = async (c: Client, id: string, positionId: string | null) => {
  const detail = (await c.get(`/api/org/employees/${id}`)).body, d = detail.employee;
  return c.put(`/api/org/employees/${id}`, { code: d.code, fullName: d.fullName, email: d.email, phone: d.phone, dateOfBirth: detail.dateOfBirth,
    departmentId: d.departmentId, positionId, managerId: d.managerId, status: d.status, joinedAt: d.joinedAt, note: detail.note, jobTitle: d.jobTitle });
};

// ---------- TEST-312 ----------
const selfFin = await form(hr.c, hr.id, finance);
ok('HR tự gán chức vụ có quyền tài chính → 400 positionId', selfFin.status === 400 && /Không tự gán/.test(selfFin.body?.errors?.positionId?.[0]) && Object.keys(selfFin.body.errors).length === 1, selfFin);
const selfCol = await form(hr.c, hr.id, columns);
ok('HR tự gán chức vụ quản lý cột việc → 400 positionId', selfCol.status === 400 && !!selfCol.body?.errors?.positionId && Object.keys(selfCol.body.errors).length === 1, selfCol);
const keepPlain = await form(hr.c, hr.id, plain);
ok('HR sửa hồ sơ của mình giữ chức vụ thường → 200', keepPlain.status === 200, keepPlain);
ok('HR gán chức vụ tài chính cho người khác → 200', (await form(hr.c, staff.id, finance)).status === 200);
const bulkSelf = await hr.c.post('/api/org/employees/bulk/update', { ids: [staff2.id, hr.id], setDepartment: false, departmentId: null,
  setPosition: true, positionId: columns, setManager: false, managerId: null });
ok('sửa hàng loạt có chính mình → 400 positionId', bulkSelf.status === 400 && !!bulkSelf.body?.errors?.positionId, bulkSelf);
ok('…và cả nhóm không đổi', (await admin.get(`/api/org/employees/${staff2.id}`)).body?.employee?.positionId === plain);
ok('admin gán chức vụ tài chính cho HR → 200', (await form(admin, hr.id, finance)).status === 200);
ok('HR giữ nguyên chức vụ tài chính đang có khi sửa hồ sơ → 200', (await form(hr.c, hr.id, finance)).status === 200);

// ---------- TEST-313 ----------
const leftAt = '2026-12-31';
const selfResign = await hr.c.post(`/api/org/employees/${hr.id}/resign`, { leftAt });
ok('HR tự cho mình nghỉ việc → 403', selfResign.status === 403 && /tự cho mình nghỉ/.test(selfResign.body?.detail), selfResign);
const adminResign = await hr.c.post(`/api/org/employees/${adm2.id}/resign`, { leftAt });
ok('HR cho admin nghỉ việc → 403', adminResign.status === 403 && /Chỉ admin/.test(adminResign.body?.detail), adminResign);
const bulkResign = await hr.c.post('/api/org/employees/bulk/resign', { ids: [staff2.id, adm2.id], leftAt });
ok('HR nghỉ hàng loạt có admin → 403', bulkResign.status === 403, bulkResign);
ok('…và người thường trong nhóm vẫn đang làm', (await admin.get(`/api/org/employees/${staff2.id}`)).body?.employee?.status !== 'Resigned');
ok('admin thứ 2 vẫn dùng được (chưa bị khoá)', (await adm2.c.get('/api/auth/me')).status === 200);
const botAdmin = await hr.c.put(`/api/org/employees/${adm2.id}/account/bot`, { isBot: true });
ok('HR đánh dấu bot cho admin → 403', botAdmin.status === 403 && /đánh dấu bot/.test(botAdmin.body?.detail), botAdmin);
ok('HR đánh dấu bot cho nhân viên thường → 204', (await hr.c.put(`/api/org/employees/${staff2.id}/account/bot`, { isBot: true })).status === 204);
ok('admin đánh dấu / bỏ bot cho admin khác → 204', (await admin.put(`/api/org/employees/${adm2.id}/account/bot`, { isBot: true })).status === 204
  && (await admin.put(`/api/org/employees/${adm2.id}/account/bot`, { isBot: false })).status === 204);
ok('HR cho nhân viên thường nghỉ việc → 204', (await hr.c.post(`/api/org/employees/${staff2.id}/resign`, { leftAt })).status === 204);
ok('admin (seed) gỡ admin của admin thứ 2 khi seed vẫn hoạt động → 204',
  (await admin.put(`/api/org/employees/${adm2.id}/account/roles`, { roles: ['employee'] })).status === 204);
ok('admin cho (cựu) admin nghỉ việc → 204', (await admin.post(`/api/org/employees/${adm2.id}/resign`, { leftAt })).status === 204);

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
