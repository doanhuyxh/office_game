// E2E TEST-279 hiệu ứng hover của nút (components/common/button.tsx `buttonVariants` + utility `action-hover` trong global.css):
// - Nút icon ghost / outline: hover phóng 110 % + màu icon = primary; nút chữ: 103 %; disabled / prefers-reduced-motion: không phóng.
// - `action-hover` (nút tự viết): hover 110 %, disabled / reduced-motion không phóng.
// - Điện thoại 375px: nút icon (không tự đặt size-*) 40px, icon 20px; desktop giữ 36px / 16px.
// - Rà "bị cắt khi phóng": nút icon nằm trong vùng overflow ≠ visible mà bản phóng 110 % vượt khung → liệt kê (chỉ báo, không fail).
// Ảnh vào SHOTS_DIR (trang + ảnh cắt sát nút trước / khi hover). BEFORE=1 → chỉ chụp ảnh (bản cũ), bỏ qua kiểm tra.
// TẠO DỮ LIỆU THẬT → CHỈ DB tạm. Dựng như đầu modal-overlay-e2e.ts (Postgres docker + Api + Vite; không cần Realtime / Mcp):
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5426 BASE_URL=http://localhost:5226 ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/action-hover-ui-e2e.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5426';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const BEFORE = process.env.BEFORE === '1';
const SHOTS = process.env.SHOTS_DIR ?? `${tmpdir()}/action-hover`;
mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  if (BEFORE) return;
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
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

