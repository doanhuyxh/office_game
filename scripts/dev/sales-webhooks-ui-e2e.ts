// E2E giao diện "Webhook khách hàng" (/sales/webhooks, Chrome headless): menu Chung ngay dưới "Công cụ AI (MCP)", trạng thái rỗng, tạo webhook qua form
// (chọn kênh) → hộp "Thông tin kết nối" (URL + khoá whk_ + curl), thẻ kết nối, gọi webhook thật → nhật ký → bấm mã khách mở sheet khách,
// nút "Webhook" ở trang Khách hàng, sáng / tối, 375 px không cuộn ngang, không lỗi console.
// CHỈ DB tạm. Api trỏ DB tạm + Vite: VITE_API_TARGET=http://localhost:5181 bunx vite --port 5179
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5181 BASE_URL=http://localhost:5179 ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/sales-webhooks-ui-e2e.ts
// Ảnh: SHOTS_DIR (mặc định <tmp>/sales-webhooks-ui).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5181';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const SHOTS = process.env.SHOTS_DIR ?? `${tmpdir()}/sales-webhooks-ui`;
mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 600) : ''}`);
};
const KEYS_FILE = `${tmpdir()}/officehub-e2e-2fa-keys-${new URL(API).port}.json`;
const keys: Record<string, string> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, 'utf8')) : {};
const cookieOf = (r: Response, name: string) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => c.startsWith(name + '=')).at(-1) ?? '';
const login = async (login: string, password: string): Promise<string> => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password }) });
  const body = await r.json().catch(() => null) as any;
  if (r.status === 403 && body?.title === '2fa_required') {
    const r2 = await fetch(`${API}/api/auth/login/2fa`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieOf(r, 'officehub.2fa') },
      body: JSON.stringify({ code: totp(keys[login]!), isRecoveryCode: false, rememberMe: true }) });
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
    keys[login] = s.body.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
  }
  return cookie;
};
const json = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};

const PW = 'E2e-Local-2026';
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
const stamp = Date.now().toString(36).slice(-5);
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `WUI ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Webhook UI ${stamp}`, code: `WU${stamp}` })).body;
const user = `e2e.whkui.${stamp}`;
const emp = (await json(admin, 'POST', '/api/org/employees', { code: `WU${stamp}`, fullName: 'Sale Giao Diện', email: `${user}@e2e.test`, phone: null, dateOfBirth: null,
  departmentId: dept, positionId: pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
const acc = (await json(admin, 'POST', `/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
await json(await login(user, acc.tempPassword), 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });

const br = await launch(9431, `${tmpdir()}/whk-ui-${stamp}`);
type Br = typeof br;
const clickAt = async (b: Br, expr: string) => {
  const r = await b.evalJs(`(() => { const e = ${expr}; if (!e) return null; e.scrollIntoView({ block: 'center' }); const x = e.getBoundingClientRect(); return { x: x.x + x.width / 2, y: x.y + x.height / 2 }; })()`);
  if (!r) throw new Error(`Không thấy phần tử: ${expr}`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'] as const)
    await b.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1, pointerType: 'mouse' });
  await b.sleep(600);
};
const btn = (label: string, scope = 'document') => `[...${scope}.querySelectorAll('button, a')].find((e) => e.innerText.trim().endsWith(${JSON.stringify(label)}))`;
const dialog = `document.querySelector('[role="dialog"]')`;
const bodyText = () => br.evalJs('document.body.innerText') as Promise<string>;
const noHScroll = () => br.evalJs('document.documentElement.scrollWidth <= window.innerWidth + 1');
const theme = async (t: 'light' | 'dark', url: string) => {
  // Theme đồng bộ theo tài khoản (/api/me/preferences) — đặt cả server lẫn localStorage
  await br.evalJs(`fetch('/api/me/preferences').then((r) => r.json()).then((p) => fetch('/api/me/preferences', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...p, theme: { ...(p.theme ?? { palette: 'default' }), mode: '${t}' } }) }))`);
  await br.evalJs(`localStorage.setItem('officehub:theme', '${t}')`);
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: t }] });
  await br.go(url, 3000);
};
const URL_W = `${BASE}/sales/webhooks`;
/** Chờ biểu thức JS đúng (tối đa ~8 giây). */
const waitFor = async (expr: string, ms = 8000) => {
  for (let t = 0; t < ms; t += 250) { if (await br.evalJs(`(() => { try { return !!(${expr}); } catch { return false; } })()`)) return true; await br.sleep(250); }
  return false;
};
const card = `document.querySelector('[data-testid="inbound-webhook"]')`;

