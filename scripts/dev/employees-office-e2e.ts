// E2E: trạng thái văn phòng ảo ở trang Nhân viên (TEST-347) — quyền HR / quản lý / nhân viên, khoá nội bộ, lọc + phân trang, giao diện, tắt Realtime.
// CHỈ DB tạm. Script tự chạy Realtime (để tắt được giữa chừng): RT_DLL = OfficeHub.Realtime.dll đã build, môi trường Realtime lấy từ shell
// (ConnectionStrings, DataProtection__KeysPath, Chat__*). Api :5347 (Realtime__BaseUrl=RT_URL), Vite BASE_URL (VITE_RT_TARGET=RT_URL).
//   E2E_LOCAL_DB=1 API_URL=… RT_URL=… BASE_URL=… RT_DLL=… ADMIN_LOGIN=… ADMIN_PASSWORD=… [SHOTS_DIR=…] bun scripts/dev/employees-office-e2e.ts
// Mỗi lượt cần DB tạm mới: khoá 2FA của admin seed chỉ giữ trong bộ nhớ, script không đọc / ghi file khoá.
import { BASE, launch } from './cdp';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5347';
const RT = process.env.RT_URL ?? 'http://localhost:5348';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const API_KEY = process.env.Chat__ApiToRealtimeKey!, MCP_KEY = process.env.Chat__McpToRealtimeKey!;
const SHOTS = process.env.SHOTS_DIR;
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 600) : ''}`);
};
const keys: Record<string, string> = {};
const cookieOf = (r: Response, name: string) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => c.startsWith(name + '=')).at(-1) ?? '';
const login = async (user: string, password: string): Promise<string> => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: user, password }) });
  const body = await r.json().catch(() => null) as any;
  if (r.status === 403 && body?.title === '2fa_required') {
    if (!keys[user]) throw new Error('Tài khoản đã bật 2FA từ lượt trước: script không lưu khoá ra đĩa, chạy lại trên DB tạm mới');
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
  }
  return cookie;
};
const json = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};

const rtDll = resolve(process.env.RT_DLL!);
const rtDir = resolve(dirname(rtDll), '../../..');
const startRealtime = () => Bun.spawn(['dotnet', rtDll], { cwd: rtDir, env: { ...process.env, ASPNETCORE_URLS: RT, Realtime__ApiBaseUrl: API }, stdout: 'ignore', stderr: 'ignore' });
const rtReady = async () => { for (let i = 0; i < 100; i++) { try { if ((await fetch(`${RT}/health`)).ok) return; } catch {} await Bun.sleep(300); } };
let realtime = startRealtime();
const stopRealtime = async () => { realtime.kill(); await realtime.exited; };
let br: Awaited<ReturnType<typeof launch>> | null = null;

try {
  await rtReady();

  const PW = 'E2e-Local-2026';
  const stamp = Date.now().toString(36).slice(-5);
  const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
  const pos = (await json(admin, 'POST', '/api/org/positions', { name: `NV VP ${stamp}`, level: 7, financePermissions: 0 })).body;
  const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Kỹ thuật ${stamp}`, code: `VP${stamp}` })).body;
  let seq = 1;
  const mkEmp = async (name: string, roles = ['employee'], managerId: string | null = null) => {
    const code = `VP${seq++}${stamp}`, user = `e2e.vp.${code.toLowerCase()}`;
    const e = (await json(admin, 'POST', '/api/org/employees', { code, fullName: name, email: `${user}@e2e.test`, phone: null, dateOfBirth: null,
      departmentId: dept, positionId: pos, managerId, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
    const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
    const c = await login(user, acc.tempPassword);
    await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
    const cookie = await login(user, PW);
    const userId = (await json(cookie, 'GET', '/api/auth/me')).body?.id as string;
    return { id: e.id as string, code: e.code as string, name, cookie, userId };
  };
  const Hr = await mkEmp('Nhân Sự Xem', ['employee', 'hr']);
  const Mgr = await mkEmp('Quản Lý Nhóm', ['employee', 'manager']);
  const Staff = await mkEmp('Nhân Viên Thường', ['employee'], Mgr.id);
  const Work = await mkEmp('Bot Đang Làm', ['employee'], Mgr.id);
  const Idle = await mkEmp('Bot Rảnh', ['employee'], Mgr.id);
  const Err = await mkEmp('Bot Gặp Lỗi');
  const Away = await mkEmp('Người Vắng Mặt', ['employee'], Mgr.id);
  const Peer = await mkEmp('Đồng Nghiệp Khác');

  const report = async (who: { userId: string; name: string }, extra: Record<string, unknown>) =>
    (await fetch(`${RT}/rt/internal/bot-activity`, { method: 'POST', headers: { 'X-Internal-Key': MCP_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ userId: who.userId, name: who.name, activity: 'Việc', fromRunner: true, ...extra }) })).status;
  const signalR = await import(new URL('../../frontend/node_modules/@microsoft/signalr/dist/esm/index.js', import.meta.url).href) as any;
  const enter = async (cookie: string) => {
    const hub = new signalR.HubConnectionBuilder().withUrl(`${RT}/rt/hub/office`, { headers: { cookie }, transport: signalR.HttpTransportType.WebSockets, skipNegotiation: true })
      .configureLogging(signalR.LogLevel.None).build();
    for (const m of ['Welcome', 'PlayerJoined', 'PlayerLeft', 'Positions', 'BotStatus', 'BotAlert', 'Chat', 'Kicked', 'ScreenChanged', 'LookChanged']) hub.on(m, () => {});
    await hub.start();
    return hub;
  };
  const beat = async () => {
    await report(Work, { busy: true, task: 'TEST-12 · Sửa biểu mẫu đăng nhập trên điện thoại màn hình nhỏ' });
    await report(Idle, { busy: false });
    await report(Err, { busy: false, error: { text: 'Hết lượt chạy', task: 'TEST-15 · Triển khai' } });
  };
  await beat();
  const staffHub = await enter(Staff.cookie);
  const peerHub = await enter(Peer.cookie);
  await Bun.sleep(600);

  const raw = async (path: string, key?: string) => fetch(RT + path, { headers: key ? { 'X-Internal-Key': key } : {} });
  const PATH = '/rt/internal/office-presence';
  ok('Realtime: không khoá / khoá sai / khoá chiều Mcp → 401',
    (await raw(PATH)).status === 401 && (await raw(PATH, 'x'.repeat(44))).status === 401 && (await raw(PATH, MCP_KEY)).status === 401);
  const rtBody = await (await raw(PATH, API_KEY)).text();
  ok('Realtime: khoá Api → 200, không toạ độ / luồng hoạt động', rtBody.includes(Work.userId) && !/"x"|"z"|"activity"|"events"/.test(rtBody), rtBody);
  ok('khoá Api không mở được đường nội bộ khác',
    (await fetch(`${RT}/rt/internal/bot-activity`, { method: 'POST', headers: { 'X-Internal-Key': API_KEY, 'content-type': 'application/json' }, body: '{}' })).status === 401);

  const statusOf = async (cookie: string) => (await json(cookie, 'GET', '/api/org/employees/office-presence')).body as { available: boolean; items: any[] };
  const ids = (xs: any[], key = 'employeeId') => xs.map((x) => x[key]).sort().join();
  const want = (...x: { id: string }[]) => ids(x, 'id');
  const hr = await statusOf(Hr.cookie), mgr = await statusOf(Mgr.cookie), staff = await statusOf(Staff.cookie), away = await statusOf(Away.cookie);
  ok('HR thấy đủ người có mặt', hr.available && ids(hr.items) === want(Work, Idle, Err, Staff, Peer), hr);
  ok('quản lý chỉ thấy cấp dưới', ids(mgr.items) === want(Work, Idle, Staff), mgr);
  ok('nhân viên thường chỉ thấy bản thân', ids(staff.items) === want(Staff), staff);
  ok('người vắng mặt không thấy ai', away.available && away.items.length === 0, away);
  const by = (e: { id: string }) => hr.items.find((x) => x.employeeId === e.id);
  ok('trạng thái: đang làm / rảnh / cần chú ý / người thật',
    by(Work)?.status === 'working' && by(Work)?.detail.startsWith('TEST-12') && by(Idle)?.status === 'idle' && !!by(Idle)?.detail
    && by(Err)?.status === 'attention' && by(Err)?.detail === 'Hết lượt chạy · TEST-15' && by(Staff)?.status === 'person', hr.items);
  ok('chưa đăng nhập → 401', (await fetch(`${API}/api/org/employees/office-presence`)).status === 401);

  const list = async (cookie: string, q: string) => (await json(cookie, 'GET', `/api/org/employees?inOffice=true&${q}`)).body;
  const p1 = await list(Hr.cookie, 'page=1&pageSize=2'), p3 = await list(Hr.cookie, 'page=3&pageSize=2');
  ok('lọc trước phân trang: tổng 5, 3 trang', p1.total === 5 && p1.items.length === 2 && p3.items.length === 1, { p1: p1.total, p3: p3.items?.length });
  const mgrList = await list(Mgr.cookie, 'page=1&pageSize=20'), staffList = await list(Staff.cookie, 'page=1&pageSize=20');
  ok('lọc trong phạm vi được xem (quản lý 3, nhân viên 1)', mgrList.total === 3 && staffList.total === 1 && staffList.items[0].id === Staff.id, { m: mgrList.total, s: staffList.total });

  br = await launch(9347, `${tmpdir()}/oh-vp-chrome-${stamp}`, 1440, 900);
  const b = br;
  const [name, ...rest] = Hr.cookie.split('=');
  await b.go('about:blank', 300);
  await b.send('Network.setCookie', { name, value: rest.join('='), domain: 'localhost', path: '/', httpOnly: true });
  const theme = async (mode: 'light' | 'dark') => {
    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] });
    await b.evalJs(`document.documentElement.classList.toggle('dark', ${mode === 'dark'})`);
    await b.sleep(400);
  };
  const shot = async (n: string) => { if (SHOTS) await b.shot(`${SHOTS}/${n}.png`); };
  const until = async (expr: string, ms: number) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (await b.evalJs(expr)) return Date.now() - t0; await b.sleep(300); }
    return -1;
  };
  const rowText = (code: string) => `([...document.querySelectorAll('tbody tr')].find(r => r.textContent.includes('${code}'))?.textContent ?? '')`;
  const filterText = `(document.querySelector('[data-testid="filter-in-office"]')?.textContent.trim() ?? '')`;
  const rows = `document.querySelectorAll('tbody tr').length`;
  const click = async (sel: string) => {
    const r = await b.evalJs(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`) as number[];
    for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x: r[0], y: r[1], button: 'left', clickCount: 1 });
    await b.sleep(900);
  };

  await beat();
  await b.go(`${BASE}/employees`, 3500);
  await theme('light');
  ok('nút lọc hiện đúng số 5', await until(`${filterText}.endsWith('· 5')`, 8000) >= 0, await b.evalJs(filterText));
  ok('cột "Văn phòng ảo" ngay sau "Họ tên"', await b.evalJs(`(() => { const h = [...document.querySelectorAll('thead th')].map(x => x.textContent.trim()); return h[h.indexOf('Họ tên') + 1] === 'Văn phòng ảo'; })()`));
  ok('chấm có nhãn cho trình đọc màn hình', await b.evalJs(`[...document.querySelectorAll('[data-testid="office-dot"]')].length === 5 && [...document.querySelectorAll('[data-testid="office-dot"]')].every(d => d.getAttribute('role') === 'img' && d.getAttribute('aria-label'))`));
  ok('chữ trạng thái đúng từng dòng', await b.evalJs(`${rowText(Work.code)}.includes('Đang làm việc') && ${rowText(Idle.code)}.includes('Đang rảnh') && ${rowText(Err.code)}.includes('Cần chú ý') && ${rowText(Staff.code)}.includes('Đang ở văn phòng') && ${rowText(Away.code)}.includes('—')`));
  ok('mở trang Nhân viên không làm mình hiện trong 3D', !(await (await raw(PATH, API_KEY)).text()).includes(Hr.userId));
  await shot('01-sang');
  await theme('dark');
  await shot('02-toi');
  await theme('light');

  const awayHub = await enter(Away.cookie);
  const inMs = await until(`${rowText(Away.code)}.includes('Đang ở văn phòng')`, 17000);
  ok('vào văn phòng → bảng đổi trong ≤ 15 giây', inMs >= 0 && inMs <= 16000, inMs);
  await click('[data-testid="filter-in-office"]');
  await beat();
  ok('bật lọc: chỉ còn người có mặt (6)', await until(`${rows} === 6 && ${filterText}.endsWith('· 6')`, 5000) >= 0, await b.evalJs(rows));
  await shot('03-loc');
  await awayHub.stop();
  const outMs = await until(`${rows} === 5`, 17000);
  ok('rời văn phòng khi đang lọc → dòng biến mất trong ≤ 15 giây', outMs >= 0 && outMs <= 16000, outMs);
  await click('[data-testid="filter-in-office"]');

  await b.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await beat();
  await b.go(`${BASE}/employees`, 3500);
  ok('375px: nội dung tab Nhân viên không tràn ngang', await b.evalJs(`[...document.querySelectorAll('[role=tabpanel] *')].every(e => !!e.closest('table') || e.getBoundingClientRect().right <= 376)`));
  ok('375px: còn nút lọc và chấm', await until(`!!document.querySelector('[data-testid="filter-in-office"]') && !!document.querySelector('[data-testid="office-dot"]')`, 6000) >= 0);
  await shot('04-375');
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await b.go(`${BASE}/employees?tab=resigned`, 3000);
  ok('tab Đã nghỉ việc: không cột, chấm, nút lọc', await b.evalJs(`!document.querySelector('[data-testid="filter-in-office"]') && !document.querySelector('[data-testid="office-dot"]') && ![...document.querySelectorAll("thead th")].some(h => h.textContent.includes("Văn phòng ảo"))`));

  const extras: { userId: string; name: string }[] = [];
  for (let i = 0; i < 7; i++) {
    const code = `VPX${i}${stamp}`, user = `e2e.vp.${code.toLowerCase()}`, fullName = `Bot Thêm ${i + 1}`;
    const e = (await json(admin, 'POST', '/api/org/employees', { code, fullName, email: `${user}@e2e.test`, phone: null, dateOfBirth: null,
      departmentId: dept, positionId: pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
    const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
    extras.push({ userId: acc.userId, name: fullName });
  }
  for (const x of extras) await report(x, { busy: false });
  await b.evalJs(`localStorage.setItem('officehub.pageSize.employees', '10')`);
  await b.go(`${BASE}/employees`, 3000);
  await beat();
  await click('[data-testid="filter-in-office"]');
  ok('đang lọc, trang 10 dòng', await until(`${rows} === 10 && !!document.querySelector('[aria-label="Chọn cả trang"]')`, 6000) >= 0, await b.evalJs(rows));
  await click('[aria-label="Chọn cả trang"]');
  const selectAll = `[...document.querySelectorAll('button')].find(x => x.textContent.includes('nhân viên khớp bộ lọc'))`;
  ok('có nút "Chọn tất cả" khi đang lọc', await until(`!!${selectAll}`, 3000) >= 0, await b.evalJs(filterText));
  await staffHub.stop();
  await peerHub.stop();
  await stopRealtime();
  await b.evalJs(`${selectAll}?.click()`);
  ok('mất Realtime rồi bấm "Chọn tất cả": báo không rõ ai đang ở văn phòng', await until(`document.body.textContent.includes('Không rõ ai đang ở văn phòng nên chưa lọc được')`, 6000) >= 0);
  await shot('06-chon-tat-ca-mat-ket-noi');
  ok('mất Realtime rồi bấm "Chọn tất cả": không chọn thêm ai ngoài bộ lọc',
    await until(`document.querySelector('[data-testid="filter-in-office"]').disabled`, 8000) >= 0
    && await b.evalJs(`!document.body.textContent.includes('toàn bộ khớp bộ lọc') && !/Đã chọn (?!10 )\\d+ nhân viên/.test(document.body.textContent)`),
    await b.evalJs(`document.body.textContent.match(/Đã chọn[^)]{0,60}/)?.[0] ?? ''`));
  realtime = startRealtime();
  await rtReady();
  await beat();
  ok('Realtime phục hồi (không tải lại trang): nút lọc mở lại', await until(`!document.querySelector('[data-testid="filter-in-office"]').disabled && !!document.querySelector('[data-testid="office-dot"]')`, 25000) >= 0, await b.evalJs(filterText));
  await b.sleep(1500);
  ok('Realtime phục hồi: bộ lọc vẫn tắt, không còn lượt chọn cũ',
    await b.evalJs(`document.querySelector('[data-testid="filter-in-office"]').getAttribute('aria-pressed') === 'false' && !/Đã chọn \\d+ nhân viên/.test(document.body.textContent) && !document.querySelector('tbody tr[data-state="selected"]')`),
    await b.evalJs(`[document.querySelector('[data-testid="filter-in-office"]').getAttribute('aria-pressed'), document.querySelectorAll('tbody tr[data-state="selected"]').length]`));
  await shot('07-phuc-hoi');
  await stopRealtime();
  await b.evalJs(`localStorage.removeItem('officehub.pageSize.employees')`);
  await b.go(`${BASE}/employees`, 3000);
  const refused = await json(Hr.cookie, 'GET', '/api/org/employees?inOffice=true');
  ok('tắt Realtime: lọc "đang ở văn phòng" → 409, không trả cả danh sách', refused.status === 409 && !Array.isArray(refused.body), refused.status);
  ok('tắt Realtime → cột "Không rõ", nút lọc khoá trong ≤ 20 giây',
    await until(`${rowText(Work.code)}.includes('Không rõ') && document.querySelector('[data-testid="filter-in-office"]').disabled`, 20000) >= 0, await b.evalJs(filterText));
  ok('tắt Realtime → danh sách vẫn đủ, không còn chấm', await b.evalJs(`${rows} >= 8 && !document.querySelector('[data-testid="office-dot"]')`), await b.evalJs(rows));
  await shot('05-tat-realtime');
  const t0 = Date.now();
  const down = await statusOf(Hr.cookie);
  const downList = (await json(Hr.cookie, 'GET', '/api/org/employees?page=1&pageSize=20')).body;
  ok('tắt Realtime: API trả available=false, danh sách vẫn tải, chờ ngắn', down.available === false && down.items.length === 0 && downList.total >= 8 && Date.now() - t0 < 6000,
    { down, total: downList.total, ms: Date.now() - t0 });
} finally {
  br?.close();
  realtime.kill();
}
console.log(`\n${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
