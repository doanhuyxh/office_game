// E2E: webhook nhận khách hàng từ hệ thống ngoài (`/api/sales/webhooks`, `POST /api/sales/public/webhooks/{id}`) — quyền tạo / xem / sửa,
// khoá X-Webhook-Key (thiếu / sai / cấp lại), tạo khách (nguồn mặc định + capturedBy=webhook, trường lạ vào ghi chú, thông báo customer_inbound),
// gửi lại externalId (replayed), trùng SĐT → lượt quay lại (customer_returned), dữ liệu sai 400, tạm dừng 409, body > 32 KB → 413,
// nhật ký gọi, danh mục /api/system/webhooks, xoá → 404, giới hạn 60 request / phút → 429.
// TẠO DỮ LIỆU THẬT → CHỈ chạy trên DB tạm (Api `dotnet run --no-launch-profile` trỏ DB tạm).
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5181 ADMIN_LOGIN=e2e.admin@officehub.test ADMIN_PASSWORD='E2e-Admin-2026!' bun scripts/dev/sales-webhooks-e2e.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5181';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 600) : ''}`);
};
const KEYS_FILE = `${tmpdir()}/officehub-e2e-2fa-keys-${new URL(API).port}.json`;
const keys: Record<string, string> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, 'utf8')) : {};
// Đăng nhập trả 2 Set-Cookie cùng tên → lấy cái CUỐI như trình duyệt.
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
const json = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
/** Gọi webhook như hệ thống ngoài: không cookie, body thô. */
const hook = async (id: string, key: string | null, body: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (key !== null) headers['X-Webhook-Key'] = key;
  const r = await fetch(`${API}/api/sales/public/webhooks/${id}`, { method: 'POST', headers, body });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};

const PW = 'E2e-Local-2026';
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const stamp = Date.now().toString(36).slice(-5);

