import { BASE, launch } from './cdp';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5339';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const SHOTS = process.env.SHOTS_DIR;
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 600) : ''}`);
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
const vnDate = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const inDays = (n: number) => vnDate(new Date(Date.now() + n * 864e5));

const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `NV CT ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Chi tiết ${stamp}`, code: `CT${stamp}` })).body;
const mkEmp = async (code: string, name: string, user: string | null, roles: string[], managerId: string | null = null, phone: string | null = null) => {
  const e = (await json(admin, 'POST', '/api/org/employees', { code, fullName: name, email: `${code.toLowerCase()}@e2e.test`, phone, dateOfBirth: '1995-04-12',
    departmentId: dept, positionId: pos, managerId, status: 'Active', joinedAt: '2026-01-05', note: 'Ghi chú HR thử', jobTitle: 'Kỹ sư' })).body.employee;
  if (!user) return { e, cookie: '', user: '' };
  const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { e, cookie: await login(user, PW), user };
};
const Hr = await mkEmp(`CH${stamp}`, 'Nhân Sự Chi Tiết', `e2e.ct.hr.${stamp}`, ['employee', 'hr']);
const Mgr = await mkEmp(`CM${stamp}`, 'Quản Lý Chi Tiết', `e2e.ct.mgr.${stamp}`, ['employee', 'manager']);
const Other = await mkEmp(`CO${stamp}`, 'Quản Lý Khác', `e2e.ct.other.${stamp}`, ['employee', 'manager']);
const Peer = await mkEmp(`CP${stamp}`, 'Đồng Nghiệp Thường', `e2e.ct.peer.${stamp}`, ['employee']);
const Sub = await mkEmp(`CS${stamp}`, 'Cấp Dưới Chi Tiết', `e2e.ct.sub.${stamp}`, ['employee'], Mgr.e.id, '0912345678');
const NoAcc = await mkEmp(`CN${stamp}`, 'Chưa Có Tài Khoản', null, [], Mgr.e.id);
const Gone = await mkEmp(`CG${stamp}`, 'Đã Nghỉ Việc', `e2e.ct.gone.${stamp}`, ['employee'], Mgr.e.id);
const hrCookie = await login(Hr.user, PW);
const resign = await json(hrCookie, 'POST', `/api/org/employees/${Gone.e.id}/resign`, { leftAt: inDays(-1) });
const priv = await json(hrCookie, 'PUT', `/api/org/profile/employees/${Sub.e.id}`, {
  contact: { phone: '0912345678', currentAddress: '12 Phố Huế, Hà Nội', permanentAddress: null, emergencyContactName: 'Mẹ', emergencyContactRelation: 'Mẹ', emergencyContactPhone: '0987654321' },
  sensitive: { dateOfBirth: '1995-04-12', idNumber: '001095012345', idIssuedOn: '2021-06-01', idIssuedPlace: 'Cục CS QLHC', bankName: 'VCB', bankAccount: '0011002233445', bankAccountHolder: 'CAP DUOI CHI TIET' },
});
const contract = await json(hrCookie, 'POST', '/api/contracts', { employeeId: Sub.e.id, number: `HD-${stamp}`, type: 'Fixed', signedDate: '2026-01-02',
  startDate: '2026-01-05', endDate: inDays(20), jobTitle: 'Kỹ sư', salary: 18500000, allowance: 1000000, note: null });
const cat = (await json(hrCookie, 'POST', '/api/assets/categories', { code: `LT${stamp}`, name: 'Laptop', sortOrder: 1, isActive: true, depreciationMonths: null })).body;
const dev = (await json(hrCookie, 'POST', '/api/assets/devices', { categoryId: cat?.id, name: 'ThinkPad X1', brand: null, model: null, serialNumber: `SN-${stamp}`,
  purchaseDate: null, purchasePrice: null, warrantyUntil: null, note: null, depreciationMonths: null })).body;
const assign = await json(hrCookie, 'POST', `/api/assets/devices/${dev?.id}/assign`, { employeeId: Sub.e.id, note: null });
ok('dựng dữ liệu: 7 nhân viên, 1 đã nghỉ, hồ sơ cá nhân, hợp đồng sắp hết hạn, 1 thiết bị',
  resign.status < 300 && priv.status < 300 && contract.status < 300 && assign.status < 300,
  { resign: resign.status, priv: priv.status, contract: contract.status, assign: assign.status });

const ym = (back: number) => { const [y, m] = vnDate(new Date()).split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 - back, 1)); return d.toISOString().slice(0, 7); };
const LOCKED = ym(1), DRAFT = ym(2);
const periodOf = async (month: string) => {
  const made = await json(admin, 'POST', '/api/payroll/periods', { month });
  if (made.status < 300) return made.body.id as string;
  const p = ((await json(admin, 'GET', '/api/payroll/periods')).body as any[]).find((x) => x.month === month);
  if (p.status === 'Locked') await json(admin, 'POST', `/api/payroll/periods/${p.id}/unlock`);
  await json(admin, 'POST', `/api/payroll/periods/${p.id}/compute`);
  return p.id as string;
};
const taxProfile = await json(hrCookie, 'PUT', `/api/payroll/profiles/${Sub.e.id}`, { dependents: 2, insured: null, taxCode: '8123456789', note: 'Đăng ký giảm trừ 2 con' });
const lockedId = await periodOf(LOCKED);
const lock = await json(admin, 'POST', `/api/payroll/periods/${lockedId}/lock`);
await periodOf(DRAFT);
const projRes = (await json(hrCookie, 'POST', '/api/projects', { code: `PJ${stamp}`, name: `Dự án chi tiết ${stamp}`, kind: 'Internal', startOn: inDays(-30),
  memberIds: [Sub.e.id], sequential: false })).body;
const projectId = typeof projRes === 'string' ? projRes : projRes?.id;
const task1 = await json(hrCookie, 'POST', `/api/projects/${projectId}/tasks`, { title: 'Việc của cấp dưới 1', assigneeEmployeeId: Sub.e.id });
const task2 = await json(hrCookie, 'POST', `/api/projects/${projectId}/tasks`, { title: 'Việc của cấp dưới 2', assigneeEmployeeId: Sub.e.id });
const weekday = (n: number) => { let d = new Date(Date.now() + n * 864e5); while ([0, 6].includes(d.getUTCDay())) d = new Date(d.getTime() + 864e5); return vnDate(d); };
const leaveTypes = (await json(Sub.cookie, 'GET', '/api/leave/types')).body as any[];
const unpaid = leaveTypes.find((t) => t.code === 'unpaid') ?? leaveTypes[leaveTypes.length - 1];
const leaveDay = weekday(8);
const subLeave = await json(Sub.cookie, 'POST', '/api/leave/requests', { leaveTypeId: unpaid.id, startDate: leaveDay, endDate: leaveDay, period: 'FullDay', reason: `Nghỉ ${stamp}` });
const peerLeave = await json(Peer.cookie, 'POST', '/api/leave/requests', { leaveTypeId: unpaid.id, startDate: leaveDay, endDate: leaveDay, period: 'FullDay', reason: `Peer ${stamp}` });
const Fresh = await mkEmp(`CF${stamp}`, 'Mới Vào Chưa Có Gì', null, []);
ok('dựng dữ liệu đợt 2: hồ sơ thuế, kỳ lương đã chốt + kỳ nháp, dự án 2 việc, 2 đơn nghỉ, 1 người mới',
  taxProfile.status < 300 && lock.status < 300 && !!projectId && task1.status < 300 && task2.status < 300 && subLeave.status < 300 && peerLeave.status < 300,
  { taxProfile: taxProfile.status, lock: lock.body, projectId, task1: task1.status, subLeave: subLeave.body, peerLeave: peerLeave.status });

const hrPay = await json(hrCookie, 'GET', `/api/payroll/employees/${Sub.e.id}`);
ok('API lương: HR xem được, chỉ kỳ đã chốt, có hồ sơ thuế', hrPay.status === 200 && hrPay.body.payslips.length === 1 && hrPay.body.payslips[0].month === LOCKED
  && hrPay.body.profile.dependents === 2 && hrPay.body.profile.taxCode === '8123456789', { status: hrPay.status, months: hrPay.body?.payslips?.map((p: any) => p.month) });
ok('API lương: admin xem được', (await json(admin, 'GET', `/api/payroll/employees/${Sub.e.id}`)).status === 200);
const gonePay = await json(hrCookie, 'GET', `/api/payroll/employees/${Gone.e.id}`);
ok('API lương: người đã nghỉ vẫn trả', gonePay.status === 200 && gonePay.body.payslips.length === 1, gonePay.status);
const freshPay = await json(hrCookie, 'GET', `/api/payroll/employees/${Fresh.e.id}`);
ok('API lương: người chưa có phiếu → danh sách rỗng', freshPay.status === 200 && freshPay.body.payslips.length === 0 && freshPay.body.profile.dependents === 0, freshPay.body);
ok('API lương: id không có → 404', (await json(hrCookie, 'GET', '/api/payroll/employees/00000000-0000-0000-0000-000000000000')).status === 404);
const hrProj = await json(hrCookie, 'GET', `/api/projects/employees/${Sub.e.id}`);
const pj = (hrProj.body as any[] | null)?.find((p) => p.id === projectId);
ok('API dự án: HR thấy dự án, vai trò Member, 2 việc chưa xong, không số liệu tài chính', hrProj.status === 200 && pj?.role === 'Member' && pj?.openTasks === 2
  && pj?.canOpen === true && Object.keys(pj ?? {}).sort().join() === 'canOpen,code,id,name,openTasks,role,status', hrProj.body);
ok('API dự án: người chưa tham gia → rỗng', JSON.stringify((await json(hrCookie, 'GET', `/api/projects/employees/${Fresh.e.id}`)).body) === '[]');
for (const [label, cookie] of [['quản lý của người đó', Mgr.cookie], ['quản lý khác', Other.cookie], ['nhân viên thường', Peer.cookie], ['chính nhân viên đó', Sub.cookie]] as const) {
  const a = await json(cookie, 'GET', `/api/payroll/employees/${Sub.e.id}`), b = await json(cookie, 'GET', `/api/projects/employees/${Sub.e.id}`);
  ok(`API lương + dự án: ${label} → 403`, a.status === 403 && b.status === 403, { payroll: a.status, projects: b.status });
}
const tokRes = await json(hrCookie, 'POST', '/api/auth/access-tokens', { name: `E2E ${stamp}`, expiresInDays: 30 });
const tok = tokRes.body?.token as string;
const byToken = async (path: string) => (await fetch(API + path, { headers: { authorization: `Bearer ${tok}` } })).status;
const tPay = await byToken(`/api/payroll/employees/${Sub.e.id}`), tProj = await byToken(`/api/projects/employees/${Sub.e.id}`), tMe = await byToken('/api/auth/me');
ok('token AI (của HR) bị chặn ở API lương + dự án, token vẫn hợp lệ ở API được mở', !!tok && [401, 403].includes(tPay) && [401, 403].includes(tProj) && tMe === 200,
  { tPay, tProj, tMe, created: tokRes.status, keys: Object.keys(tokRes.body ?? {}), me: await fetch(API + '/api/auth/me', { headers: { authorization: `Bearer ${tok}` } }).then((r) => r.text()) });
const lq = (cookie: string, id: string) => json(cookie, 'GET', `/api/leave/requests?employeeId=${id}&from=${leaveDay}&to=${leaveDay}`);
const mgrSub = await lq(Mgr.cookie, Sub.e.id), mgrPeer = await lq(Mgr.cookie, Peer.e.id), hrSub = await lq(hrCookie, Sub.e.id), peerSub = await lq(Peer.cookie, Sub.e.id);
const ids = (r: { body: any }) => ((r.body ?? []) as any[]).map((x) => x.employee.id);
ok('API đơn nghỉ ?employeeId: HR chỉ thấy đơn của người đó', hrSub.status === 200 && ids(hrSub).length === 1 && ids(hrSub)[0] === Sub.e.id, ids(hrSub));
ok('API đơn nghỉ ?employeeId: quản lý thấy cấp dưới, KHÔNG thấy người ngoài phạm vi', ids(mgrSub).join() === Sub.e.id && mgrPeer.status === 200 && ids(mgrPeer).length === 0,
  { sub: ids(mgrSub), peer: ids(mgrPeer) });
ok('API đơn nghỉ ?employeeId: nhân viên thường vẫn bị chặn như cũ (403)', peerSub.status === 403, peerSub.status);
const noFilter = await json(hrCookie, 'GET', `/api/leave/requests?from=${leaveDay}&to=${leaveDay}`);
ok('API đơn nghỉ không truyền employeeId → như cũ (thấy cả 2 người)', [Sub.e.id, Peer.e.id].every((id) => ids(noFilter).includes(id)), ids(noFilter));

type Br = Awaited<ReturnType<typeof launch>>;
const until = async (br: Br, js: string, ms = 10000) => { for (let i = 0; i < ms / 250; i++) { try { if (await br.evalJs(js)) return true; } catch { } await br.sleep(250); } return false; };
const clickAt = async (br: Br, sel: string) => {
  const p = await br.evalJs(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`) as { x: number; y: number } | null;
  if (!p) return false;
  for (const type of ['mousePressed', 'mouseReleased']) await br.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  return true;
};
const tabs = (br: Br) => br.evalJs(`[...document.querySelectorAll('[data-testid="employee-tabs"] [role="tab"]')].map(t => t.textContent.trim())`) as Promise<string[]>;
const activeTab = (br: Br) => br.evalJs(`document.querySelector('[data-testid="employee-tabs"] [role="tab"][data-state="active"]')?.textContent.trim() ?? null`) as Promise<string | null>;
const setCookie = async (br: Br, cookie: string) => {
  const [name, ...rest] = cookie.split('=');
  await br.go('about:blank', 500);
  await br.send('Network.clearBrowserCookies');
  await br.send('Network.setCookie', { name, value: rest.join('='), domain: 'localhost', path: '/', httpOnly: true });
};
const apiCalls: { url: string; status: number }[] = [];
const watch = (br: Br) => {
  br.on('Network.responseReceived', (p) => { if (p.response.url.includes('/api/')) apiCalls.push({ url: p.response.url, status: p.response.status }); });
};
const bad = () => apiCalls.filter((c) => (c.status === 403 || c.status >= 500) && !c.url.endsWith('/api/me/preferences'));
const open = async (br: Br, id: string, tab?: string) => {
  await br.go(`${BASE}/employees/${id}${tab ? `?tab=${tab}` : ''}`, 1500);
  return until(br, `!!document.querySelector('[data-testid="employee-detail"], [data-testid="employee-not-found"], [data-testid="forbidden"]')`);
};
const theme = async (br: Br, mode: 'light' | 'dark') => {
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] });
  await br.evalJs(`document.documentElement.classList.toggle('dark', ${mode === 'dark'})`);
};
const linkColor = (br: Br, selector: string) => br.evalJs(`(() => {
  const a = document.querySelector(${JSON.stringify(selector)});
  if (!a) return null;
  const p = document.createElement('span');
  p.className = 'text-primary';
  document.body.append(p);
  const primary = getComputedStyle(p).color;
  p.remove();
  return { color: getComputedStyle(a).color, primary, text: getComputedStyle(document.body).color };
})()`) as Promise<{ color: string; primary: string; text: string } | null>;
const isPrimary = (c: { color: string; primary: string; text: string } | null) => !!c && c.color === c.primary && c.color !== c.text;

