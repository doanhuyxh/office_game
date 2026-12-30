// E2E giao diện TEST-350 (Chrome headless): thanh chọn nhiều ở trang Nhân viên và Kho tài liệu — nằm dưới bảng, dính đáy, không che hàng cuối /
// phân trang, chọn một / cả trang / tất cả khớp bộ lọc, giữ khi sang trang, mở từng thao tác, tab Đã nghỉ việc, kết quả tải còn sau khi bỏ chọn,
// tương phản chữ trên 3 bảng màu × sáng / tối (ngưỡng 3.5:1), 375px, giảm chuyển động. TẠO DỮ LIỆU THẬT → CHỈ DB tạm trống + S3 tạm (RustFS):
// dựng Postgres / RustFS / Api / Vite như đầu documents-bulk-download-ui-e2e.ts (không cần Realtime).
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5193 BASE_URL=http://localhost:5183 ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/selection-bar-ui-e2e.ts
// Tuỳ chọn: SHOTS_DIR=<thư mục ảnh chụp>.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5193';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const WORK = mkdtempSync(join(tmpdir(), 'officehub-selection-bar-'));
const SHOTS = process.env.SHOTS_DIR ?? WORK;
const KEYS_FILE = join(tmpdir(), `officehub-e2e-2fa-keys-${new URL(API).port}.json`);
const keys: Record<string, string> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, 'utf8')) : {};
const PW = 'E2e-Local-2026';
let pass = 0, fail = 0;
const ok = (n: string, c: boolean, x?: unknown) => { c ? pass++ : fail++; console.log(`${c ? '✔' : '✘'} ${n}${!c && x !== undefined ? ' → ' + JSON.stringify(x).slice(0, 500) : ''}`); };
const cookieOf = (r: Response, n: string) => r.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => c.startsWith(n + '=')).at(-1) ?? '';
const login = async (l: string, password: string): Promise<string> => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: l, password }) });
  const b = await r.json().catch(() => null) as any;
  if (b?.title === '2fa_required') {
    if (!keys[l]) throw new Error(`${l} đã bật 2FA nhưng không có khoá trong ${KEYS_FILE} — dùng DB trống`);
    const x = await fetch(`${API}/api/auth/login/2fa`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieOf(r, 'officehub.2fa') },
      body: JSON.stringify({ code: totp(keys[l]), isRecoveryCode: false, rememberMe: true }) });
    return cookieOf(x, 'officehub.auth');
  }
  let cookie = cookieOf(r, 'officehub.auth');
  if (b?.mustSetupTwoFactor) {
    const post = async (path: string, body: unknown) => {
      const x = await fetch(API + path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      cookie = cookieOf(x, 'officehub.auth') || cookie;
      return await x.json().catch(() => null) as any;
    };
    const s = await post('/api/auth/2fa/setup', {});
    await post('/api/auth/2fa/enable', { code: totp(s.sharedKey) });
    keys[l] = s.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
  }
  return cookie;
};
const json = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.json().catch(() => null) as any;
  if (!r.ok) console.log('HTTP', method, path, r.status, JSON.stringify(t));
  return t;
};
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const stamp = Date.now().toString(36).slice(-5);
const depId = await json(admin, 'POST', '/api/org/departments', { name: `Phòng Chọn ${stamp}`, code: `PC${stamp}` });
const mk = async (code: string, fullName: string, email: string) => (await json(admin, 'POST', '/api/org/employees', { code, fullName, email, phone: null, dateOfBirth: null,
  departmentId: depId, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).employee;
const user = `e2e.hr.${stamp}`;
const hr = await mk(`H${stamp}`, 'Nhân Sự Thử', `${user}@e2e.test`);
const acc = await json(admin, 'POST', `/api/org/employees/${hr.id}/account`, { mode: 'password', roles: ['employee', 'hr', 'manager'], userName: user });
let c = await login(user, acc.tempPassword);
await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
c = await login(user, PW);
for (let i = 1; i <= 24; i++) await mk(`N${String(i).padStart(2, '0')}${stamp}`, `Nhân Viên ${String(i).padStart(2, '0')}`, `e2e.nv${i}.${stamp}@e2e.test`);
const s3url = (u: string) => u.replace(/^https:\/\/(127\.0\.0\.1|localhost)([:/])/, 'http://$1$2');
for (let i = 1; i <= 24; i++) {
  const bytes = new TextEncoder().encode(`nội dung ${i}`);
  const t = await json(c, 'POST', '/api/documents/uploads', { fileName: `tep-${String(i).padStart(2, '0')}.txt`, size: bytes.length });
  await fetch(s3url(t.url), { method: 'PUT', headers: { 'Content-Type': t.contentType }, body: bytes });
  await json(c, 'POST', '/api/documents/assets', { ticketId: t.ticketId, spaceKind: 'Department', spaceId: depId });
}

const br = await launch(Number(process.env.CDP_PORT ?? 9350), join(WORK, 'chrome'), 1280, 800);
const { evalJs, send, sleep } = br;
await send('Network.enable');
await send('Network.setCookie', { name: 'officehub.auth', value: c.slice(c.indexOf('=') + 1), url: BASE, httpOnly: true });
await br.go(`${BASE}/employees`, 1500);
const media = (scheme: string, reduce = false) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }, { name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
const wait = async (expr: string) => { for (let i = 0; i < 60; i++) { if (await evalJs(expr)) return true; await sleep(250); } return false; };
const esc = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(500); };
const park = () => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
const EMP = `document.querySelector('[data-testid="employee-bulk-bar"]')`;
const DOC = `document.querySelector('[data-testid="bulk-download"] [role="toolbar"]')`;
const rowBoxes = `[...document.querySelectorAll('tbody [role="checkbox"]')]`;
const headBox = `document.querySelector('thead [role="checkbox"]')`;
const button = (bar: string, text: string) => `[...${bar}.querySelectorAll('button')].find(e => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;
const tap = async (expr: string, ms = 500) => { await evalJs(`${expr}.click()`); await sleep(ms); };
const barText = (bar: string) => evalJs(`${bar}?.textContent ?? null`);
const open = async (path: string, theme: string, palette: string) => {
  await media(theme);
  await evalJs(`localStorage.setItem('officehub:theme','${theme}');localStorage.setItem('officehub:palette','${palette}')`);
  const st = await evalJs(`fetch('/api/me/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({theme:{mode:'${theme}',palette:'${palette}',custom:null}})}).then(r=>r.status)`);
  if (st !== 200) console.log('pref', st);
  await br.go(`${BASE}${path}`, 800);
  await wait(`${rowBoxes}.length > 0`);
  await sleep(300);
};
const layout = (bar: string) => evalJs(`(()=>{const b=${bar}.getBoundingClientRect(),t=document.querySelector('[data-slot="table-container"]').parentElement.getBoundingClientRect();
  return {top:b.top,bottom:b.bottom,left:b.left,right:b.right,cardBottom:t.bottom,h:innerHeight}})()`) as Promise<{ top: number; bottom: number; left: number; right: number; cardBottom: number; h: number }>;
const scroll = async (end: boolean) => { await evalJs(`window.scrollTo(0, ${end ? 'document.documentElement.scrollHeight' : '0'})`); await sleep(400); };
const contrast = (bar: string) => evalJs(`(()=>{const root=${bar};const cv=document.createElement('canvas');cv.width=cv.height=1;const x=cv.getContext('2d',{willReadFrequently:true});
  const paint=(...l)=>{x.clearRect(0,0,1,1);for(const c of l){x.fillStyle=c;x.fillRect(0,0,1,1)}return [...x.getImageData(0,0,1,1).data].slice(0,3)};
  const lum=(c)=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
  const cr=(a,b)=>{const [h,l]=[lum(a),lum(b)].sort((m,n)=>n-m);return (h+.05)/(l+.05)};
  const barBg=getComputedStyle(root).backgroundColor;
  return [...root.querySelectorAll('button, span')].filter(e=>e.textContent.trim()).map(e=>{const s=getComputedStyle(e);return [e.textContent.trim().slice(0,24),+cr(paint(s.color),paint(barBg,s.backgroundColor)).toFixed(2)]})})()`) as Promise<[string, number][]>;

await open('/employees', 'light', 'default');
ok('nhân viên: chưa chọn thì không có thanh', !(await evalJs(`!!${EMP}`)));
await tap(`${rowBoxes}[0]`);
ok('nhân viên: chọn một người', (await barText(EMP))?.startsWith('Đã chọn 1 nhân viên'), await barText(EMP));
let at = await layout(EMP);
ok('nhân viên: thanh dính cạnh dưới màn hình khi bảng còn dài', at.bottom <= at.h && at.bottom > at.h - 30 && at.cardBottom > at.h, at);
await scroll(true);
at = await layout(EMP);
ok('nhân viên: cuộn hết trang thì thanh nằm dưới phân trang', at.top >= at.cardBottom, at);
await scroll(false);
await tap(headBox);
const pageSize = await evalJs(`${rowBoxes}.length`) as number;
ok('nhân viên: chọn cả trang → có link chọn tất cả', (await barText(EMP))?.includes(`Đã chọn ${pageSize} nhân viên`) && (await barText(EMP))?.includes('Chọn tất cả 25 nhân viên khớp bộ lọc'), await barText(EMP));
await park(); await br.shot(join(SHOTS, 'nv-sang.png'));
await tap(button(EMP, 'Chọn tất cả'), 1500);
ok('nhân viên: chọn tất cả khớp bộ lọc', (await barText(EMP))?.includes('Đã chọn 25 nhân viên') && (await barText(EMP))?.includes('(toàn bộ khớp bộ lọc)'), await barText(EMP));
await tap(`[...document.querySelectorAll('[aria-label]')].find(e => /trang (sau|kế|tiếp)/i.test(e.getAttribute('aria-label')))`, 1200);
ok('nhân viên: sang trang khác vẫn giữ lựa chọn', (await barText(EMP))?.includes('Đã chọn 25 nhân viên'), await barText(EMP));
for (const name of ['Đổi phòng ban', 'Nghỉ việc']) {
  await tap(button(EMP, name), 800);
  ok(`nhân viên: ${name} mở hộp thoại`, await evalJs(`!!document.querySelector('[role="dialog"], [role="alertdialog"]')`));
  await esc();
}
ok('nhân viên: có nút Xuất Excel', await evalJs(`!!${button(EMP, 'Xuất Excel')}`));
await tap(button(EMP, 'Bỏ chọn'));
ok('nhân viên: Bỏ chọn ẩn thanh', !(await evalJs(`!!${EMP}`)));

const barColors = new Set<string>();
for (const palette of ['default', 'forest', 'sunset']) for (const theme of ['light', 'dark']) {
  for (const [name, path, bar] of [['nv', '/employees', EMP], ['tl', '/documents', DOC]]) {
    await open(path, theme, palette);
    await tap(headBox, 700);
    await park(); await evalJs(`document.activeElement.blur()`); await sleep(300);
    const list = await contrast(bar);
    barColors.add(await evalJs(`getComputedStyle(${bar}).backgroundColor`) as string);
    const min = Math.min(...list.map((x) => x[1]));
    ok(`${name} ${palette}/${theme}: chữ trên thanh đọc rõ (min ${min.toFixed(2)}:1)`, list.length >= 3 && min >= 3.5, list);
    await br.shot(join(SHOTS, `${name}-${palette}-${theme}.png`));
  }
}
ok(`nền thanh đổi theo bảng màu / sáng tối (${barColors.size} màu)`, barColors.size >= 6, [...barColors]);

await json(admin, 'POST', '/api/org/employees/bulk/resign', { ids: [(await mk(`R${stamp}`, 'Người Đã Nghỉ', `e2e.r.${stamp}@e2e.test`)).id], leftAt: '2026-06-01' });
await open('/employees?tab=resigned', 'light', 'default');
await tap(`${rowBoxes}[0]`);
ok('tab Đã nghỉ việc: không có nút Nghỉ việc', (await evalJs(`!!${EMP}`)) && !(await evalJs(`!!${button(EMP, 'Nghỉ việc')}`)), await barText(EMP));

await open('/documents', 'light', 'default');
await tap(`${rowBoxes}[0]`);
at = await layout(DOC);
ok('tài liệu: thanh dính cạnh dưới màn hình', at.bottom <= at.h && at.bottom > at.h - 30, at);
await scroll(true);
at = await layout(DOC);
ok('tài liệu: cuộn hết trang thì thanh nằm dưới phân trang', at.top >= at.cardBottom, at);
await send('Browser.setDownloadBehavior', { behavior: 'deny' });
await tap(`document.querySelector('[data-testid="bulk-download-start"]')`, 200);
await wait(`document.querySelector('[data-testid="bulk-download-status"]')?.textContent.includes('Đã gửi')`);
await tap(button(DOC, 'Bỏ chọn'));
ok('tài liệu: bỏ chọn khi còn kết quả tải → kết quả vẫn hiện tới khi đóng', !(await evalJs(`!!${DOC}`)) && (await evalJs(`!!document.querySelector('[data-testid="bulk-download-status"]')`)));
await br.shot(join(SHOTS, 'tl-ket-qua.png'));
await tap(`document.querySelector('[aria-label="Đóng kết quả tải"]')`);
ok('tài liệu: đóng kết quả → thanh biến mất', !(await evalJs(`!!document.querySelector('[data-testid="bulk-download"]')`)));

await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 740, deviceScaleFactor: 2, mobile: true });
for (const [name, path, bar] of [['nv', '/employees', EMP], ['tl', '/documents', DOC]]) {
  for (const theme of ['light', 'dark']) {
    await open(path, theme, 'default');
    await tap(headBox, 900);
    const m = await evalJs(`(()=>{const b=${bar},r=b.getBoundingClientRect();return {right:r.right,left:r.left,sw:b.scrollWidth,cw:b.clientWidth,out:[...b.querySelectorAll('button')].filter(e=>{const x=e.getBoundingClientRect();return x.left<r.left||x.right>r.right}).length,h:r.height}})()`);
    ok(`375px ${name} ${theme}: không tràn ngang`, m.right <= 375 && m.left >= 0 && m.sw <= m.cw && m.out === 0, m);
    await br.shot(join(SHOTS, `375-${name}-${theme}.png`));
  }
}
await media('light', true);
for (const [name, path, bar] of [['nv', '/employees', EMP], ['tl', '/documents', DOC]]) {
  await br.go(`${BASE}${path}`, 800);
  await wait(`${rowBoxes}.length > 0`);
  await evalJs(`${rowBoxes}[0].click()`);
  const red = await evalJs(`new Promise(r=>requestAnimationFrame(()=>r([!!${bar}, document.getAnimations().filter(a=>a.animationName && ${bar}?.contains(a.effect.target)).length])))`);
  ok(`giảm chuyển động ${name}: không trượt / phóng số`, red[0] && red[1] === 0, red);
}
ok('không lỗi console', br.errors.filter((e) => !/negotiat|502|hub|WebSocket|404|Failed to load resource/i.test(e)).length === 0, br.errors.slice(0, 5));
br.close();
console.log(`${pass} pass, ${fail} fail — ảnh ở ${SHOTS}`);
process.exit(fail ? 1 : 0);
