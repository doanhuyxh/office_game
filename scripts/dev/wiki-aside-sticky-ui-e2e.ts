// E2E TEST-294: tab Sổ tay — phần đầu cột trang (ô tìm + hàng "Trang (N)" + nút Chia sẻ / Trang mới) cố định, chỉ thân cây cuộn (`wiki-aside-head` /
// `wiki-aside-body`). Sổ tay dài: cuộn thân xuống cuối → ô tìm + nút vẫn hiện, bấm được (elementFromPoint); gõ tìm khi đang cuộn; mở link trang cuối cây →
// thân tự cuộn tới trang đang chọn; mục lục trái nằm trong thân và cuộn cùng; mục lục phải không đổi; tay nắm TEST-293 vẫn kéo được; 1280 tối; điện thoại như cũ.
// TẠO DỮ LIỆU THẬT → CHỈ DB tạm (không cần S3 / Realtime / Mcp). Api như đầu wiki-share-e2e.ts, Vite trỏ Api:
//   VITE_API_TARGET=http://localhost:5293 bunx vite --port 5393 --strictPort   (trong frontend/)
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5293 BASE_URL=http://localhost:5393 ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/wiki-aside-sticky-ui-e2e.ts
// Ảnh chụp vào SHOTS_DIR (mặc định %TEMP%/wiki-aside-sticky-ui).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5293';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const SHOTS = process.env.SHOTS_DIR ?? `${tmpdir()}/wiki-aside-sticky-ui`;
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
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `NV WAS ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Wiki sticky UI ${stamp}`, code: `WS${stamp}` })).body;
const user = `e2e.was.pm.${stamp}`;
const emp = (await json(admin, 'POST', '/api/org/employees', { code: `WS${stamp}`.toUpperCase(), fullName: 'Quản Lý Sổ Tay', email: `${user}@e2e.test`, phone: null,
  dateOfBirth: null, departmentId: dept, positionId: pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
const acc = (await json(admin, 'POST', `/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee', 'manager'], userName: user })).body;
await json(await login(user, acc.tempPassword), 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
const pm = await login(user, PW);
const P = (await json(pm, 'POST', '/api/projects', { code: `WS${stamp}`.toUpperCase(), name: 'Dự án Sổ Tay Dài', kind: 'Internal', startOn: today, sequential: false, memberIds: [] })).body;
const PID = (P?.id ?? P) as string;
const mk = async (title: string, parentId?: string, content?: string) =>
  (await json(pm, 'POST', `/api/projects/${PID}/wiki/pages`, { title, parentId, content: content ?? `Nội dung **${title}**.` })).body?.id as string;
const R10 = await mk('10. Kết nối AI');
const DOC = await mk('10.1 Tổng quan kết nối AI và quy trình cấp token', R10,
  Array.from({ length: 6 }, (_, i) => `## Mục ${i + 1} — tiêu đề phần\n\n${'Đoạn văn mẫu. '.repeat(40)}\n`).join('\n'));
let LAST = '';
for (let i = 2; i <= 40; i++) LAST = await mk(`10.${i} Trang con số ${i} của nhánh kết nối AI`, R10);
ok('dữ liệu: nhánh dài 40 trang + trang có mục lục', [R10, DOC, LAST].every(Boolean));

const q = (id: string) => `document.querySelector('[data-testid="${id}"]')`;
const br = await launch(9694, `${tmpdir()}/wiki-sticky-${stamp}`);
const waitFor = async (expr: string, ms = 8000) => { for (let t = 0; t < ms; t += 250) { if (await br.evalJs(`!!(${expr})`)) return true; await br.sleep(250); } return false; };
const size = (w: number, h: number, m = false) => br.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: m ? 2 : 1, mobile: m });
const setTheme = async (t: 'light' | 'dark', url: string) => {
  await br.evalJs(`localStorage.setItem('officehub:theme', '${t}')`);
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: t }] });
  await br.go(url, 3000);
};
// Trạng thái: phần đầu / thân, ai cuộn, nút có bấm trúng không (elementFromPoint ở tâm nút phải là chính nút / con của nó).
const st = () => br.evalJs(`(() => {
  const a = document.querySelector('[data-testid="project-wiki"] aside'), H = ${q('wiki-aside-head')}, B = ${q('wiki-aside-body')};
  if (!a || !H || !B) return null;
  const hit = (id) => { const e = document.querySelector('[data-testid="' + id + '"]'); if (!e) return null; const r = e.getBoundingClientRect();
    if (r.width === 0) return false; const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && (t === e || e.contains(t)); };
  const ar = a.getBoundingClientRect(), hr = H.getBoundingClientRect(), br = B.getBoundingClientRect();
  const sel = a.querySelector('[role="treeitem"][aria-selected="true"] > div'), sr = sel?.getBoundingClientRect();
  const toc = ${q('wiki-toc')};
  return { asideTop: Math.round(ar.top), asideW: Math.round(ar.width), headTop: Math.round(hr.top), headBottom: Math.round(hr.bottom), bodyTop: Math.round(br.top), bodyBottom: Math.round(br.bottom),
    asideScrolls: a.scrollHeight > a.clientHeight + 1, asideOverflowY: getComputedStyle(a).overflowY,
    bodyScrollable: B.scrollHeight > B.clientHeight + 1, bodyOverflowY: getComputedStyle(B).overflowY, bodyScrollTop: Math.round(B.scrollTop),
    bodyAtEnd: B.scrollTop + B.clientHeight >= B.scrollHeight - 2, scrolledAttr: H.dataset.scrolled ?? null, headShadow: getComputedStyle(H).boxShadow !== 'none',
    headBorder: getComputedStyle(H).borderBottomColor,
    searchHit: hit('wiki-search'), toggleIn: (() => { const r = ${q('wiki-tree-toggle')}.getBoundingClientRect(); return r.height > 0 && r.top >= hr.top && r.bottom <= hr.bottom; })(), shareHit: hit('wiki-share-all'), newHit: hit('wiki-new'),
    selVisible: !!sr && sr.top >= br.top - 1 && sr.bottom <= br.bottom + 1,
    tocInBody: !!toc && B.contains(toc), tocSide: ${q('wiki-layout')}?.dataset.tocSide, handle: !!${q('wiki-aside-resizer')} && ${q('wiki-aside-resizer')}.getBoundingClientRect().width > 0,
    treeShown: !!${q('wiki-tree')} && ${q('wiki-tree')}.offsetParent !== null,
    hScroll: document.documentElement.scrollWidth > window.innerWidth + 1, winY: Math.round(window.scrollY) };
})()`) as Promise<any>;
const scrollBody = (y: number | 'end') => br.evalJs(`(() => { const B = ${q('wiki-aside-body')}; B.scrollTop = ${y === 'end' ? 'B.scrollHeight' : y}; B.dispatchEvent(new Event('scroll')); })()`);
const typeSearch = async (text: string) => {
  await br.evalJs(`${q('wiki-search')}.focus()`);
  await br.send('Input.insertText', { text });
};
const URL_DOC = `${BASE}/projects/${PID}?tab=wiki&page=${DOC}`;
const URL_LAST = `${BASE}/projects/${PID}?tab=wiki&page=${LAST}`;
const tocDrag = async (side: 'left' | 'right') => {
  await br.evalJs(`(() => { const dt = new DataTransfer(); ${q('wiki-toc-handle')}.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt })); window.__dt = dt; })()`);
  await br.sleep(300);
  await br.evalJs(`(() => { const z = ${q('wiki-toc-drop-' + side)}; z.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__dt }));
    z.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt })); })()`);
  await br.sleep(800);
};

