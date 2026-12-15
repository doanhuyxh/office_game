// E2E TEST-293: tab Sổ tay — kéo rộng / thu hẹp cột cây trang (tay nắm `wiki-aside-resizer`, role="separator"). Kéo chuột → cột rộng ra, tiêu đề dài
// hiện đủ hơn; kẹp min 14 rem / max (32 rem, ≤ 40% vùng sổ tay); phím ← / → / Home / End; nhấp đúp về mặc định; tải lại giữ độ rộng (localStorage);
// mục lục phải (3 cột) + trái (2 cột) đều đúng, kéo thả mục lục trái / phải vẫn chạy; màn hẹp không có tay nắm; sáng + tối.
// TẠO DỮ LIỆU THẬT → CHỈ DB tạm (không cần S3 / Realtime / Mcp). Api như đầu wiki-share-e2e.ts, Vite trỏ Api:
//   VITE_API_TARGET=http://localhost:5293 bunx vite --port 5393 --strictPort   (trong frontend/)
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5293 BASE_URL=http://localhost:5393 ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/wiki-aside-resize-ui-e2e.ts
// Ảnh chụp vào SHOTS_DIR (mặc định %TEMP%/wiki-aside-resize-ui).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5293';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const SHOTS = process.env.SHOTS_DIR ?? `${tmpdir()}/wiki-aside-resize-ui`;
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
const PW = 'E2e-Local-2026';
const stamp = Date.now().toString(36).slice(-5);
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

// ── Dữ liệu: PM; dự án P có trang tiêu đề dài (3 cấp) + trang có ≥ 2 tiêu đề ## (hiện mục lục) ──
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `NV WAR ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Wiki resize UI ${stamp}`, code: `WR${stamp}` })).body;
const user = `e2e.war.pm.${stamp}`;
const emp = (await json(admin, 'POST', '/api/org/employees', { code: `WR${stamp}`.toUpperCase(), fullName: 'Quản Lý Sổ Tay', email: `${user}@e2e.test`, phone: null,
  dateOfBirth: null, departmentId: dept, positionId: pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
const acc = (await json(admin, 'POST', `/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee', 'manager'], userName: user })).body;
await json(await login(user, acc.tempPassword), 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
const pm = await login(user, PW);
const P = (await json(pm, 'POST', '/api/projects', { code: `WR${stamp}`.toUpperCase(), name: 'Dự án Sổ Tay Rộng', kind: 'Internal', startOn: today, sequential: false, memberIds: [] })).body;
const PID = (P?.id ?? P) as string;
const mk = async (title: string, parentId?: string, content?: string) =>
  (await json(pm, 'POST', `/api/projects/${PID}/wiki/pages`, { title, parentId, content: content ?? `Nội dung **${title}**.` })).body?.id as string;
const R1 = await mk('10.4 Hồ sơ tool, ServerInstructions và catalog công cụ AI của OfficeHub');
const R1a = await mk('4. Hợp đồng, lương & báo cáo thuế thu nhập cá nhân hằng năm cho nhân viên', R1);
const DOC = await mk('Quy trình triển khai và vận hành chấm công tự động toàn chi nhánh', R1a,
  Array.from({ length: 6 }, (_, i) => `## Mục ${i + 1} — tiêu đề phần khá dài\n\n${'Đoạn văn mẫu. '.repeat(40)}\n`).join('\n'));
for (let i = 1; i <= 6; i++) await mk(`${i}. Trang phụ lục số ${i} với tiêu đề dài để xem cắt chữ trong cột trang`);
ok('dữ liệu: dự án + trang tiêu đề dài + trang có mục lục', [R1, R1a, DOC].every(Boolean));

const q = (id: string) => `document.querySelector('[data-testid="${id}"]')`;
const br = await launch(9693, `${tmpdir()}/wiki-resize-${stamp}`);
const waitFor = async (expr: string, ms = 8000) => { for (let t = 0; t < ms; t += 250) { if (await br.evalJs(`!!(${expr})`)) return true; await br.sleep(250); } return false; };
const size = (w: number, h: number, m = false) => br.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: m ? 2 : 1, mobile: m });
const setTheme = async (t: 'light' | 'dark', url: string) => {
  await br.evalJs(`localStorage.setItem('officehub:theme', '${t}')`);
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: t }] });
  await br.go(url, 3000);
};
const KEY = 'officehub.projects.wiki-aside-width';
const st = () => br.evalJs(`(() => {
  const a = document.querySelector('[data-testid="project-wiki"] aside'), h = ${q('wiki-aside-resizer')}, L = ${q('wiki-layout')};
  if (!a || !L) return null;
  const ar = a.getBoundingClientRect(), hr = h?.getBoundingClientRect();
  const items = [...a.querySelectorAll('[data-testid="wiki-tree-item"]')].filter((e) => e.offsetParent);
  return { w: Math.round(ar.width), layoutW: L.clientWidth, cols: getComputedStyle(L).gridTemplateColumns.split(' ').length, tocSide: L.dataset.tocSide,
    handle: h && hr.width > 0 ? { x: hr.x + hr.width / 2, y: hr.y + Math.min(hr.height / 2, 200), nearEdge: Math.abs(hr.x + hr.width / 2 - (ar.right + 12)) < 4,
      role: h.getAttribute('role'), orient: h.getAttribute('aria-orientation'), now: +h.getAttribute('aria-valuenow'), min: +h.getAttribute('aria-valuemin'),
      max: +h.getAttribute('aria-valuemax'), cursor: getComputedStyle(h).cursor, tab: h.tabIndex } : null,
    truncated: items.filter((e) => { const s = e.querySelector('.truncate') ?? e; return s.scrollWidth > s.clientWidth + 1; }).length,
    itemW: items.reduce((n, e) => n + e.clientWidth, 0),
    hScroll: document.documentElement.scrollWidth > window.innerWidth + 1, stored: localStorage.getItem('${KEY}') };
})()`) as Promise<any>;
const drag = async (dx: number, check?: () => Promise<void>) => {
  const s = await st();
  const { x, y } = s.handle;
  await br.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await br.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  for (let k = 1; k <= 8; k++) await br.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + (dx * k) / 8, y, button: 'left', buttons: 1 });
  await br.sleep(150);
  if (check) await check();
  await br.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + dx, y, button: 'left', buttons: 0, clickCount: 1 });
  await br.sleep(300);
};
const key = async (k: string, code: number) => {
  await br.evalJs(`${q('wiki-aside-resizer')}.focus()`);
  await br.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code });
  await br.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code });
  await br.sleep(200);
};
const near = (a: number, b: number, tol = 2) => Math.abs(a - b) <= tol;
const URL_DOC = `${BASE}/projects/${PID}?tab=wiki&page=${DOC}`;
const URL_R1 = `${BASE}/projects/${PID}?tab=wiki&page=${R1}`;

