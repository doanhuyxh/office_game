// E2E TEST-352: khối ```html trong sổ tay thành khung xem trước thiết kế (Chrome headless): xem trang, Mã HTML / Máy tính / Điện thoại / phóng to,
// 5 khối độc lập, khối rỗng, tab Xem trước khi soạn, bản mới nhất khi xung đột, lịch sử, trang chia sẻ ẩn danh, mục lục, 375px, sáng / tối,
// cách ly: máy chủ "chim mồi" đếm request ra ngoài (script, ảnh, CSS, font, form, link, meta refresh, iframe…), hồi quy mô tả / hướng dẫn / bình luận việc.
// bàn phím trong khung phóng to (Tab vào / ra khung).
// TẠO DỮ LIỆU THẬT → CHỈ DB tạm (không cần S3 / Realtime / Mcp). Api như đầu wiki-share-e2e.ts (cổng 5252, PG 15452), Vite trỏ Api:
//   docker run -d --name e2e352-pg -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -e POSTGRES_DB=e2e -p 127.0.0.1:15452:5432 postgres:17-alpine
//   VITE_API_TARGET=http://localhost:5252 bunx vite --port 5352 --strictPort   (trong frontend/)
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5252 BASE_URL=http://localhost:5352 ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/wiki-html-preview-ui-e2e.ts
// BASE_URL trỏ nginx (bản build + header bảo mật) thay cho Vite cũng chạy được: các mục gọi thẳng mã nguồn qua Vite tự bỏ qua.
// Ảnh chụp vào SHOTS_DIR (mặc định %TEMP%/wiki-html-preview-ui).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5252';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const SHOTS = process.env.SHOTS_DIR ?? `${tmpdir()}/wiki-html-preview-ui`;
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