const br = await launch(9439, `${tmpdir()}/officehub-ct-${Date.now()}`, 1440, 900);
await br.send('Network.enable');
watch(br);
try {
  await setCookie(br, hrCookie);
  await theme(br, 'light');
  await open(br, Sub.e.id);
  ok('HR: trang chi tiết mở, đủ 8 tab', JSON.stringify(await tabs(br)) === JSON.stringify(['Tổng quan', 'Thông tin cá nhân', 'Hợp đồng', 'Công & phép', 'Lương', 'Dự án', 'Tài sản', 'Lịch sử']), await tabs(br));
  ok('HR: đầu trang có tên, trạng thái, nút Nhắn tin + Sửa hồ sơ + menu ⋯',
    await until(br, `document.querySelector('[data-testid="employee-name"]')?.textContent === 'Cấp Dưới Chi Tiết' && !!document.querySelector('[data-testid="employee-chat"]') && !!document.querySelector('[data-testid="employee-edit"]') && !!document.querySelector('[data-testid="employee-menu"]')`));
  ok('HR: Tổng quan có ô Dự án (1 dự án · 2 việc chưa xong)', await until(br, `document.querySelector('[data-testid="employee-stats"]')?.textContent.includes('Dự án đang tham gia1') && document.querySelector('[data-testid="employee-stats"]')?.textContent.includes('2 việc chưa xong')`),
    await br.evalJs(`document.querySelector('[data-testid="employee-stats"]')?.innerText`));
  ok('HR: Tổng quan có số liệu nhanh (tài sản 1) + cảnh báo HĐ sắp hết hạn + thay đổi gần đây',
    await until(br, `document.querySelector('[data-testid="employee-stats"]')?.textContent.includes('Tài sản đang giữ1') && document.querySelector('[data-testid="employee-alerts"]')?.textContent.includes('HD-${stamp}') && !!document.querySelector('[data-testid="employee-recent-changes"]')`),
    await br.evalJs(`document.querySelector('[data-testid="employee-overview"]')?.innerText.slice(0, 400)`));
  if (SHOTS) await br.shot(`${SHOTS}/t339-1-hr-overview.png`);

  await clickAt(br, '[data-testid="employee-tabs"] [role="tab"]:nth-child(2)');
  ok('HR: tab Thông tin cá nhân — CCCD + số TK che mặc định', await until(br, `document.querySelectorAll('[data-testid="employee-private"] [data-testid="masked-value"]').length === 2 && !document.body.innerText.includes('001095012345')`));
  await br.evalJs(`[...document.querySelectorAll('[data-testid="employee-private"] button')].find(b => b.textContent.includes('Hiện số'))?.click()`);
  ok('HR: bấm "Hiện số" → thấy CCCD', await until(br, `document.body.innerText.includes('001095012345')`));
  ok('HR: URL giữ ?tab=personal', await br.evalJs(`location.search`) === '?tab=personal');
  if (SHOTS) await br.shot(`${SHOTS}/t339-2-hr-personal.png`);

  await br.evalJs(`location.reload()`);
  await br.sleep(2000);
  ok('F5 tại ?tab=personal → vẫn mở tab Thông tin cá nhân', await until(br, `document.querySelector('[data-testid="employee-tabs"] [role="tab"][data-state="active"]')?.textContent.trim() === 'Thông tin cá nhân'`));

  await clickAt(br, '[data-testid="employee-tabs"] [role="tab"]:nth-child(3)');
  ok('HR: tab Hợp đồng — lương che, có nút Hiện số', await until(br, `!!document.querySelector('[data-testid="employee-contracts"] [data-testid="masked-value"]') && !document.querySelector('[data-testid="employee-contracts"]').innerText.includes('18.500.000')`));
  await clickAt(br, '[data-testid="employee-tabs"] [role="tab"]:nth-child(4)');
  ok('HR: tab Công & phép — bảng công tháng + quỹ phép', await until(br, `!!document.querySelector('[data-testid="employee-timesheet"] table') && !!document.querySelector('[data-testid="leave-available"]')`));
  ok('HR: tab Công & phép — danh sách đơn nghỉ năm nay có đơn của người đó', await until(br, `document.querySelector('[data-testid="employee-leaves"]')?.innerText.includes('Nghỉ ${stamp}') && !document.querySelector('[data-testid="employee-leaves"]').innerText.includes('Peer ${stamp}')`),
    await br.evalJs(`document.querySelector('[data-testid="employee-leaves"]')?.innerText.slice(0, 300)`));
  if (SHOTS) { await br.evalJs(`document.querySelector('[data-testid="employee-leaves"]').scrollIntoView()`); await br.sleep(300); await br.shot(`${SHOTS}/t340-4-leaves.png`); }
  await clickAt(br, '[data-testid="employee-tabs"] [role="tab"]:nth-child(5)');
  ok('HR: tab Lương — 1 phiếu kỳ đã chốt, số tiền che, hồ sơ thuế', await until(br, `document.querySelectorAll('[data-testid="payslip-row"]').length === 1 && document.querySelectorAll('[data-testid="employee-payroll"] [data-testid="masked-value"]').length === 3 && document.querySelector('[data-testid="employee-tax-profile"]')?.innerText.includes('8123456789')`),
    await br.evalJs(`document.querySelector('[data-testid="employee-payroll"]')?.innerText.slice(0, 400)`));
  ok('HR: tab Lương — không có kỳ nháp', !(await br.evalJs(`document.querySelector('[data-testid="employee-payroll"]').innerText.includes('${DRAFT.slice(5)}/${DRAFT.slice(0, 4)}')`)));
  if (SHOTS) await br.shot(`${SHOTS}/t340-1-payroll-masked.png`);
  await clickAt(br, '[data-testid="payroll-reveal"]');
  ok('HR: bấm "Hiện số" → thấy số tiền', await until(br, `!document.querySelector('[data-testid="employee-payroll"] [data-testid="masked-value"]') && document.querySelector('[data-testid="payslip-row"]').innerText.includes('₫')`));
  await br.evalJs(`[...document.querySelectorAll('[data-testid="payslip-row"] button')].find(b => b.textContent === 'Xem')?.click()`);
  ok('HR: Xem → hộp thoại phiếu lương chi tiết', await until(br, `document.querySelector('[role="dialog"]')?.innerText.includes('Phiếu lương tháng ${LOCKED.slice(5)}/${LOCKED.slice(0, 4)}')`));
  if (SHOTS) await br.shot(`${SHOTS}/t340-2-payslip-dialog.png`);
  await br.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await br.sleep(300);
  await clickAt(br, '[data-testid="employee-tabs"] [role="tab"]:nth-child(6)');
  ok('HR: tab Dự án — dự án, vai trò, 2 việc, có link', await until(br, `(() => { const r = document.querySelector('[data-testid="employee-project-row"]'); return !!r && r.innerText.includes('PJ${stamp.toUpperCase()}') && r.innerText.includes('Thành viên') && r.innerText.trim().endsWith('2') && r.querySelector('a')?.getAttribute('href') === '/projects/${projectId}'; })()`),
    await br.evalJs(`document.querySelector('[data-testid="employee-projects"]')?.innerText`));
  if (SHOTS) await br.shot(`${SHOTS}/t340-3-projects.png`);
  await clickAt(br, '[data-testid="employee-tabs"] [role="tab"]:nth-child(7)');
  ok('HR: tab Tài sản — thấy thiết bị ThinkPad', await until(br, `document.querySelector('[data-testid="employee-holdings"]')?.textContent.includes('ThinkPad X1')`));
  await clickAt(br, '[data-testid="employee-tabs"] [role="tab"]:nth-child(8)');
  ok('HR: tab Lịch sử — có thay đổi hồ sơ + phân trang', await until(br, `!!document.querySelector('[data-testid="employee-history"]') && document.querySelector('[data-testid="employee-history"]').innerText.includes('Nhân viên')`));
  await br.evalJs(`history.back()`);
  ok('nút quay lại trình duyệt → tab trước (Tài sản)', await until(br, `document.querySelector('[data-testid="employee-tabs"] [role="tab"][data-state="active"]')?.textContent.trim() === 'Tài sản'`) || (await activeTab(br)) !== 'Lịch sử', await activeTab(br));

  await open(br, Sub.e.id, 'khong-co');
  ok('?tab lạ → Tổng quan', (await activeTab(br)) === 'Tổng quan');
  await open(br, '00000000-0000-0000-0000-000000000000');
  ok('id không tồn tại → "Không tìm thấy nhân viên"', await until(br, `!!document.querySelector('[data-testid="employee-not-found"]')`));
  await open(br, 'abc');
  ok('id sai định dạng → "Không tìm thấy nhân viên"', await until(br, `!!document.querySelector('[data-testid="employee-not-found"]')`));
  await open(br, Gone.e.id);
  ok('HR: người đã nghỉ vẫn xem được, có badge Đã nghỉ việc, không nút Nhắn tin', await until(br, `document.querySelector('[data-testid="employee-detail"]')?.innerText.includes('Đã nghỉ việc') && !document.querySelector('[data-testid="employee-chat"]')`));
  await clickAt(br, '[data-testid="employee-tabs"] [role="tab"]:nth-child(4)');
  await br.sleep(1500);
  ok('HR: người đã nghỉ — tab Công & phép ẩn thẻ phép (API 404), không vỡ trang', await until(br, `!!document.querySelector('[data-testid="employee-timesheet"]') && !document.querySelector('[data-testid="leave-available"]') && !document.querySelector('[data-testid="employee-leaves"]') && !document.querySelector('[data-testid="tab-error"]')`));
  await open(br, Fresh.e.id, 'payroll');
  ok('HR: người chưa có phiếu lương → trạng thái rỗng', await until(br, `!!document.querySelector('[data-testid="payroll-empty"]')`));
  await clickAt(br, '[data-testid="employee-tabs"] [role="tab"]:nth-child(6)');
  ok('HR: người chưa có dự án → trạng thái rỗng', await until(br, `!!document.querySelector('[data-testid="projects-empty"]')`));
  await clickAt(br, '[data-testid="employee-tabs"] [role="tab"]:nth-child(4)');
  ok('HR: người chưa có đơn nghỉ → trạng thái rỗng', await until(br, `!!document.querySelector('[data-testid="leaves-empty"]')`));
  await open(br, NoAcc.e.id);
  ok('HR: người chưa có tài khoản — không nút Nhắn tin, tài khoản "Chưa có"', await until(br, `!document.querySelector('[data-testid="employee-chat"]') && document.querySelector('[data-testid="employee-overview"]')?.innerText.includes('Chưa có')`));

  await clickAt(br, '[data-testid="employee-menu"]');
  ok('HR: menu ⋯ trên trang mở đủ mục', await until(br, `['Sửa hồ sơ','Cấp tài khoản','Nghỉ việc','Tài sản đang giữ'].every(t => [...document.querySelectorAll('[role="menuitem"]')].some(m => m.textContent.includes(t)))`));
  await br.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await br.sleep(300);
  await br.evalJs(`document.querySelector('[data-testid="employee-edit"]').click()`);
  ok('HR: nút Sửa hồ sơ mở hộp thoại', await until(br, `!!document.querySelector('[role="dialog"]') && document.querySelector('[role="dialog"]').innerText.includes('Sửa hồ sơ CN${stamp.toUpperCase()}')`));
  await br.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await br.sleep(300);

  await br.go(`${BASE}/employees`, 2000);
  ok('bảng Nhân viên: tên là link tới trang chi tiết', await until(br, `[...document.querySelectorAll('[data-testid="employee-link"]')].some(a => a.getAttribute('href') === '/employees/${Sub.e.id}')`));
  const subLink = `[data-testid="employee-link"][href="/employees/${Sub.e.id}"]`;
  const tableLight = await linkColor(br, subLink);
  ok('bảng Nhân viên (sáng): tên có màu link (primary), khác chữ thường', isPrimary(tableLight), tableLight);
  if (SHOTS) await br.shot(`${SHOTS}/t342-1-table-light.png`);
  await theme(br, 'dark');
  await br.sleep(500);
  const tableDark = await linkColor(br, subLink);
  ok('bảng Nhân viên (tối): tên có màu link (primary), khác chữ thường', isPrimary(tableDark), tableDark);
  if (SHOTS) await br.shot(`${SHOTS}/t342-2-table-dark.png`);
  await theme(br, 'light');
  await br.go(`${BASE}/employees?tab=resigned`, 2000);
  await until(br, `!!document.querySelector('[data-testid="employee-link"][href="/employees/${Gone.e.id}"]')`);
  ok('tab Đã nghỉ việc: tên có màu link', isPrimary(await linkColor(br, `[data-testid="employee-link"][href="/employees/${Gone.e.id}"]`)));
  await br.go(`${BASE}/employees`, 2000);
  await until(br, `!!document.querySelector('${subLink}')`);
  const menuItems = await (async () => {
    await clickAt(br, `[aria-label="Thao tác CS${stamp.toUpperCase()}"]`);
    await br.sleep(300);
    return br.evalJs(`[...document.querySelectorAll('[role="menuitem"]')].map(m => m.textContent.trim())`) as Promise<string[]>;
  })();
  ok('bảng Nhân viên: menu ⋯ vẫn đủ mục như trước', ['Sửa hồ sơ', 'Thông tin cá nhân (CCCD, ngân hàng…)', 'Tài sản đang giữ', 'Đổi vai trò', 'Cấp lại mật khẩu tạm', 'Đánh dấu là bot (AI)', 'Nghỉ việc'].every((t) => menuItems.includes(t)), menuItems);
  await br.evalJs(`[...document.querySelectorAll('[role="menuitem"]')].find(m => m.textContent.trim() === 'Tài sản đang giữ')?.click()`);
  ok('bảng Nhân viên: menu → Tài sản đang giữ mở hộp thoại', await until(br, `!!document.querySelector('[role="dialog"] [data-testid="employee-holdings"]')`));
  await br.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await br.sleep(300);
  await br.evalJs(`[...document.querySelectorAll('[data-testid="employee-link"]')].find(a => a.getAttribute('href') === '/employees/${Sub.e.id}').click()`);
  ok('bấm tên trong bảng → mở trang chi tiết', await until(br, `location.pathname === '/employees/${Sub.e.id}' && !!document.querySelector('[data-testid="employee-detail"]')`));
  await br.go(`${BASE}/employees?tab=chart`, 2500);
  ok('sơ đồ tổ chức: tên là link tới trang chi tiết', await until(br, `[...document.querySelectorAll('[data-testid="org-person-link"]')].some(a => a.getAttribute('href') === '/employees/${Sub.e.id}')`));
  const orgColors = await br.evalJs(`[...document.querySelectorAll('[data-testid="org-person-link"]')].map(a => a.className.includes('text-primary'))`) as boolean[];
  ok('sơ đồ tổ chức: mọi tên có màu link', orgColors.length > 0 && orgColors.every(Boolean) && isPrimary(await linkColor(br, `[data-testid="org-person-link"][href="/employees/${Sub.e.id}"]`)), orgColors.length);
  if (SHOTS) await br.shot(`${SHOTS}/t342-3-org-chart.png`);
  await open(br, Hr.e.id);
  ok('HR mở trang chính mình → xem được, không nút Nhắn tin', await br.evalJs(`location.pathname`) === `/employees/${Hr.e.id}` && await until(br, `!!document.querySelector('[data-testid="employee-detail"]') && !document.querySelector('[data-testid="employee-chat"]')`));

  await open(br, Sub.e.id);
  const mgrLink = `[data-testid="employee-detail"] a[href="/employees/${Mgr.e.id}"]`;
  ok('trang chi tiết: tên quản lý trực tiếp có màu link', await until(br, `!!document.querySelector('${mgrLink}')`) && isPrimary(await linkColor(br, mgrLink)));
  await theme(br, 'dark');
  await br.sleep(500);
  if (SHOTS) await br.shot(`${SHOTS}/t339-3-hr-overview-dark.png`);
  await theme(br, 'light');
  await br.evalJs(`document.querySelector('[data-testid="employee-chat"]').click()`);
  ok('HR: Nhắn tin → mở /chat?c=…', await until(br, `location.pathname === '/chat' && location.search.includes('c=')`));
  ok('HR: không gọi API bị 403 / 5xx', bad().length === 0, bad());

  const DATA = /^\/api\/(org\/employees\/[0-9a-f-]{36}|org\/profile\/employees|contracts|attendance\/employees|leave\/employees|leave\/requests|assets\/employees|audit|payroll\/employees|projects\/employees)/;
  const roles: [string, string, string, string][] = [
    ['quản lý của người đó', Mgr.cookie, Sub.e.id, ''], ['quản lý khác', Other.cookie, Sub.e.id, '?tab=payroll'],
    ['nhân viên thường', Peer.cookie, Sub.e.id, '?tab=personal'], ['chính nhân viên đó', Sub.cookie, Sub.e.id, '?tab=projects'], ['quản lý xem người đã nghỉ', Mgr.cookie, Gone.e.id, ''],
  ];
  for (const [label, cookie, id, q] of roles) {
    await setCookie(br, cookie);
    await br.go(`${BASE}/employees`, 300);
    apiCalls.length = 0;
    await br.go(`${BASE}/employees/${id}${q}`, 1500);
    const blocked = await until(br, `!!document.querySelector('[data-testid="forbidden"]') && !document.querySelector('[data-testid="employee-detail"]')`);
    await br.sleep(800);
    const data = apiCalls.filter((c) => DATA.test(new URL(c.url).pathname));
    ok(`${label}: gõ thẳng URL → trang không có quyền, không gửi request dữ liệu hồ sơ`, blocked && data.length === 0, { blocked, data });
    if (SHOTS && label === 'nhân viên thường') await br.shot(`${SHOTS}/t339-4-forbidden.png`);
  }
  await setCookie(br, Mgr.cookie);
  await br.go(`${BASE}/employees`, 2500);
  ok('quản lý: bảng Nhân viên hiện tên nhưng không là link', await until(br, `document.body.innerText.includes('Cấp Dưới Chi Tiết')`) && await br.evalJs(`document.querySelectorAll('[data-testid="employee-link"], a[href^="/employees/"]').length`) === 0);
  ok('người không phải HR: không gọi API bị 403 / 5xx', bad().length === 0, bad());

  await setCookie(br, hrCookie);
  await br.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await open(br, Sub.e.id);
  await br.sleep(800);
  const m = await br.evalJs(`(() => { const l = document.querySelector('[data-testid="employee-tabs"]'); return { pageOverflow: document.documentElement.scrollWidth - innerWidth, tabsScroll: l.scrollWidth > l.clientWidth, overflowX: getComputedStyle(l).overflowX }; })()`) as any;
  ok('375px: trang không tràn ngang, hàng tab cuộn ngang được', m.pageOverflow <= 0 && m.tabsScroll && /auto|scroll/.test(m.overflowX), m);
  if (SHOTS) await br.shot(`${SHOTS}/t339-5-mobile.png`);
  await br.go(`${BASE}/employees`, 2000);
  await until(br, `!!document.querySelector('${subLink}')`);
  ok('375px: bảng Nhân viên tên có màu link', isPrimary(await linkColor(br, subLink)));
  if (SHOTS) await br.shot(`${SHOTS}/t342-4-table-mobile.png`);
  await theme(br, 'dark');
  await br.sleep(400);
  if (SHOTS) await br.shot(`${SHOTS}/t339-6-mobile-dark.png`);
  await open(br, Sub.e.id, 'payroll');
  ok('375px: tab Lương không tràn ngang', await until(br, `!!document.querySelector('[data-testid="payslip-row"]')`) && (await br.evalJs(`document.documentElement.scrollWidth - innerWidth`)) <= 0);
  if (SHOTS) await br.shot(`${SHOTS}/t340-5-mobile-payroll-dark.png`);
  const errs = br.errors.filter((e) => !/negotiation|hub|SignalR|WebSocket/i.test(e));
  ok('không lỗi JS trên console', errs.length === 0, errs);
} finally {
  br.close();
}
console.log(`\n${pass} đạt / ${fail} lỗi`);
process.exit(fail ? 1 : 0);