try {
  ok('Đăng nhập UI', (await br.login(user, PW)) === 200);
  await theme('light', URL_W);
  const nav = await br.evalJs(`[...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => h === '/mcp-tools' || h === '/sales/webhooks' || h === '/ai-access')`) as string[];
  ok('Menu: "Webhook khách hàng" ngay dưới "Công cụ AI (MCP)"', nav.join() === '/ai-access,/mcp-tools,/sales/webhooks', nav);
  ok('Menu không có mục admin "Webhook nhận dữ liệu" với nhân viên', !(await br.evalJs(`!!document.querySelector('a[href="/webhooks"]')`)));
  ok('Trạng thái rỗng + hướng dẫn (trường nhận, body mẫu)', /Chưa có webhook nào/.test(await bodyText()) && /Trường nhận/.test(await bodyText()) && /externalId/.test(await bodyText()));
  await br.shot(`${SHOTS}/1-empty-light.png`);

  // Tạo qua form
  await clickAt(br, btn('Tạo webhook'));
  ok('Mở form tạo', !!(await br.evalJs(`!!document.querySelector('#wh-name')`)));
  await br.evalJs(`(() => { const i = document.querySelector('#wh-name'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Form website UI'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await clickAt(br, btn('Tạo webhook', dialog));
  ok('Thiếu kênh → lỗi dưới ô', /Chọn kênh khách đến mặc định/.test(await br.evalJs(`${dialog}.innerText`)));
  await clickAt(br, `document.querySelector('#wh-channel')`);
  await clickAt(br, `[...document.querySelectorAll('[role="option"]')].find((o) => o.innerText.trim() === 'Quảng cáo trả phí')`);
  await clickAt(br, btn('Tạo webhook', dialog));
  await br.sleep(800);
  const dlg = await br.evalJs(`${dialog}?.innerText ?? ''`) as string;
  const secret = (dlg.match(/whk_[A-Za-z0-9_-]{43}/) ?? [])[0] ?? '';
  ok('Hộp "Thông tin kết nối": URL + khoá whk_ + lệnh curl + cảnh báo một lần', /Thông tin kết nối/.test(dlg) && !!secret && /curl -X POST/.test(dlg)
    && /\/api\/sales\/public\/webhooks\//.test(dlg) && /một lần/.test(dlg), dlg.slice(0, 400));
  await br.shot(`${SHOTS}/2-secret-dialog.png`);
  await clickAt(br, btn('Đã chép, đóng'));
  const cards = await br.evalJs(`document.querySelectorAll('[data-testid="inbound-webhook"]').length`);
  const cardText = await br.evalJs(`document.querySelector('[data-testid="inbound-webhook"]')?.innerText ?? ''`) as string;
  ok('Thẻ kết nối: tên, Đang nhận, nguồn mặc định, khoá rút gọn, không lộ khoá', cards === 1 && /Form website UI/.test(cardText) && /Đang nhận/.test(cardText)
    && /Quảng cáo trả phí/.test(cardText) && cardText.includes(`whk_…${secret.slice(-4)}`) && !cardText.includes(secret), cardText);

  // Gọi thật rồi xem nhật ký
  // Lấy id từ chính phiên trình duyệt (đăng nhập lần hai sẽ đá phiên này ra — mỗi lúc chỉ một thiết bị)
  const id = await br.evalJs(`fetch('/api/sales/webhooks').then((r) => r.json()).then((l) => l[0].id)`) as string;
  const call = await fetch(`${API}/api/sales/public/webhooks/${id}`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Webhook-Key': secret },
    body: JSON.stringify({ name: `Khách UI ${stamp}`, email: `ui.${stamp}@example.com`, source_page: 'trang-chu' }) });
  ok('Gọi webhook bằng khoá vừa hiện → 201', call.status === 201);
  await br.go(URL_W, 1000);
  const loaded = await waitFor(card);
  if (!loaded) await br.shot(`${SHOTS}/x-no-card.png`);
  ok('Bộ đếm "Khách mới: 1" cập nhật', loaded && /Khách mới:\s*1/.test(await br.evalJs(`${card}.innerText`) as string), await br.evalJs('location.href + " | " + document.body.innerText.slice(0, 300)'));
  await clickAt(br, btn('Nhật ký'));
  await br.sleep(800);
  const sheet = await br.evalJs(`${dialog}?.innerText ?? ''`) as string;
  ok('Nhật ký: 1 lần "Tạo khách mới", HTTP 201, mã khách', /Tạo khách mới/.test(sheet) && /HTTP 201/.test(sheet) && /KH-\d{5}/.test(sheet)
    && (await br.evalJs(`document.querySelectorAll('[data-testid="webhook-call"]').length`)) === 1, sheet.slice(0, 300));
  await br.shot(`${SHOTS}/3-calls-sheet.png`);
  await clickAt(br, `[...document.querySelectorAll('[data-testid="webhook-call"] button')].find((b) => /KH-\\d{5}/.test(b.innerText))`);
  await br.sleep(2500);
  const url = await br.evalJs('location.pathname + location.search') as string;
  const cs = await br.evalJs(`document.querySelector('[data-testid="customer-sheet"]')?.innerText ?? ''`) as string;
  ok('Bấm mã khách → trang Khách hàng mở sheet khách vừa nhận (ghi chú có trường lạ)', url.startsWith('/sales/customers?customer=') && cs.includes(`Khách UI ${stamp}`)
    && cs.includes('source_page: trang-chu'), [url, cs.slice(0, 300)]);
  await br.go(`${BASE}/sales/customers`, 2500);
  ok('Trang Khách hàng có nút "Webhook" dẫn tới /sales/webhooks', await br.evalJs(`!!document.querySelector('a[href="/sales/webhooks"]') && [...document.querySelectorAll('main a[href="/sales/webhooks"], a[href="/sales/webhooks"]')].some((a) => a.innerText.trim() === 'Webhook')`));

  await br.go(URL_W, 1000);
  await waitFor(card);
  const fits = `[...document.querySelectorAll('pre')].every((p) => { const c = p.closest('[data-slot="card"]') ?? p.closest('.rounded-xl'); const box = p.parentElement.getBoundingClientRect();
    return !c || box.right <= c.getBoundingClientRect().right + 1; })`;
  ok('Khối mã (body mẫu, URL) nằm gọn trong thẻ', await br.evalJs(fits));
  // Tối + 375 px
  await theme('dark', URL_W);
  ok('Theme tối bật', await br.evalJs(`document.documentElement.classList.contains('dark')`));
  await br.shot(`${SHOTS}/4-dark.png`);
  await br.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await br.go(URL_W, 3000);
  ok('375 px: không cuộn ngang trang + khối mã gọn trong thẻ', await noHScroll() && await br.evalJs(fits));
  await br.shot(`${SHOTS}/5-mobile-dark.png`);
  await theme('light', URL_W);
  ok('375 px sáng: không cuộn ngang trang', await noHScroll());
  await br.shot(`${SHOTS}/6-mobile-light.png`);
  const errs = br.errors.filter((e) => !/negotiation|hub\/|SignalR|WebSocket|status of 4/i.test(e ?? ''));
  ok('Không lỗi console', errs.length === 0, errs);
} finally {
  br.close();
}
console.log(`\n${pass}/${pass + fail} pass — ảnh: ${SHOTS}`);
if (fail) process.exit(1);