// ── Dữ liệu (tạo một lần / DB, lưu vào STATE): tài khoản HR có hồ sơ + dự án + vài việc ──
const STATE = `${tmpdir()}/officehub-e2e279-state-${new URL(API).port}.json`;
const PW = 'E2e-Local-2026';
let st: { user: string; P: string } | null = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null;
if (!st) {
  const stamp = Date.now().toString(36).slice(-5);
  const root = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
  const posId = (await json(root, 'POST', '/api/org/positions', { name: `Nhân viên ${stamp}`, level: 5, financePermissions: 0 })).body;
  const deptId = (await json(root, 'POST', '/api/org/departments', { name: `Phòng thử ${stamp}`, code: `AH${stamp}` })).body;
  const user = `e2e.ah.${stamp}`;
  const emp = (await json(root, 'POST', '/api/org/employees', { code: `AH${stamp}`.toUpperCase(), fullName: 'Kiểm Thử Nút Bấm', email: `${user}@e2e.test`, phone: null, dateOfBirth: null,
    departmentId: deptId, positionId: posId, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
  const acc = (await json(root, 'POST', `/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee', 'hr', 'manager'], userName: user })).body;
  await json(await login(user, acc.tempPassword), 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  const hr = await login(user, PW);
  const proj = await json(hr, 'POST', '/api/projects', { code: `AH${stamp}`, name: 'Thử nút bấm', kind: 'Internal', startOn: today, memberIds: [emp.id], departmentIds: [], sequential: false });
  if (proj.status >= 300) throw new Error(`Tạo dự án lỗi ${proj.status}: ${JSON.stringify(proj.body)}`);
  const P = proj.body as string;
  const cols: any[] = (await json(hr, 'GET', `/api/projects/${P}`)).body.columns;
  for (const [i, title] of ['Thiết kế màn hình đăng nhập', 'Sửa lỗi xuất Excel', 'Viết tài liệu API'].entries())
    await json(hr, 'POST', `/api/projects/${P}/tasks`, { title, columnId: cols[i % cols.length].id });
  st = { user, P };
  writeFileSync(STATE, JSON.stringify(st));
}
const hr = await login(st.user, PW);
ok('đăng nhập tài khoản HR có hồ sơ', !!hr);

const br = await launch(9279, `${tmpdir()}/action-hover-${Date.now().toString(36)}`);
await br.send('Network.enable');
await br.send('Network.setCookie', { name: 'officehub.auth', value: hr.split('=').slice(1).join('='), url: BASE, httpOnly: true });
await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

/** Nút icon (size="icon") ghost / outline đang thấy (ưu tiên trong nội dung trang, không phải header), không disabled, không tự đặt size-* / h-* / w-*. */
const ICON = `(() => { const c = [...document.querySelectorAll('[data-slot=button][data-size="icon"]')].filter((e) => { const b = e.getBoundingClientRect();
  return b.width > 0 && b.top > 0 && b.bottom < innerHeight - 10 && !e.disabled && ['ghost', 'outline'].includes(e.dataset.variant)
    && !e.className.split(' ').some((t) => /^(size|h|w)-/.test(t) && t !== 'size-9') });
  return c.find((e) => e.getBoundingClientRect().top > 80) ?? c[0]; })()`;
const TEXT = `[...document.querySelectorAll('[data-slot=button]')].find((e) => { const b = e.getBoundingClientRect();
  return b.width > 0 && b.top > 0 && b.bottom < innerHeight && !e.disabled && !e.dataset.size.startsWith('icon') && e.dataset.variant !== 'link' })`;
const rectOf = (expr: string) => br.evalJs(`(() => { const e = ${expr}; if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`) as Promise<{ x: number; y: number; w: number; h: number } | null>;
const move = async (x: number, y: number) => {
  for (const d of [-2, -1, 0]) await br.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + d, y: y + d, pointerType: 'mouse' });
  await br.sleep(350);
};
const away = () => move(2, 2);
const hoverRead = async (expr: string) => {
  const r = await rectOf(expr);
  if (!r) return null;
  await move(r.x + r.w / 2, r.y + r.h / 2);
  return await br.evalJs(`(() => { const e = ${expr}; const s = getComputedStyle(e); return { scale: s.scale, color: s.color, svg: e.querySelector('svg') ? getComputedStyle(e.querySelector('svg')).color : null }; })()`) as { scale: string; color: string; svg: string | null };
};
const crop = async (path: string, r: { x: number; y: number; w: number; h: number }) => {
  const pad = 24;
  const shot = await br.send('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.w + pad * 2, height: r.h + pad * 2, scale: 4 } });
  await Bun.write(path, Buffer.from(shot.result.data, 'base64'));
};
const primary = () => br.evalJs(`(() => { const t = document.createElement('span'); t.className = 'text-primary'; document.body.append(t); const c = getComputedStyle(t).color; t.remove(); return c; })()`) as Promise<string>;
/** Nút icon có bản phóng 110 % vượt vùng overflow ≠ visible của tổ tiên (lệch > 0.5px). */
const clipAudit = () => br.evalJs(`(() => {
  const out = [];
  for (const e of document.querySelectorAll('[data-slot=button][data-size^="icon"], .action-hover')) {
    const b = e.getBoundingClientRect(); if (!b.width || b.bottom < 0 || b.top > innerHeight) continue;
    const dx = b.width * 0.05, dy = b.height * 0.05;
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const c = a.getBoundingClientRect();
      const bl = parseFloat(s.borderLeftWidth), bt = parseFloat(s.borderTopWidth);
      const box = { l: c.left + bl, t: c.top + bt, r: c.left + bl + a.clientWidth, btm: c.top + bt + a.clientHeight };
      const over = Math.max(box.l - (b.left - dx), (b.right + dx) - box.r, box.t - (b.top - dy), (b.bottom + dy) - box.btm);
      if (over > 0.5 && b.left >= box.l - 1 && b.right <= box.r + 1 && b.top >= box.t - 1 && b.bottom <= box.btm + 1) {
        out.push({ btn: (e.getAttribute('aria-label') || e.title || e.innerText || e.className).slice(0, 40), over: +over.toFixed(1), box: (a.dataset.slot || a.className || a.tagName).toString().slice(0, 70) });
        break;
      }
    }
  }
  return out;
})()`) as Promise<{ btn: string; over: number; box: string }[]>;

const PAGES: [string, string][] = [
  ['du-an', '/projects'], ['bang-viec', `/projects/${st.P}`], ['nhan-su', '/employees'], ['chat', '/chat'], ['sales', '/sales/customers'], ['bang-tin', '/news'],
];

try {
  await br.go(`${BASE}/`, 2500);
  const prim = await primary();
  // ── Desktop 1440 ──
  for (const [tag, path] of PAGES) {
    await br.go(`${BASE}${path}`, 3500);
    await away();
    await br.shot(`${SHOTS}/desk-${tag}.png`);
    const r = await rectOf(ICON);
    if (r) {
      const sz = await br.evalJs(`(() => { const e = ${ICON}; const s = e.querySelector('svg:not([class*="size-"])'); return { w: e.getBoundingClientRect().width, svg: s ? s.getBoundingClientRect().width : null }; })()`) as { w: number; svg: number | null };
      ok(`desktop ${tag}: nút icon giữ cỡ (≤ 36px, icon ≤ 16px)`, sz.w <= 36.5 && (sz.svg === null || sz.svg <= 16.5), sz);
      await crop(`${SHOTS}/desk-${tag}-icon-thuong.png`, r);
      const h = await hoverRead(ICON);
      await crop(`${SHOTS}/desk-${tag}-icon-hover.png`, r);
      ok(`desktop ${tag}: hover nút icon → scale 1.1`, h?.scale === '1.1', h);
      ok(`desktop ${tag}: hover nút icon → icon màu primary`, h?.color === prim, { h, prim });
      await br.shot(`${SHOTS}/desk-${tag}-hover.png`);
      await away();
    }
    const clip = await clipAudit();
    console.log(`  · ${tag} desktop — nút có thể bị cắt khi phóng: ${clip.length ? JSON.stringify(clip) : 'không'}`);
  }
  // Nút chữ (trang dự án: "Tạo dự án" / bộ lọc…)
  await br.go(`${BASE}/projects`, 3500);
  const ht = await hoverRead(TEXT);
  ok('desktop: hover nút chữ → scale 1.03', ht?.scale === '1.03', ht);
  await away();
  // Disabled (bản sao nút icon thật, đặt disabled) + action-hover (thẻ button tự viết)
  await br.evalJs(`(() => {
    const src = document.querySelector('[data-slot=button][data-size="icon"][data-variant="ghost"]');
    const d = document.createElement('button'); d.className = src.className; d.innerHTML = src.innerHTML; d.disabled = true; d.id = 't-disabled';
    const a = document.createElement('button'); a.className = 'action-hover rounded p-1'; a.id = 't-action'; a.textContent = 'X';
    const a2 = a.cloneNode(true); a2.id = 't-action-disabled'; a2.disabled = true;
    for (const [i, e] of [d, a, a2].entries()) { e.style.cssText = 'position:fixed;left:' + (300 + i * 80) + 'px;top:300px;z-index:9999;pointer-events:auto'; document.body.append(e); }
  })()`);
  const hd = await hoverRead(`document.getElementById('t-disabled')`);
  ok('disabled: hover không phóng', hd?.scale === 'none' || hd?.scale === '1', hd);
  const ha = await hoverRead(`document.getElementById('t-action')`);
  ok('action-hover: hover → scale 1.1', ha?.scale === '1.1', ha);
  const had = await hoverRead(`document.getElementById('t-action-disabled')`);
  ok('action-hover disabled: không phóng', had?.scale === 'none' || had?.scale === '1', had);
  // prefers-reduced-motion
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  await away();
  const rm = await hoverRead(`document.getElementById('t-action')`);
  ok('reduce motion: action-hover không phóng', rm?.scale === 'none' || rm?.scale === '1', rm);
  await br.go(`${BASE}/projects/${st.P}`, 3500);
  const rmi = await hoverRead(ICON);
  ok('reduce motion: nút icon không phóng (vẫn đổi màu)', (rmi?.scale === 'none' || rmi?.scale === '1') && rmi?.color === prim, rmi);
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

  // ── Điện thoại 375 ──
  await br.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  for (const [tag, path] of PAGES) {
    await br.go(`${BASE}${path}`, 3500);
    await br.shot(`${SHOTS}/mob-${tag}.png`);
    const sz = await br.evalJs(`(() => { const e = ${ICON}; if (!e) return null; const s = e.querySelector('svg:not([class*="size-"])'); return { w: e.getBoundingClientRect().width, svg: s ? s.getBoundingClientRect().width : null, cls: e.className.slice(-60) }; })()`) as { w: number; svg: number | null } | null;
    if (sz) ok(`mobile ${tag}: nút icon 40px, icon 20px`, sz.w === 40 && (sz.svg === null || sz.svg === 20), sz);
    const scrollX = await br.evalJs(`document.documentElement.scrollWidth - innerWidth`) as number;
    ok(`mobile ${tag}: không cuộn ngang`, scrollX <= 0, scrollX);
    const clip = await clipAudit();
    console.log(`  · ${tag} mobile — nút có thể bị cắt khi phóng: ${clip.length ? JSON.stringify(clip) : 'không'}`);
  }
} finally {
  br.close();
}
console.log(`\n${pass} đạt, ${fail} lỗi · ảnh: ${SHOTS}`);
process.exit(fail ? 1 : 0);