try {
  ok('PM đăng nhập UI', (await br.login(user, PW)) === 200);
  await size(1440, 900);
  await setTheme('light', URL_DOC);
  await br.evalJs(`localStorage.removeItem('${KEY}')`);
  await br.go(URL_DOC, 2500);
  await waitFor(q('wiki-aside-resizer'), 15000);
  await waitFor(q('wiki-toc'), 8000);
  const s0 = await st();
  ok('1440: mặc định 3 cột (mục lục phải), cột trang 18 rem = 288px', !!s0 && s0.cols === 3 && s0.tocSide === 'right' && near(s0.w, 288), s0);
  ok('tay nắm: separator dọc, focus được, aria-valuenow/min/max, con trỏ col-resize, ở mép phải cột', !!s0?.handle && s0.handle.role === 'separator'
    && s0.handle.orient === 'vertical' && s0.handle.tab === 0 && near(s0.handle.now, 288) && s0.handle.min === 224 && s0.handle.max > 288 && s0.handle.cursor === 'col-resize' && s0.handle.nearEdge, s0?.handle);
  ok('mặc định: tiêu đề dài bị cắt', s0.truncated > 0, s0);
  await br.shot(`${SHOTS}/1-default-light.png`);

  let during: any = null;
  await drag(120, async () => { during = await br.evalJs(`({ us: document.body.style.userSelect, cur: document.body.style.cursor, d: ${q('wiki-aside-resizer')}.dataset.dragging })`); });
  const s1 = await st();
  ok('đang kéo: tắt chọn chữ, con trỏ col-resize toàn trang, tay nắm highlight', during?.us === 'none' && during?.cur === 'col-resize' && during?.d === 'true', during);
  ok('kéo +120px → cột trang rộng 408px, tiêu đề hiện rộng hơn (tổng bề rộng chữ tăng), lưu localStorage', near(s1.w, 408) && s1.itemW > s0.itemW + 100 * s0.truncated && s1.stored === '408'
    && near(s1.handle.now, 408) && s1.cols === 3 && !s1.hScroll, s1);
  ok('thả tay: bật lại chọn chữ', await br.evalJs(`document.body.style.userSelect === '' && document.body.style.cursor === ''`));
  await br.shot(`${SHOTS}/2-dragged-wide-light.png`);

  await drag(2000);
  const sMax = await st();
  const maxPx = Math.min(512, sMax.layoutW * 0.4);
  ok(`kéo quá xa phải → kẹp max = min(32 rem, 40% vùng) ≈ ${Math.round(maxPx)}px`, near(sMax.w, maxPx) && near(sMax.handle.max, maxPx) && !sMax.hScroll, { sMax, maxPx });
  await drag(-2000);
  const sMin = await st();
  ok('kéo quá xa trái → kẹp min 14 rem = 224px', near(sMin.w, 224) && sMin.stored === '224', sMin);

  await key('ArrowRight', 39);
  const k1 = await st();
  await key('ArrowLeft', 37);
  const k2 = await st();
  await key('End', 35);
  const k3 = await st();
  await key('Home', 36);
  const k4 = await st();
  ok('bàn phím: → +16px, ← −16px, End = max, Home = min', near(k1.w, 240) && near(k2.w, 224) && near(k3.w, maxPx) && near(k4.w, 224), [k1.w, k2.w, k3.w, k4.w]);

  await drag(100);
  const before = (await st()).w;
  await br.go(URL_DOC, 3000);
  await waitFor(q('wiki-aside-resizer'), 15000);
  const sR = await st();
  ok(`tải lại trang → giữ độ rộng ${before}px`, near(sR.w, before) && near(before, 324), { before, sR });

  // Mục lục trái: kéo thả mục lục → vùng thả trái; layout 2 cột, độ rộng cột trang vẫn áp
  await waitFor(q('wiki-toc-handle'));
  await br.evalJs(`(() => { const dt = new DataTransfer(); ${q('wiki-toc-handle')}.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt })); window.__dt = dt; })()`);
  await br.sleep(300);
  const zones = await br.evalJs(`!!${q('wiki-toc-drop-left')} && !!${q('wiki-toc-drop-right')}`);
  await br.evalJs(`(() => { const z = ${q('wiki-toc-drop-left')}; z.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__dt }));
    z.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt })); })()`);
  await br.sleep(800);
  const sL = await st();
  ok('kéo mục lục sang trái: hiện 2 vùng thả, layout 2 cột, cột trang giữ độ rộng', zones && sL.tocSide === 'left' && sL.cols === 2 && near(sL.w, before), { zones, sL });
  await drag(-60);
  const sL2 = await st();
  ok('mục lục trái: vẫn kéo được cột trang (−60px)', near(sL2.w, before - 60) && sL2.cols === 2, sL2);
  await br.shot(`${SHOTS}/3-toc-left-light.png`);
  // Trả mục lục về phải
  await br.evalJs(`(() => { const dt = new DataTransfer(); ${q('wiki-toc-handle')}.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt })); window.__dt = dt; })()`);
  await br.sleep(300);
  await br.evalJs(`(() => { const z = ${q('wiki-toc-drop-right')}; z.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__dt }));
    z.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt })); })()`);
  await br.sleep(800);
  const sRt = await st();
  ok('kéo mục lục về phải: 3 cột, cột trang giữ độ rộng', sRt.tocSide === 'right' && sRt.cols === 3 && near(sRt.w, before - 60), sRt);

  // Trang không có mục lục (2 cột) cũng áp độ rộng
  await br.go(URL_R1, 3000);
  await waitFor(q('wiki-aside-resizer'), 15000);
  const sN = await st();
  ok('trang không mục lục: 2 cột, cột trang dùng độ rộng đã lưu', sN.tocSide === 'none' && sN.cols === 2 && near(sN.w, before - 60), sN);

  // Nhấp đúp → mặc định
  const h = (await st()).handle;
  await br.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: h.x, y: h.y, button: 'left', buttons: 1, clickCount: 1 });
  await br.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: h.x, y: h.y, button: 'left', clickCount: 1 });
  await br.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: h.x, y: h.y, button: 'left', buttons: 1, clickCount: 2 });
  await br.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: h.x, y: h.y, button: 'left', clickCount: 2 });
  await br.sleep(400);
  const sD = await st();
  ok('nhấp đúp tay nắm → về 288px mặc định, xoá localStorage', near(sD.w, 288) && sD.stored === null, sD);

  // 1280 (dưới @6xl → mặc định 16 rem) + tối
  await size(1280, 800);
  await setTheme('dark', URL_DOC);
  await waitFor(q('wiki-aside-resizer'), 15000);
  const s12 = await st();
  ok('1280 tối: mặc định theo container (16 hoặc 18 rem), có tay nắm', !!s12.handle && (near(s12.w, 256) || near(s12.w, 288)), s12);
  await drag(100);
  const s12b = await st();
  ok('1280 tối: kéo +100px, không tràn ngang', near(s12b.w, Math.min(s12.w + 100, s12b.handle.max)) && !s12b.hScroll, s12b);
  await br.shot(`${SHOTS}/4-1280-dark-dragged.png`);

  // Màn hẹp: không tay nắm, layout 1 cột như cũ (dù đã lưu độ rộng)
  await size(390, 844, true);
  await setTheme('light', URL_DOC);
  await waitFor(`document.querySelector('[data-testid="project-wiki"] aside')`, 15000);
  const sM = await st();
  ok('điện thoại: không thấy tay nắm, 1 cột, cột trang full chiều ngang, không tràn', !sM.handle && sM.cols === 1 && sM.w > 300 && !sM.hScroll, sM);
  await br.shot(`${SHOTS}/5-mobile-light.png`);

  const errs = br.errors.filter((e) => !/negotiation|hub\/|SignalR|WebSocket|status of 4/i.test(e ?? ''));
  ok('không có lỗi JS', errs.length === 0, errs);
} catch (e) {
  await br.shot(`${SHOTS}/error.png`).catch(() => {});
  ok('lỗi: ' + String(e).slice(0, 400) + ' @ ' + await br.evalJs('location.href + " " + document.body.innerText.slice(0, 200)').catch(() => ''), false);
} finally {
  br.close();
}
console.log(`\n${pass} đạt, ${fail} lỗi — ảnh: ${SHOTS}`);
process.exit(fail ? 1 : 0);