try {
  ok('PM đăng nhập UI', (await br.login(user, PW)) === 200);
  await size(1440, 900);
  await setTheme('light', URL_DOC);
  await br.evalJs(`localStorage.removeItem('officehub.projects.wiki-aside-width')`);
  await br.go(URL_DOC, 2500);
  await waitFor(q('wiki-aside-body'), 15000);
  await waitFor(q('wiki-toc'), 8000);
  const s0 = await st();
  ok('1440: aside không tự cuộn, chỉ thân cuộn (overflow-y auto, nội dung dài hơn khung)', !!s0 && !s0.asideScrolls && s0.asideOverflowY === 'hidden' && s0.bodyOverflowY === 'auto' && s0.bodyScrollable, s0);
  ok('phần đầu nằm trên thân, chưa cuộn → không viền / bóng', s0.bodyTop >= s0.headBottom - 1 && !s0.scrolledAttr && !s0.headShadow, s0);
  ok('mục lục phải: không nằm trong thân cây, có tay nắm resize', s0.tocSide === 'right' && !s0.tocInBody && s0.handle, s0);
  await br.shot(`${SHOTS}/1-top-light.png`);

  await scrollBody('end');
  await br.sleep(300);
  const s1 = await st();
  ok('cuộn thân xuống cuối: phần đầu đứng yên, cả trang không cuộn', s1.bodyAtEnd && s1.bodyScrollTop > 200 && s1.headTop === s0.headTop && s1.winY === s0.winY, { s0, s1 });
  ok('đang ở cuối cây: ô tìm, "Trang (N)" vẫn hiện; Chia sẻ, Trang mới bấm trúng', s1.searchHit && s1.toggleIn && s1.shareHit && s1.newHit, s1);
  ok('đã cuộn: phần đầu có viền + bóng nhẹ (data-scrolled)', s1.scrolledAttr === 'true' && s1.headShadow && s1.headBorder !== 'rgba(0, 0, 0, 0)', s1);
  await br.shot(`${SHOTS}/2-scrolled-end-light.png`);

  await scrollBody(400);
  await typeSearch('Trang con số 3');
  const found = await waitFor(q('wiki-search-hit'), 5000);
  const s2 = await st();
  ok('gõ tìm khi đang cuộn giữa cây → có kết quả, ô tìm vẫn ở chỗ cũ', found && s2.headTop === s0.headTop && s2.searchHit, s2);
  await br.evalJs(`document.querySelector('[aria-label="Xoá ô tìm"]').click()`);
  await br.sleep(400);
  ok('xoá ô tìm → cây hiện lại', (await st()).treeShown);

  await br.evalJs(`${q('wiki-new')}.click()`);
  const editorOpen = await waitFor(q('wiki-editor'), 5000);
  ok('bấm "Trang mới" khi đang cuộn → mở trình soạn trang mới', editorOpen);
  await br.evalJs(`[...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Huỷ')?.click()`);
  await br.sleep(400);

  await br.go(URL_LAST, 3000);
  await waitFor(q('wiki-aside-body'), 15000);
  await br.sleep(500);
  const s3 = await st();
  ok('mở link trang cuối cây → thân tự cuộn tới trang đang chọn (thấy trong khung), phần đầu vẫn hiện', s3.bodyScrollTop > 200 && s3.selVisible && s3.searchHit && s3.newHit, s3);

  await br.go(URL_DOC, 3000);
  await waitFor(q('wiki-toc-handle'), 15000);
  await tocDrag('left');
  const s4 = await st();
  await scrollBody('end');
  await br.sleep(300);
  const s4b = await st();
  const tocVisible = await br.evalJs(`(() => { const t = ${q('wiki-toc')}.getBoundingClientRect(), b = ${q('wiki-aside-body')}.getBoundingClientRect(); return t.bottom <= b.bottom + 1 && t.bottom > b.top; })()`);
  ok('mục lục trái: nằm trong thân, cuộn cùng cây, cuộn tới cuối thấy mục lục, phần đầu vẫn bấm được', s4.tocSide === 'left' && s4.tocInBody && tocVisible && s4b.searchHit && s4b.newHit, { s4, s4b, tocVisible });
  await br.shot(`${SHOTS}/3-toc-left-scrolled-light.png`);
  await tocDrag('right');
  ok('kéo mục lục về phải: ngoài thân cây', (await st()).tocSide === 'right' && !(await st()).tocInBody);

  // Tay nắm TEST-293: kéo +100 px vẫn chạy, phần đầu theo bề rộng mới
  const w0 = (await st()).asideW;
  const hr = await br.evalJs(`(() => { const r = ${q('wiki-aside-resizer')}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 200) }; })()`) as { x: number; y: number };
  await br.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hr.x, y: hr.y });
  await br.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hr.x, y: hr.y, button: 'left', buttons: 1, clickCount: 1 });
  for (let k = 1; k <= 8; k++) await br.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hr.x + (100 * k) / 8, y: hr.y, button: 'left', buttons: 1 });
  await br.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hr.x + 100, y: hr.y, button: 'left', buttons: 0, clickCount: 1 });
  await br.sleep(400);
  const s5 = await st();
  ok('tay nắm resize (TEST-293) vẫn kéo được: +100 px, phần đầu vẫn bấm được', Math.abs(s5.asideW - (w0 + 100)) <= 2 && s5.searchHit && s5.newHit, { w0, s5 });
  await br.evalJs(`localStorage.removeItem('officehub.projects.wiki-aside-width')`);

  await size(1280, 800);
  await setTheme('dark', URL_DOC);
  await waitFor(q('wiki-aside-body'), 15000);
  await scrollBody(600);
  await br.sleep(300);
  const s6 = await st();
  ok('1280 tối: chỉ thân cuộn, phần đầu đứng yên + bấm được, không tràn ngang', s6.bodyScrollTop > 0 && !s6.asideScrolls && s6.searchHit && s6.newHit && s6.bodyTop >= s6.headBottom - 1 && !s6.hScroll, s6);
  await br.shot(`${SHOTS}/4-1280-dark-scrolled.png`);

  await size(390, 844, true);
  await setTheme('light', URL_DOC);
  await waitFor(`document.querySelector('[data-testid="project-wiki"] aside')`, 15000);
  const sM = await st();
  ok('điện thoại: thân ẩn tới khi bấm "Trang (N) ▾", không cuộn riêng, không tay nắm, không tràn', !!sM && !sM.treeShown && !sM.handle && !sM.hScroll && !sM.asideScrolls, sM);
  await br.evalJs(`${q('wiki-tree-toggle')}.click()`);
  await br.sleep(400);
  const sM2 = await st();
  ok('điện thoại: bấm "Trang (N)" → cây hiện, thân không cuộn riêng (cao theo nội dung), không tràn', sM2.treeShown && !sM2.bodyScrollable && !sM2.asideScrolls && !sM2.hScroll, sM2);
  await br.shot(`${SHOTS}/5-mobile-tree-open.png`);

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