// ── Dữ liệu: quản lý dự án PM, thành viên M; sổ tay: gốc + con + trang ngoài ──
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `NV WH ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Wiki html UI ${stamp}`, code: `WH${stamp}` })).body;
const mkEmp = async (rawCode: string, name: string, user: string, roles: string[]) => {
  const code = rawCode.toUpperCase();
  const e = (await json(admin, 'POST', '/api/org/employees', { code, fullName: name, email: `${user}@e2e.test`, phone: null, dateOfBirth: null,
    departmentId: dept, positionId: pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
  const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { e, code, name, user, cookie: await login(user, PW) };
};
const PM = await mkEmp(`HM${stamp}`, 'Quản Lý Thiết Kế', `e2e.wh.pm.${stamp}`, ['employee', 'manager']);
const M = await mkEmp(`H1${stamp}`, 'Thành Viên Thiết Kế', `e2e.wh.m1.${stamp}`, ['employee']);

const hits: string[] = [];
const canary = Bun.serve({ port: 0, fetch: (r) => { hits.push(new URL(r.url).pathname); return new Response('<p>canary</p>', { headers: { 'content-type': 'text/html' } }); } });
const C = `http://127.0.0.1:${canary.port}`;
const F = '```';
const block = (lang: string, body: string, fence = F) => `${fence}${lang}\n${body}\n${fence}`;

const full = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap"><style>body{margin:0;font-family:Roboto,sans-serif;background:#f1f5f9;color:#0f172a}header{background:#1d4ed8;color:#fff;padding:24px 32px;font-size:28px;font-weight:700}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:24px;padding:32px}article{background:#fff;border-radius:12px;padding:24px;box-shadow:0 1px 4px #0002;height:200px}footer{padding:600px 32px 32px}</style></head><body><header id="title">Bảng điều khiển bán hàng</header><main><article>Doanh thu tháng</article><article>Đơn mới</article><article>Khách quay lại</article></main><footer id="end">Cuối trang</footer></body></html>`;
const fragment = '<div style="padding:40px;font:24px sans-serif"><button style="padding:12px 24px">Đăng nhập</button><p>Đoạn HTML không có khung trang: mảng[0](x)</p><p>[khác](/projects/p?tab=wiki&page=00000000-0000-0000-0000-0000000000aa)</p></div>';
const tilde = '<p style="font:24px sans-serif;padding:24px">Hàng rào ngã</p>';
const fenced = `<pre style="font:20px monospace;padding:24px">\n${F}\n## giả bốn dấu\n${F}\n</pre>`;
const nested = '<p>[khác](/projects/p?tab=wiki&page=00000000-0000-0000-0000-0000000000bb)</p>';
const tall = (t: string) => `<a style="display:block;height:60px;background:#ddd" ${t}>bấm</a>`;
const evil = [
  '<style>body{margin:0}svg,form,button,div{display:block;margin:0;border:0;padding:0}</style>',
  tall(`href="${C}/nav" target="_top"`),
  tall(`href="javascript:fetch('${C}/jsurl')"`),
  `<svg width="400" height="60"><a xlink:href="${C}/svglink"><rect width="400" height="60" fill="#ccc"/></a></svg>`,
  `<svg width="400" height="60"><a><set attributeName="href" to="${C}/smil"/><rect width="400" height="60" fill="#bbb"/></a></svg>`,
  `<form action="${C}/form" method="post"><button style="width:400px;height:60px">Gửi</button></form>`,
  `<div><template shadowrootmode="open"><a style="display:block;height:60px;background:#aaa" href="${C}/shadow">bấm</a><meta http-equiv="refresh" content="1;url=${C}/shadowrefresh"></template></div>`,
  '<p id="marker">Khung độc hại đã vẽ</p>',
  `<script>fetch('${C}/script')</script><img src="x" onerror="fetch('${C}/onerror')"><svg onload="fetch('${C}/svgonload')"></svg>`,
  `<img src="${C}/img"><div style="height:10px;background:url(${C}/bg)"></div><style>@import url(${C}/import.css);@font-face{font-family:x;src:url(${C}/font)}.f{font-family:x}</style><span class="f">chữ</span>`,
  `<link rel="stylesheet" href="${C}/css"><link rel="preload" as="image" href="${C}/preload"><link rel="prefetch" href="${C}/prefetch"><link rel="preconnect" href="${C}"><link rel="dns-prefetch" href="${C}">`,
  `<iframe src="${C}/iframe"></iframe><iframe srcdoc="&lt;img src=${C}/srcdoc&gt;"></iframe><object data="${C}/object"></object><embed src="${C}/embed">`,
  `<video poster="${C}/poster" src="${C}/video" autoplay></video><audio src="${C}/audio" autoplay></audio><input type="image" src="${C}/inputimg">`,
  `<meta http-equiv="refresh" content="0;url=${C}/refresh"><base href="${C}/base/"><img src="rel.png"><meta http-equiv="Content-Security-Policy" content="default-src *"><meta name="referrer" content="unsafe-url">`,
  `<math><mtext><table><mglyph><style><meta http-equiv="refresh" content="0;url=${C}/mxss"></style></mglyph></table></mtext></math>`,
  `<p>&lt;/iframe&gt; &quot; ' " </iframe></script><b id="after">sau thẻ đóng</b></p>`,
].join('\n');

const design = [
  '## Thật một', block('html', full), '## Mã thường', block('js', 'const a = 1;'), block('', 'khối không ghi ngôn ngữ'), block('html', '   \n  '),
  block('HTML', fragment), block('html', tilde, '~~~'), block('html', fenced, '````'), block('html', `<p>x</p>\n## giả trong khối`), '## Thật hai',
  block('html', nested).replace(/^/gm, '> '),
].join('\n\n');

const created = await json(PM.cookie, 'POST', '/api/projects', { code: `WH${stamp}`.toUpperCase(), name: 'Thiết kế trong sổ tay', kind: 'Internal', startOn: today, sequential: false, memberIds: [M.e.id],
  description: block('html', '<b>mô tả</b>'), workGuide: block('html', '<b>hướng dẫn</b>') });
const P = (created.body?.id ?? created.body) as string;
ok('dữ liệu: dự án có mô tả + hướng dẫn chứa khối html', created.status < 300, created);
const W = `/api/projects/${P}/wiki`;
const mk = async (title: string, content: string) => (await json(PM.cookie, 'POST', `${W}/pages`, { title, content })).body;
const root = await mk('Màn hình', 'Gốc');
const page = await mk('Bảng điều khiển', 'tạm');
const bad = await mk('Cách ly', block('html', evil));
const plain = await mk('Trang thường', '## Mục\n\nChữ thường.');
const upd = await json(PM.cookie, 'PUT', `${W}/pages/${page.id}`, { baseVersion: page.version, content: design });
ok('dữ liệu: 4 trang sổ tay', !!root.id && !!bad.id && !!plain.id && upd.status === 200, upd);
const task = await json(PM.cookie, 'POST', `/api/projects/${P}/tasks`, { title: 'Việc có khối html', description: block('html', '<b>việc</b>') });
const taskId = (task.body?.id ?? task.body) as string;
const cm = await json(PM.cookie, 'POST', `/api/projects/tasks/${taskId}/comments`, { content: block('html', '<b>bình luận</b>') });
ok('dữ liệu: việc + bình luận chứa khối html', task.status < 300 && cm.status < 300, [task, cm]);
const share = async (id: string) => (await json(PM.cookie, 'POST', `${W}/shares`, { pageId: id, days: 1, recipientName: 'Khách' })).body;
const sDesign = await share(page.id), sBad = await share(bad.id);
const pathOf = (s: any) => `/s/${String(s.url ?? s.token).split('/s/').at(-1)}`;
ok('dữ liệu: 2 link chia sẻ', !!(sDesign.url ?? sDesign.token) && !!(sBad.url ?? sBad.token), [sDesign, sBad]);

const q = (id: string) => `document.querySelector('[data-testid="${id}"]')`;
const brA = await launch(0, `${tmpdir()}/wiki-html-a-${stamp}`, 1440, 900, ['--disable-features=IsolateSandboxedIframes']);
const brC = await launch(0, `${tmpdir()}/wiki-html-c-${stamp}`);
type Br = typeof brA;
const requests: { url: string; referer?: string }[] = [];
const pending = new Map<string, { url: string; referer?: string }>();
brA.on('Network.requestWillBeSent', (p) => { const r = { url: p.request.url as string, referer: p.request.headers.Referer as string | undefined }; requests.push(r); pending.set(p.requestId, r); });
brA.on('Network.requestWillBeSentExtraInfo', (p) => { const r = pending.get(p.requestId); if (r) r.referer = p.headers.Referer ?? p.headers.referer ?? r.referer; });
await brA.send('Network.enable');
brA.on('Page.javascriptDialogOpening', () => { void brA.send('Page.handleJavaScriptDialog', { accept: true }); });

const waitFor = async (br: Br, expr: string, ms = 30000) => { for (let t = 0; t < ms; t += 200) { if (await br.evalJs(`!!(${expr})`)) return true; await br.sleep(200); } return false; };
const READY = ['wiki-page', 'wiki-share-title', 'wiki-share-gone', 'overview-description'].map((id) => `[data-testid="${id}"]`).join();
for (const br of [brA, brC]) {
  const go = br.go;
  br.go = async (url: string, wait?: number) => {
    await go(url, wait);
    if (!url.startsWith(BASE) || !/tab=(wiki|overview)|\/s\//.test(url)) return;
    await waitFor(br, `document.querySelector('${READY}')`);
  };
}
const click = async (br: Br, expr: string, wait = 700) => { await br.evalJs(`(() => { const e = ${expr}; if (!e) throw new Error('không thấy ' + ${JSON.stringify(expr)}); e.click(); })()`); await br.sleep(wait); };
const mouse = async (br: Br, x: number, y: number) => {
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'] as const)
    await br.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, pointerType: 'mouse' });
  await br.sleep(500);
};
const clickAt = async (br: Br, expr: string) => {
  const r = await br.evalJs(`(() => { const e = ${expr}; if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  if (!r) throw new Error(`Không thấy phần tử: ${expr}`);
  await mouse(br, r.x, r.y);
};
const escape = async (br: Br) => {
  for (const type of ['keyDown', 'keyUp'] as const) await br.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await br.sleep(700);
};
const escInFrame = async (br: Br, label: string) => {
  await clickAt(br, `${nth(0)}.querySelector('[data-testid="html-preview-zoom"]')`);
  await br.sleep(1000);
  await clickAt(br, `${q('html-preview-dialog')}.querySelector('iframe')`);
  const open = await br.evalJs(`!!${q('html-preview-dialog')}`);
  const box = await br.evalJs(`(() => { const b = ${q('html-preview-dialog')}.querySelector('iframe').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`) as { x: number; y: number };
  await br.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box.x, y: box.y, deltaX: 0, deltaY: 400 });
  await br.sleep(800);
  await br.shot(`${SHOTS}/esc-${label === 'đăng nhập' ? 'a' : 'c'}-da-bam-va-cuon.png`);
  await escape(br);
  ok(`${label}: bấm chuột vào trong khung phóng to (hộp thoại vẫn mở) rồi Esc vẫn đóng`, open === true && await br.evalJs(`!${q('html-preview-dialog')}`) === true,
    await br.evalJs('document.activeElement?.outerHTML.slice(0, 200)'));
};
const btn = (text: string, scope = 'document') => `[...${scope}.querySelectorAll('button')].find((b) => b.innerText.trim() === ${JSON.stringify(text)})`;
const setVal = (br: Br, selector: string, v: string) => br.evalJs(`(() => { const i = document.querySelector(${JSON.stringify(selector)});
  const proto = i instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const count = (br: Br, selector: string) => br.evalJs(`document.querySelectorAll(${JSON.stringify(selector)}).length`) as Promise<number>;
const nth = (i: number) => `document.querySelectorAll('[data-testid="html-preview"]')[${i}]`;
const frameIn = async (br: Br, expr: string, js: string) => {
  await br.evalJs(`${expr}?.scrollIntoView({ block: 'center' })`);
  await br.sleep(700);
  const ref = (await br.send('Runtime.evaluate', { expression: expr })).result.result.objectId;
  const frameId = (await br.send('DOM.describeNode', { objectId: ref })).result.node.frameId;
  const world = (await br.send('Page.createIsolatedWorld', { frameId })).result?.executionContextId;
  return (await br.send('Runtime.evaluate', { contextId: world, expression: js, returnByValue: true })).result?.result?.value;
};
const frameText = (br: Br, i: number) => frameIn(br, `${nth(i)}.querySelector('iframe')`, 'document.body.innerText') as Promise<string>;
const scaleOf = (br: Br, expr: string) => br.evalJs(`(() => { const f = ${expr}; return new DOMMatrix(getComputedStyle(f).transform).a; })()`) as Promise<number>;
const noHScroll = (br: Br) => br.evalJs(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
const fits = (br: Br) => br.evalJs(`[...document.querySelectorAll('[data-testid="html-preview"]')].every((p) => { const s = p.querySelector('iframe').parentElement, f = s.firstElementChild; return Math.abs(new DOMMatrix(getComputedStyle(f).transform).a - Math.min(1, s.clientWidth / 1280)) < 0.005 && f.getBoundingClientRect().right <= s.getBoundingClientRect().right + 1; })`);
const overflow = (br: Br) => br.evalJs(`({ doc: document.documentElement.scrollWidth, win: innerWidth, wide: [...document.querySelectorAll('body *')].filter((e) => !e.closest('[data-testid="html-preview"] iframe') && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map((e) => (e.dataset.testid ?? e.tagName) + '.' + String(e.className).slice(0, 60)) })`);
const viewport = (br: Br, width: number, height: number) => br.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
const theme = async (br: Br, t: 'light' | 'dark', url: string) => {
  await br.evalJs(`localStorage.setItem('officehub:theme', '${t}')`);
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: t }] });
  await br.go(url, 3000);
};
const framesSafe = (br: Br) => br.evalJs(`[...document.querySelectorAll('[data-testid="html-preview-frame"]')].length > 0 && [...document.querySelectorAll('[data-testid="html-preview-frame"]')].every((f) => f.getAttribute('sandbox') === '' && f.contentDocument === null && f.getAttribute('referrerpolicy') === 'no-referrer' && f.getAttribute('loading') === 'lazy' && [f.srcdoc.indexOf("default-src 'none'; img-src data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src data: https://fonts.gstatic.com")].every((i) => i >= 0 && i < 200))`);
const attack = async (br: Br, url: string, label: string) => {
  hits.length = 0;
  await br.go(url, 1500);
  ok(`${label}: khung độc hại hiện`, await waitFor(br, q('html-preview-frame')));
  await br.sleep(3000);
  const before = await br.evalJs('location.href') as string;
  const box = await br.evalJs(`(() => { const f = ${q('html-preview-frame')}; f.scrollIntoView({ block: 'start' }); window.scrollBy(0, -100); const b = f.getBoundingClientRect(); return { x: b.x, y: b.y, s: new DOMMatrix(getComputedStyle(f).transform).a }; })()`) as { x: number; y: number; s: number };
  await br.sleep(500);
  for (let i = 0; i < 6; i++) await mouse(br, box.x + 100 * box.s, box.y + (30 + 60 * i) * box.s);
  await br.sleep(2000);
  const tree = (await br.send('Page.getFrameTree')).result.frameTree;
  const targets = (await br.send('Target.getTargets')).result?.targetInfos?.filter((t: any) => t.type === 'page') ?? [];
  ok(`${label}: không request nào ra máy chủ chim mồi (tải trang + bấm 6 link / nút)`, hits.length === 0, hits);
  ok(`${label}: trang cha không điều hướng, không mở tab, khung vẫn là srcdoc`, await br.evalJs('location.href') === before && targets.length === 1
    && (tree.childFrames ?? []).every((f: any) => f.frame.url === 'about:srcdoc'), { targets: targets.length, frames: (tree.childFrames ?? []).map((f: any) => f.frame.url) });
  ok(`${label}: iframe sandbox="" + CSP đứng đầu + no-referrer + lazy, cha không đọc được`, await framesSafe(br));
};
const errorsOf = (br: Br) => br.errors.filter((e) => !/negotiation|hub\/|SignalR|WebSocket|409|Conflict|status of 4|Content Security Policy|sandboxed|Blocked script/i.test(e ?? ''));
const URL_OF = (id: string) => `${BASE}/projects/${P}?tab=wiki&page=${id}`;

try {
  ok('M đăng nhập UI', (await brA.login(M.user, PW)) === 200);
  await brA.go(URL_OF(page.id), 1000);
  await theme(brA, 'light', URL_OF(page.id));
  await waitFor(brA, q('html-preview'));
  ok('6 khối html (html / HTML / ~~~ / bốn dấu / html có ## / trong trích dẫn) thành khung', await count(brA, '[data-testid="wiki-page-content"] [data-testid="html-preview"]') === 6, await count(brA, '[data-testid="html-preview"]'));
  ok('khối js, khối không ghi ngôn ngữ, khối html trắng vẫn là mã', await count(brA, '[data-testid="wiki-page-content"] > div > pre') === 3, await count(brA, '[data-testid="wiki-page-content"] > div > pre'));
  ok('HTML đủ <!doctype><head> vẽ đúng', (await frameText(brA, 0))?.includes('Bảng điều khiển bán hàng') === true);
  ok('đoạn HTML rời vẽ đúng, chuỗi ](  giữ nguyên', (await frameText(brA, 1))?.includes('mảng[0](x)') === true);
  ok('hàng rào ~~~html vẽ đúng', (await frameText(brA, 2))?.includes('Hàng rào ngã') === true);
  ok('bốn dấu huyền chứa ba dấu huyền', (await frameText(brA, 3))?.includes('## giả bốn dấu') === true);
  ok('nội dung cao hơn khung → cuộn được trong khung', await frameIn(brA, `${nth(0)}.querySelector('iframe')`, '(() => { window.scrollTo(0, 9999); const moved = document.documentElement.scrollHeight > innerHeight && scrollY > 0; window.scrollTo(0, 0); return moved; })()') === true);
  const toc = await brA.evalJs(`[...document.querySelectorAll('[data-testid="wiki-toc"] a, [data-testid="wiki-toc"] button')].map((e) => e.innerText.trim())`) as string[];
  ok('mục lục chỉ có 2 mục thật, không lấy ## trong khối html', toc.includes('Thật một') && toc.includes('Thật hai') && !toc.some((t) => t.includes('giả')), toc);
  ok('iframe cách ly đúng thuộc tính', await framesSafe(brA));
  await brA.evalJs('window.scrollTo(0, 0)');
  await brA.sleep(1500);
  await brA.shot(`${SHOTS}/1-xem-trang-sang.png`);

  await clickAt(brA, btn('Mã HTML', nth(0)));
  ok('Mã HTML: hiện mã, ẩn khung + nút thiết bị; khối khác không đổi', await brA.evalJs(`!${nth(0)}.querySelector('iframe') && ${nth(0)}.querySelector('pre').textContent.startsWith('<!doctype html>') && !${btn('Điện thoại', nth(0))} && !!${nth(1)}.querySelector('iframe')`) === true);
  await clickAt(brA, btn('Màn hình', nth(0)));
  const desk = await scaleOf(brA, `${nth(0)}.querySelector('iframe')`);
  await clickAt(brA, btn('Điện thoại', nth(0)));
  ok('Điện thoại: khung 390 px, khối khác vẫn 1280', await brA.evalJs(`${nth(0)}.querySelector('iframe').offsetWidth === 390 && ${nth(1)}.querySelector('iframe').offsetWidth >= 1280`) === true);
  await brA.evalJs(`${nth(0)}.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80)`);
  await brA.sleep(1200);
  await brA.shot(`${SHOTS}/2-dien-thoai.png`);
  await clickAt(brA, btn('Máy tính', nth(0)));
  ok('về Máy tính: thu nhỏ như cũ', desk < 1 && Math.abs(await scaleOf(brA, `${nth(0)}.querySelector('iframe')`) - desk) < 0.001, desk);

  await clickAt(brA, `${nth(0)}.querySelector('[data-testid="html-preview-zoom"]')`);
  const dlg = await brA.evalJs(`(() => { const d = ${q('html-preview-dialog')}; if (!d) return null; return { w: d.offsetWidth / innerWidth, h: d.offsetHeight / innerHeight, f: !!d.querySelector('iframe') }; })()`) as any;
  ok('phóng to: hộp thoại gần kín màn hình, có khung', !!dlg && dlg.w > 0.95 && dlg.h > 0.93 && dlg.f, dlg);
  await brA.sleep(1500);
  await brA.shot(`${SHOTS}/3-phong-to.png`);
  await escape(brA);
  ok('Esc đóng hộp thoại, focus về nút phóng to', await brA.evalJs(`!${q('html-preview-dialog')} && document.activeElement === ${nth(0)}.querySelector('[data-testid="html-preview-zoom"]')`) === true,
    await brA.evalJs(`document.activeElement?.outerHTML.slice(0, 200)`));
  await escInFrame(brA, 'đăng nhập');

  const tabKey = async () => {
    for (const type of ['keyDown', 'keyUp'] as const) await brA.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await brA.sleep(300);
  };
  const inFrame = () => brA.evalJs(`document.activeElement?.tagName === 'IFRAME'`);
  await clickAt(brA, `${nth(0)}.querySelector('[data-testid="html-preview-zoom"]')`);
  await brA.sleep(1000);
  const over = await brA.evalJs(`(() => { const b = ${q('html-preview-dialog')}.querySelector('iframe').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`) as { x: number; y: number };
  await brA.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...over, pointerType: 'mouse' });
  let tabs = 0;
  while (tabs < 10 && !(await inFrame())) { await tabKey(); tabs++; }
  ok('bàn phím: con trỏ đang nằm trên khung, Tab vẫn vào được khung phóng to', await inFrame() === true, tabs);
  let out = 0;
  while (out < 10 && await inFrame()) { await tabKey(); out++; }
  ok('bàn phím: Tab tiếp thoát khỏi khung, focus vẫn trong hộp thoại (không kẹt)', await brA.evalJs(`!!document.activeElement?.closest('[data-testid="html-preview-dialog"]') && document.activeElement.tagName !== 'IFRAME'`) === true,
    await brA.evalJs('document.activeElement?.outerHTML.slice(0, 200)'));
  await escape(brA);
  ok('bàn phím: ra khỏi khung rồi Esc đóng hộp thoại', await brA.evalJs(`!${q('html-preview-dialog')}`) === true);

  const wide = await scaleOf(brA, `${nth(0)}.querySelector('iframe')`);
  await viewport(brA, 1100, 800); await brA.sleep(1200);
  const narrow = await scaleOf(brA, `${nth(0)}.querySelector('iframe')`);
  ok('đổi bề ngang cửa sổ → tỉ lệ khung cập nhật, không tràn ngang', narrow !== wide && await fits(brA) === true && await noHScroll(brA) === true, { wide, narrow, o: await overflow(brA) });
  await viewport(brA, 1440, 900); await brA.sleep(800);
  const handle = `[...document.querySelectorAll('[role="separator"]')].find((e) => e.offsetParent && e.getAttribute('aria-valuemax'))`;
  if (await brA.evalJs(`!!(${handle})`)) {
    const before = await scaleOf(brA, `${nth(0)}.querySelector('iframe')`);
    await brA.evalJs(`${handle}.focus()`);
    for (const type of ['keyDown', 'keyUp'] as const) await brA.send('Input.dispatchKeyEvent', { type, key: 'End', code: 'End', windowsVirtualKeyCode: 35 });
    await brA.sleep(1000);
    const after = await scaleOf(brA, `${nth(0)}.querySelector('iframe')`);
    ok('kéo rộng cột cây trang → khung co lại, vẫn vừa bề ngang', after < before && await fits(brA) === true, { before, after });
    ok('cột cây rộng nhất: không khung nào vượt vùng sổ tay', await brA.evalJs(`(() => { const right = ${q('wiki-layout')}.getBoundingClientRect().right, all = [...document.querySelectorAll('[data-testid="html-preview"]')]; return all.length > 0 && all.every((p) => p.getBoundingClientRect().right <= Math.min(right, innerWidth) + 1 && p.scrollWidth <= p.clientWidth + 1); })()`) === true, await overflow(brA));
    await brA.go(URL_OF(page.id), 3000); await waitFor(brA, q('html-preview'));
    await brA.evalJs(`${handle}.focus()`);
    for (const type of ['keyDown', 'keyUp'] as const) await brA.send('Input.dispatchKeyEvent', { type, key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 });
    await brA.sleep(600);
  } else ok('có tay nắm cột cây trang', false);
  await viewport(brA, 375, 740); await brA.go(URL_OF(page.id), 3500); await waitFor(brA, q('html-preview'));
  ok('375 px: không tràn ngang, khung thu nhỏ vừa bề ngang', await noHScroll(brA) === true && await scaleOf(brA, `${nth(0)}.querySelector('iframe')`) < 0.3);
  await brA.evalJs(`${nth(0)}.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80)`); await brA.sleep(1200);
  await brA.shot(`${SHOTS}/4-375px.png`);
  await clickAt(brA, `${nth(0)}.querySelector('[data-testid="html-preview-zoom"]')`);
  ok('375 px: hộp thoại phóng to không tràn ngang', await brA.evalJs(`${q('html-preview-dialog')}.scrollWidth <= ${q('html-preview-dialog')}.clientWidth + 1`) === true);
  await escape(brA);
  await viewport(brA, 1440, 900);
  await theme(brA, 'dark', URL_OF(page.id)); await waitFor(brA, q('html-preview'));
  await brA.evalJs('document.documentElement.classList.add("dark")'); await brA.sleep(1500);
  await brA.shot(`${SHOTS}/5-toi.png`);
  await theme(brA, 'light', URL_OF(page.id)); await waitFor(brA, q('wiki-history-open'));

  await clickAt(brA, q('wiki-history-open'));
  await waitFor(brA, q('wiki-version-item'));
  await click(brA, `${q('wiki-version-item')}.matches('button') ? ${q('wiki-version-item')} : ${q('wiki-version-item')}.querySelector('button')`, 1500);
  ok('lịch sử phiên bản có khung', await waitFor(brA, `document.querySelector('[data-testid="wiki-version-view"] [data-testid="html-preview-frame"]')`));
  await escape(brA);

  await click(brA, q('wiki-edit'), 1000);
  await click(brA, btn('Xem trước', q('wiki-editor')), 1200);
  ok('tab Xem trước khi soạn có khung', await count(brA, '[data-testid="wiki-editor"] [data-testid="html-preview"]') === 6);
  await brA.evalJs(`${btn('Mã HTML', nth(0))}.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`); await brA.sleep(500);
  ok('nhấp đúp trên khung không đổi về tab Viết, không gửi form', await count(brA, '[data-testid="wiki-editor"] [data-testid="html-preview"]') === 6 && !(await brA.evalJs(`!!document.querySelector('#wiki-content')`)));
  const cur = (await json(PM.cookie, 'GET', `${W}/pages/${page.id}`)).body;
  await json(PM.cookie, 'PUT', `${W}/pages/${page.id}`, { baseVersion: cur.version, content: design + '\n\nPM thêm.' });
  await setVal(brA, '#wiki-title', 'Bảng điều khiển 2');
  await clickAt(brA, q('wiki-save'));
  await waitFor(brA, q('wiki-conflict-show'));
  await click(brA, q('wiki-conflict-show'), 1500);
  ok('xung đột 409: "bản mới nhất" có khung', await waitFor(brA, `document.querySelector('[data-testid="wiki-conflict-latest"] [data-testid="html-preview-frame"]')`));

  await brA.go(`${BASE}/projects/${P}?tab=overview`, 3000);
  ok('mô tả dự án vẫn là mã', await waitFor(brA, `document.querySelector('[data-testid="overview-description"] pre')`) && await count(brA, '[data-testid="html-preview"]') === 0);
  await brA.go(`${BASE}/projects/${P}?tab=guide`, 3000);
  ok('hướng dẫn làm việc vẫn là mã', await waitFor(brA, `[...document.querySelectorAll('pre')].some((e) => e.textContent.includes('hướng dẫn'))`) && await count(brA, '[data-testid="html-preview"]') === 0);
  await brA.go(`${BASE}/projects/${P}?tab=tasks&task=${taskId}`, 3500);
  ok('mô tả / bình luận việc vẫn là mã', await waitFor(brA, `[...document.querySelectorAll('[role="dialog"] pre')].some((e) => e.textContent.includes('bình luận'))`) && await count(brA, '[data-testid="html-preview"]') === 0);
  await brA.go(URL_OF(plain.id), 3000);
  ok('trang không có khối html: không có khung', await waitFor(brA, q('wiki-page-content')) && await count(brA, '[data-testid="html-preview"]') === 0);

  await attack(brA, URL_OF(bad.id), 'sổ tay (đăng nhập)');
  ok('khung độc hại vẫn vẽ phần chữ, không thoát khỏi khung', (await frameText(brA, 0))?.includes('Khung độc hại đã vẽ') === true && (await frameText(brA, 0))?.includes('sau thẻ đóng') === true
    && await brA.evalJs(`!document.querySelector('#marker, #after')`) === true);
  ok('trong khung: không còn link, meta refresh, base, iframe lồng; chỉ CSP của ta', await frameIn(brA, q('html-preview-frame'), `document.querySelectorAll('a[href], base, iframe, object, embed, meta[http-equiv="refresh"]').length === 0 && document.querySelectorAll('meta[http-equiv]').length === 1`) === true);

  await brC.go(`${BASE}${pathOf(sDesign)}`, 1500);
  ok('trang chia sẻ ẩn danh có 6 khung', await waitFor(brC, q('wiki-share-content')) && await waitFor(brC, `document.querySelectorAll('[data-testid="html-preview"]').length === 6`));
console.log('DIAG', await brC.evalJs('JSON.stringify({u: location.pathname, n: document.querySelectorAll(\'[data-testid="html-preview"]\').length, t: document.body.innerText.replace(/Bản xem trước cho Khách/g, "").slice(0, 300)})'), brC.errors.slice(-3));
  await brC.evalJs('window.scrollTo(0, 0)'); await brC.sleep(2000);
  await brC.shot(`${SHOTS}/6-chia-se.png`);
  ok('trang chia sẻ: link Markdown nằm trong khối html không bị đổi', await brC.evalJs(`${nth(1)}.querySelector('iframe').srcdoc.includes('[khác](/projects/p?tab=wiki&amp;page=00000000-0000-0000-0000-0000000000aa)')`) === true);
  ok('trang chia sẻ: link trong khối html nằm trong trích dẫn không bị đổi', await brC.evalJs(`${nth(5)}.querySelector('iframe').srcdoc.includes('page=00000000-0000-0000-0000-0000000000bb)')`) === true);
  await brC.evalJs('window.scrollTo(0, 0)');
  await escInFrame(brC, 'chia sẻ ẩn danh');
  await attack(brC, `${BASE}${pathOf(sBad)}`, 'trang chia sẻ (ẩn danh, cách ly mặc định của Chrome)');

  requests.length = 0;
  await brA.go(`${BASE}${pathOf(sDesign)}`, 1500);
  await waitFor(brA, q('html-preview-frame')); await brA.sleep(3000);
  const fonts = requests.filter((r) => r.url.startsWith('https://fonts.googleapis.com/css2?family=Roboto'));
  ok('Google Fonts từ trang chia sẻ: có request, không kèm Referer', fonts.length > 0 && fonts.every((r) => !r.referer), fonts);

  if (await brA.evalJs(`fetch('/src/components/common/html-preview/safe-document.ts').then((r) => r.ok && r.headers.get('content-type').includes('javascript'))`)) {
    const out = await brA.evalJs(`import('/src/components/common/html-preview/safe-document.ts').then(({ toSafeDocument }) => [
      '<math><mtext><table><mglyph><style><meta http-equiv=refresh content="0;url=//x">', '<svg><a xlink:href="//x"><text>a</text></a></svg>', '<template><a href="//x">a</a><template><base href="//x"></template></template>',
      '<noscript><meta http-equiv=refresh content="0;url=//x"></noscript>', '<img referrerpolicy="unsafe-url" src="data:,"><svg><use href="#i"/></svg>'].map((h) => {
        const d = new DOMParser().parseFromString(toSafeDocument(h), 'text/html');
        const all = (r) => [...r.querySelectorAll('*')].flatMap((e) => e.localName === 'template' && e.content ? [e, ...all(e.content)] : [e]);
        return all(d).filter((e) => e.localName === 'base' || e.getAttribute('http-equiv') === 'refresh' || e.localName === 'a' && (e.hasAttribute('href') || e.hasAttribute('xlink:href')) || e.hasAttribute('referrerpolicy')).length
          + (h.includes('<use') && !d.querySelector('use[href="#i"]') ? 1 : 0);
      }))`) as number[];
    ok('toSafeDocument: mXSS math, xlink, template lồng, noscript, referrerpolicy sạch; giữ <use href="#…">', out.every((n) => n === 0), out);
  }
  await brC.go(`${C}/blank`, 1500);
  hits.length = 0;
  await brC.evalJs(`(() => { const f = document.createElement('iframe'); f.sandbox = ''; f.srcdoc = '<img src="${C}/control">'; document.body.append(f); })()`);
  await brC.sleep(1500);
  ok('đối chứng: máy chủ chim mồi nhận được request khi không có CSP', hits.includes('/control'), hits);

  ok('không lỗi JS', errorsOf(brA).length === 0 && errorsOf(brC).length === 0, [...errorsOf(brA), ...errorsOf(brC)]);
} catch (err) {
  fail++;
  console.error(err);
} finally {
  brA.close();
  brC.close();
  canary.stop(true);
}
console.log(`\n${pass} pass, ${fail} fail · ảnh: ${SHOTS}`);
process.exit(fail ? 1 : 0);
