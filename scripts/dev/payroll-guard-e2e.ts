// E2E: bảng lương — TEST-314 (thông số: ngày hiệu lực ngày 1, số ngày không lương / thuế suất trong khoảng, lịch sử sửa, không ghi đè bộ
// đã dùng cho kỳ đã chốt → 409) + TEST-315 (HR không tự sửa hồ sơ thuế của mình) + TEST-316 (báo cáo tiền tăng ca có missingSalaryRows).
// Lưu ý: kịch bản 409 chốt kỳ tháng trước (gửi thông báo phiếu lương trong DB tạm).
// TẠO DỮ LIỆU THẬT → CHỈ chạy trên DB tạm (admin seed CHƯA bật 2FA):
//   docker run -d --name e2e-pay-pg -e POSTGRES_DB=e2e -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -p 127.0.0.1:55471:5432 postgres:18-alpine
//   cd backend && ConnectionStrings__Default='Host=127.0.0.1;Port=55471;Database=e2e;Username=e2e;Password=e2e' Smtp__Port=1 \
//     Seed__AdminEmail=adminpay@officehub.test Seed__AdminPassword=AdminPay123 \
//     ASPNETCORE_URLS=http://localhost:5195 dotnet run --project src/OfficeHub.Api --no-launch-profile
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5195 ADMIN_LOGIN=adminpay@officehub.test ADMIN_PASSWORD=AdminPay123 bun scripts/dev/payroll-guard-e2e.ts
//   docker rm -f e2e-pay-pg
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5195';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN ?? 'adminpay@officehub.test';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'AdminPay123';
const PW = 'E2e-Pay-2026';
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
  await c.post('/api/auth/2fa/enable', { code: totp(s.body.sharedKey) });
};

// ---------- Chuẩn bị ----------
const admin = new Client();
if ((await admin.login(ADMIN_LOGIN, ADMIN_PASSWORD)).status !== 200) throw new Error('Không đăng nhập được admin seed — DB tạm mới chưa?');
await enroll(admin);
const mkEmp = async (n: string, roles: string[]) => {
  const user = `e2e.pay${n}.${RUN.toLowerCase()}`;
  const e = (await admin.post('/api/org/employees', { code: `NP${n}${RUN}`.slice(0, 10), fullName: `Người Thử Lương ${n}`, email: `${user}@e2e-pay.vn`,
    phone: null, dateOfBirth: null, departmentId: null, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null })).body?.employee;
  if (!e) throw new Error('Không tạo được nhân viên thử');
  const acc = (await admin.post(`/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = new Client();
  await c.login(user, acc.tempPassword);
  await c.post('/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  if (roles.includes('hr')) await enroll(c);
  return { id: e.id as string, c };
};
const hr = await mkEmp('1', ['hr']);
const staff = await mkEmp('2', ['employee']);

// ---------- TEST-315 ----------
const profile = { dependents: 2, insured: null, taxCode: '0101234567', note: null };
const selfProfile = await hr.c.put(`/api/payroll/profiles/${hr.id}`, profile);
ok('HR tự sửa hồ sơ thuế của mình → 403', selfProfile.status === 403 && /chính mình/.test(selfProfile.body?.detail), selfProfile);
ok('HR sửa hồ sơ thuế người khác → 204', (await hr.c.put(`/api/payroll/profiles/${staff.id}`, profile)).status === 204);
ok('admin sửa hồ sơ thuế của HR → 204', (await admin.put(`/api/payroll/profiles/${hr.id}`, profile)).status === 204);

// ---------- TEST-314 ----------
const settings = (await hr.c.get('/api/payroll/settings')).body as any[];
const seed = settings.at(-1);
ok('có bộ thông số seed', !!seed?.rules, settings);
const rules = seed.rules;
const save = (effectiveFrom: string, r: unknown) => hr.c.post('/api/payroll/settings', { effectiveFrom, rules: r });
const midMonth = await save('2027-01-15', rules);
ok('ngày hiệu lực không phải ngày 1 → 400 effectiveFrom', midMonth.status === 400 && !!midMonth.body?.errors?.effectiveFrom, midMonth);
ok('số ngày không lương âm → 400 rules', (await save('2027-01-01', { ...rules, unpaidDaysNoInsurance: -1 })).status === 400);
const badRate = await save('2027-01-01', { ...rules, brackets: [{ upTo: 10_000_000, rate: 5 }, { upTo: null, rate: 150 }] });
ok('thuế suất bậc 150% → 400 rules', badRate.status === 400 && !!badRate.body?.errors?.rules, badRate);
ok('bộ mới ngày 1 → 200', (await save('2027-01-01', rules)).status === 200);
ok('ghi đè bộ chưa kỳ chốt nào dùng → 200', (await save('2027-01-01', { ...rules, personalDeduction: 15_600_000 })).status === 200);
const changes = (await admin.get('/api/audit/changes?take=50')).body as any[];
ok('lịch sử sửa có PayrollSettings (thêm + sửa RulesJson)', changes.some((c) => c.entity === 'PayrollSettings' && c.action === 'Added')
  && changes.some((c) => c.entity === 'PayrollSettings' && c.action === 'Modified' && c.changes.some((f: any) => f.field === 'RulesJson')),
  changes.slice(0, 3));

// Kỳ tháng trước chốt với bộ seed → không ghi đè bộ seed được nữa
const now = new Date(Date.now() + 7 * 3600_000);
const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
const prevMonth = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`;
const period = (await hr.c.post('/api/payroll/periods', { month: prevMonth })).body;
const lock = await hr.c.post(`/api/payroll/periods/${period?.id}/lock`);
ok(`chốt kỳ ${prevMonth} → 204`, lock.status === 204, { period, lock });
const overwrite = await save(seed.effectiveFrom, rules);
ok('ghi đè bộ thông số đã dùng cho kỳ đã chốt → 409', overwrite.status === 409 && /đã chốt/.test(overwrite.body?.detail), overwrite);
ok('mở lại kỳ → ghi đè được (kỳ nháp tính lại được)', (await hr.c.post(`/api/payroll/periods/${period?.id}/unlock`)).status === 204
  && (await save(seed.effectiveFrom, rules)).status === 200);

// ---------- TEST-316 (hình dạng dữ liệu) ----------
const ot = await hr.c.get(`/api/reports/overtime-pay?month=${prevMonth}&page=1`);
ok('báo cáo tiền tăng ca có missingSalaryRows (số)', ot.status === 200 && typeof ot.body?.missingSalaryRows === 'number', ot.body);
const otAll = await hr.c.get(`/api/reports/overtime-pay?month=${prevMonth}`);
ok('…cả bản không phân trang', otAll.status === 200 && typeof otAll.body?.missingSalaryRows === 'number', otAll.body);

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