// ---------- Chuẩn bị: chức vụ, phòng ban, nhân viên ----------
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `WNV ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Webhook E2E ${stamp}`, code: `WH${stamp}` })).body;
const mkEmp = async (code: string, name: string, managerId: string | null, user: string, roles: string[]) => {
  const e = (await json(admin, 'POST', '/api/org/employees', { code, fullName: name, email: `${user}@e2e.test`, phone: null, dateOfBirth: null,
    departmentId: dept, positionId: pos, managerId, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
  const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { e, cookie: await login(user, PW) };
};
const M = await mkEmp(`WM${stamp}`, 'Trưởng Nhóm Webhook', null, `e2e.whk.mgr.${stamp}`, ['employee', 'manager']);
const S1 = await mkEmp(`W1${stamp}`, 'Sale Webhook Một', M.e.id, `e2e.whk.s1.${stamp}`, ['employee']);
const S2 = await mkEmp(`W2${stamp}`, 'Sale Webhook Hai', M.e.id, `e2e.whk.s2.${stamp}`, ['employee']);
const O = await mkEmp(`WO${stamp}`, 'Người Ngoài Webhook', null, `e2e.whk.out.${stamp}`, ['employee']);
ok('4 nhân viên đăng nhập', [M, S1, S2, O].every((x) => !!x.cookie));

// ---------- Tạo kết nối + quyền ----------
const NAME = `Form website ${stamp}`;
const base = { name: NAME, channel: 'PaidAds', platform: 'Facebook', source: 'FB_Lead', campaign: 'Mac_Dinh' };
ok('Admin seed (không hồ sơ) không tạo được webhook → 403', (await json(admin, 'POST', '/api/sales/webhooks', base)).status === 403);
const noCh = await json(S1.cookie, 'POST', '/api/sales/webhooks', { name: 'x' });
ok('Thiếu kênh / tên rỗng → 400 theo field', noCh.status === 400 && !!noCh.body?.errors?.channel
  && !!(await json(S1.cookie, 'POST', '/api/sales/webhooks', { name: ' ', channel: 'Other' })).body?.errors?.name);
ok('Nền tảng lạ → 400 platform', !!(await json(S1.cookie, 'POST', '/api/sales/webhooks', { ...base, platform: 'myspace' })).body?.errors?.platform);
ok('Sale 1 giao người phụ trách là Sale 2 (không phải cấp dưới) → 400 ownerEmployeeId',
  !!(await json(S1.cookie, 'POST', '/api/sales/webhooks', { ...base, ownerEmployeeId: S2.e.id })).body?.errors?.ownerEmployeeId);
const created = await json(S1.cookie, 'POST', '/api/sales/webhooks', base);
const W = created.body?.webhook, KEY: string = created.body?.secret ?? '';
ok('Tạo webhook → khoá whk_ 47 ký tự, chỉ lộ 4 ký tự cuối, nguồn chữ thường, người phụ trách = tôi', created.status === 200 && /^whk_[A-Za-z0-9_-]{43}$/.test(KEY)
  && W.secretHint === KEY.slice(-4) && W.platform === 'facebook' && W.source === 'fb_lead' && W.campaign === 'mac_dinh' && W.ownerEmployeeId === S1.e.id
  && W.isActive && W.canEdit, created.body);
const listIds = async (c: string) => ((await json(c, 'GET', '/api/sales/webhooks')).body as any[]).map((x) => x.id);
ok('Danh sách: Sale 1 + quản lý thấy, Sale 2 / người ngoài không thấy', (await listIds(S1.cookie)).includes(W.id) && (await listIds(M.cookie)).includes(W.id)
  && !(await listIds(S2.cookie)).includes(W.id) && !(await listIds(O.cookie)).includes(W.id));
ok('Không có secret khi liệt kê', !JSON.stringify((await json(S1.cookie, 'GET', '/api/sales/webhooks')).body).includes(KEY));
ok('Người ngoài sửa / xoá / xem nhật ký → 404', (await json(O.cookie, 'PUT', `/api/sales/webhooks/${W.id}`, base)).status === 404
  && (await json(O.cookie, 'DELETE', `/api/sales/webhooks/${W.id}`)).status === 404 && (await json(O.cookie, 'GET', `/api/sales/webhooks/${W.id}/calls`)).status === 404);

// ---------- Nhận dữ liệu ----------
const phone7 = String(Date.now()).slice(-7);
const EXT = `lead-${stamp}`;
const lead = {
  externalId: EXT, name: `Khách Webhook ${stamp}`, phone: `091 ${phone7.slice(0, 3)} ${phone7.slice(3)}`, email: `Lead.${stamp}@Example.com`,
  note: 'Quan tâm gói web', attribution: { campaign: `KM_${stamp}`, landingUrl: `https://abc.vn/lp?utm_medium=cpc&fbclid=Fb${stamp}` }, budget: '50 triệu', employees: 12,
};
ok('Không có header khoá → 401', (await hook(W.id, null, JSON.stringify(lead))).status === 401);
ok('Sai khoá → 401', (await hook(W.id, 'whk_' + 'x'.repeat(43), JSON.stringify(lead))).status === 401);
ok('Id không tồn tại → 404', (await hook(crypto.randomUUID(), KEY, JSON.stringify(lead))).status === 404);
const r1 = await hook(W.id, KEY, JSON.stringify(lead));
ok('Khách mới → 201 {status: created, reference}', r1.status === 201 && r1.body?.status === 'created' && !!r1.body?.reference, r1);
const custs = async (c: string) => (await json(c, 'GET', `/api/sales/customers?page=1&pageSize=50&search=${stamp}`)).body.items as any[];
const mine = await custs(S1.cookie);
const C = mine.find((x) => x.name === lead.name);
ok('Khách thuộc Sale 1 (người phụ trách webhook), Sale 2 không thấy', !!C && C.ownerEmployeeId === S1.e.id && !(await custs(S2.cookie)).some((x) => x.name === lead.name), mine);
const det = (await json(S1.cookie, 'GET', `/api/sales/customers/${C?.id}`)).body;
const a = det?.customer?.attribution;
ok('Nguồn: kênh / nền tảng / nguồn mặc định + chiến dịch của lead + tách UTM từ link, capturedBy=webhook', a?.channel === 'PaidAds' && a.platform === 'facebook'
  && a.source === 'fb_lead' && a.campaign === `km_${stamp}` && a.medium === 'cpc' && a.clickIds?.fbclid === `Fb${stamp}` && a.capturedBy === 'webhook', a);
ok('SĐT E.164, email chữ thường, loại Cá nhân, chi tiết nguồn "Webhook: …"', det.customer.phone === `+8491${phone7}` && det.customer.email === `lead.${stamp}@example.com`
  && det.customer.kind === 'Individual' && det.customer.source === `Webhook: ${NAME}`, det.customer);
ok('Ghi chú = note + trường lạ', det.note === 'Quan tâm gói web\nbudget: 50 triệu\nemployees: 12', det.note);
ok('Lượt đến đầu ghi tên webhook', det.touches?.length === 1 && det.touches[0].createdByName === `Webhook: ${NAME}`, det.touches);
const notifs = async (c: string) => ((await json(c, 'GET', '/api/notifications?take=50')).body?.items ?? []) as any[];
ok('Sale 1 nhận thông báo customer_inbound', (await notifs(S1.cookie)).some((n) => n.category === 'customer_inbound' && n.title.includes(lead.name)));

const r2 = await hook(W.id, KEY, JSON.stringify(lead));
ok('Gửi lại cùng externalId → 200 replayed, không tạo thêm', r2.status === 200 && r2.body?.status === 'replayed' && (await custs(S1.cookie)).filter((x) => x.name === lead.name).length === 1, r2);
const r3 = await hook(W.id, KEY, JSON.stringify({ externalId: `${EXT}-b`, name: 'Người khác', phone: `+8491${phone7}`, attribution: { channel: 'Social', campaign: 'quay_lai' } }));
const det2 = (await json(S1.cookie, 'GET', `/api/sales/customers/${C?.id}`)).body;
ok('Trùng SĐT → 200 duplicate, ghi lượt quay lại vào khách cũ', r3.status === 200 && r3.body?.status === 'duplicate' && det2.touches?.length === 2
  && !(await custs(S1.cookie)).some((x) => x.name === 'Người khác'), [r3, det2.touches]);
ok('Sale 1 nhận thông báo customer_returned', (await notifs(S1.cookie)).some((n) => n.category === 'customer_returned'));

const bad1 = await hook(W.id, KEY, JSON.stringify({ name: 'Không liên lạc' }));
ok('Thiếu SĐT và email → 400 errors.phone', bad1.status === 400 && !!bad1.body?.errors?.phone, bad1);
ok('SĐT sai / nền tảng lạ → 400 theo field', await (async () => {
  const r = await hook(W.id, KEY, JSON.stringify({ name: 'X', phone: '0901', attribution: { platform: 'myspace' } }));
  return r.status === 400 && !!r.body?.errors?.phone && !!r.body?.errors?.['attribution.platform'];
})());
const bad2 = await hook(W.id, KEY, '{bad json');
ok('JSON hỏng → 400 có thông điệp tiếng Việt', bad2.status === 400 && /JSON không hợp lệ/.test(bad2.body?.detail ?? ''), bad2);
ok('Body > 32 KB → 413', (await hook(W.id, KEY, JSON.stringify({ name: 'X', phone: '0912345678', note: 'x'.repeat(40_000) }))).status === 413);
ok('Body > 32 KB gửi chunked (không Content-Length) → 413', await (async () => {
  const big = new TextEncoder().encode(JSON.stringify({ name: 'X', phone: '0912345678', note: 'x'.repeat(40_000) }));
  const stream = new ReadableStream({ start(c) { c.enqueue(big.slice(0, 1000)); c.enqueue(big.slice(1000)); c.close(); } });
  const r = await fetch(`${API}/api/sales/public/webhooks/${W.id}`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Webhook-Key': KEY }, body: stream });
  return r.status === 413;
})());

// ---------- Tạm dừng, cấp khoá mới ----------
ok('Sale 2 (không phụ trách) sửa → 404', (await json(S2.cookie, 'PUT', `/api/sales/webhooks/${W.id}`, base)).status === 404);
ok('Quản lý tạm dừng được (sửa được khách của cấp dưới)', (await json(M.cookie, 'PUT', `/api/sales/webhooks/${W.id}`, { ...base, isActive: false })).status === 200);
ok('Tạm dừng → 409', (await hook(W.id, KEY, JSON.stringify({ name: 'Y', email: `y.${stamp}@x.vn` }))).status === 409);
await json(S1.cookie, 'PUT', `/api/sales/webhooks/${W.id}`, { ...base, isActive: true });
const rot = await json(S1.cookie, 'POST', `/api/sales/webhooks/${W.id}/secret`);
const KEY2: string = rot.body?.secret ?? '';
ok('Cấp khoá mới → khoá khác, hint đổi', rot.status === 200 && KEY2 !== KEY && rot.body.webhook.secretHint === KEY2.slice(-4), rot.body);
ok('Khoá cũ → 401, khoá mới → 201', (await hook(W.id, KEY, JSON.stringify({ name: 'Z', email: `z.${stamp}@x.vn` }))).status === 401
  && (await hook(W.id, KEY2, JSON.stringify({ name: 'Z', email: `z.${stamp}@x.vn` }))).status === 201);

// ---------- Nhật ký + bộ đếm ----------
const calls = (await json(S1.cookie, 'GET', `/api/sales/webhooks/${W.id}/calls`)).body as any[];
const st = calls.map((c) => c.status);
ok('Nhật ký có đủ loại kết quả', ['Created', 'Replayed', 'Duplicate', 'Invalid', 'Unauthorized', 'Paused'].every((s) => st.includes(s)), st);
ok('Body quá cỡ ghi nhật ký Invalid / HTTP 413', calls.filter((c) => c.httpStatus === 413 && c.status === 'Invalid').length === 2, calls.map((c) => c.httpStatus));
ok('Lần sai khoá không lưu body; lần hợp lệ lưu body + mã khách + externalId', calls.filter((c) => c.status === 'Unauthorized').every((c) => c.payload === null)
  && calls.some((c) => c.status === 'Created' && c.externalId === EXT && c.customerCode === C?.code && c.payload?.includes('budget')), calls.slice(-3));
const w2 = ((await json(S1.cookie, 'GET', '/api/sales/webhooks')).body as any[]).find((x) => x.id === W.id);
ok('Bộ đếm: 2 khách mới, 1 trùng, lỗi > 0, có lần gọi cuối', w2.createdCount === 2 && w2.duplicateCount === 1 && w2.failedCount >= 8 && !!w2.lastCalledAt, w2);

// ---------- Danh mục admin + xoá + giới hạn ----------
const cat = await json(admin, 'GET', '/api/system/webhooks');
ok('Danh mục /api/system/webhooks có sales-inbound-webhook (22 endpoint)', cat.status === 200 && cat.body.items.length === 22
  && cat.body.items.some((x: any) => x.id === 'sales-inbound-webhook' && x.authHeader === 'X-Webhook-Key'), cat.body?.items?.length);
ok('Xoá webhook → 204, gọi tiếp → 404, khách giữ nguyên', (await json(S1.cookie, 'DELETE', `/api/sales/webhooks/${W.id}`)).status === 204
  && (await hook(W.id, KEY2, JSON.stringify({ name: 'Q', email: 'q@x.vn' }))).status === 404 && (await custs(S1.cookie)).some((x) => x.name === lead.name));
const W3 = (await json(S1.cookie, 'POST', '/api/sales/webhooks', { name: `Rate ${stamp}`, channel: 'Other' })).body.webhook;
const codes: number[] = [];
for (let i = 0; i < 65; i++) codes.push((await hook(W3.id, null, '{}')).status);
ok('Quá 60 request / phút / (IP + đường dẫn) → 429', codes.slice(0, 60).every((c) => c === 401) && codes.slice(60).every((c) => c === 429), codes.slice(55));
await json(S1.cookie, 'DELETE', `/api/sales/webhooks/${W3.id}`);

console.log(`\n${pass}/${pass + fail} pass`);
if (fail) process.exit(1);
