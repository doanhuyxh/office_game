// E2E TEST-345 (API + Chrome headless): ô tích chọn + tải xuống hàng loạt ở Kho tài liệu (trang /documents và hộp thoại trong văn phòng 3D),
// kiểm file thật trên đĩa. CHỈ DB tạm + S3 tạm (RustFS): dựng Postgres / RustFS / Api như đầu agent-image-exchange-e2e.ts, thêm Realtime
// (ASPNETCORE_URLS=http://localhost:5293 Realtime__ApiBaseUrl=<API_URL>, cùng Chat__InternalKey, Encryption__Key, ConnectionStrings__Default),
// Vite (trong frontend/): VITE_API_TARGET=<API_URL> VITE_RT_TARGET=http://localhost:5293 bunx vite --port 5183
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5193 BASE_URL=http://localhost:5183 ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/documents-bulk-download-ui-e2e.ts
// Tuỳ chọn: SHOTS_DIR=<thư mục ảnh chụp>.
// Mỗi lượt cần DB tạm mới: khoá 2FA của admin seed chỉ giữ trong bộ nhớ, script không đọc / ghi file khoá.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5193';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const HERE = mkdtempSync(join(tmpdir(), 'oh-e2e345-'));
const SHOTS = process.env.SHOTS_DIR ?? join(HERE, 'shots');
mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra)?.slice(0, 500) : ''}`);
};
const keys: Record<string, string> = {};
const cookieOf = (r: Response, n: string) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => c.startsWith(n + '=')).at(-1) ?? '';
const login = async (user: string, password: string): Promise<string> => {
  const post = (path: string, cookie: string, body: unknown) => fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  const r = await post('/api/auth/login', '', { login: user, password });
  const body = await r.json().catch(() => null) as any;
  if (r.status === 403 && body?.title === '2fa_required') {
    if (!keys[user]) throw new Error('Tài khoản đã bật 2FA từ lượt trước: script không lưu khoá ra đĩa, chạy lại trên DB tạm mới');
    return cookieOf(await post('/api/auth/login/2fa', cookieOf(r, 'officehub.2fa'), { code: totp(keys[user]), isRecoveryCode: false, rememberMe: true }), 'officehub.auth');
  }
  let cookie = cookieOf(r, 'officehub.auth');
  if (r.ok && body?.mustSetupTwoFactor) {
    const x = await post('/api/auth/2fa/setup', cookie, {});
    cookie = cookieOf(x, 'officehub.auth') || cookie;
    const s = await x.json() as any;
    const y = await post('/api/auth/2fa/enable', cookie, { code: totp(s.sharedKey) });
    cookie = cookieOf(y, 'officehub.auth') || cookie;
    keys[user] = s.sharedKey;
  }
  return cookie;
};
const json = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const b = await r.json().catch(() => null) as any;
  if (r.status >= 300) console.log('  !', method, path, r.status, JSON.stringify(b)?.slice(0, 300));
  return b;
};
const s3url = (u: string) => u.replace(/^https:\/\/(127\.0\.0\.1|localhost)([:/])/, 'http://$1$2');
const PW = 'E2e-Local-2026';
const BROKEN = 'Không mở được PDF để đóng dấu (file hỏng hoặc có mật khẩu)';
const stamp = Date.now().toString(36).slice(-5);
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const dep = await json(admin, 'POST', '/api/org/departments', { name: `Phòng Thử ${stamp}`, code: `PT${stamp}`, parentId: null, headId: null, description: null });
const depId = dep.id ?? dep;
const mk = async (n: number, name: string, departmentId: string | null) => {
  const user = `e2e.tai.${n}.${stamp}`;
  const emp = (await json(admin, 'POST', '/api/org/employees', { code: `T${n}${stamp}`, fullName: name, email: `${user}@e2e.test`, phone: null, dateOfBirth: null,
    departmentId, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null })).employee;
  const acc = await json(admin, 'POST', `/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee'], userName: user });
  await json(await login(user, acc.tempPassword), 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { emp, user, cookie: await login(user, PW) };
};
const A = await mk(1, 'Người Tải Hàng Loạt', depId);
const B = await mk(2, 'Người Chỉ Đọc', null);
const P = await json(admin, 'POST', '/api/projects', { code: `tai-${stamp}`, name: 'Dự án đã đóng', kind: 'Internal', startOn: today, memberIds: [A.emp.id, B.emp.id], sequential: false });
const pid = P.id ?? P;

const enc = (s: string) => new TextEncoder().encode(s);
const pdfBytes = () => {
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>'];
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const x = out.length;
  out += `xref\n0 4\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 4/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`;
  return enc(out);
};
const create = async (name: string, bytes: Uint8Array, space: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
  const t = await json(A.cookie, 'POST', '/api/documents/uploads', { fileName: name, size: bytes.length });
  await fetch(s3url(t.url), { method: 'PUT', headers: { 'Content-Type': t.contentType }, body: bytes });
  return (await json(A.cookie, 'POST', '/api/documents/assets', { ticketId: t.ticketId, ...space, ...extra })).asset;
};
const dept = { spaceKind: 'Department', spaceId: depId };
const folder = await json(A.cookie, 'POST', '/api/documents/folders', { ...dept, parentId: null, name: 'Thư mục con' });
await create('trong-thu-muc.txt', enc('x'), dept, { folderId: folder.id });
for (let i = 1; i <= 22; i++) await create(`thuong-${String(i).padStart(2, '0')}.txt`, enc(`nội dung ${i}`), dept);
await create('mat-hop-le.pdf', pdfBytes(), dept, { classification: 'Confidential' });
await create('hong-giua-chung.pdf', enc('%PDF-1.4\nrac khong doc duoc\n%%EOF\n'), dept, { classification: 'Confidential' });
await create('cuoi-cung.txt', enc('cuối'), dept);
const proj = { spaceKind: 'Project', spaceId: pid };
await create('du-an-1.txt', enc('một'), proj);
await create('du-an-2.txt', enc('hai'), proj);
const cur = await json(admin, 'GET', `/api/projects/${pid}`);
const pr = cur.project ?? cur;
await json(admin, 'POST', `/api/projects/${pid}/members`, { employeeIds: [A.emp.id], role: 'Manager' });
await json(admin, 'PUT', `/api/projects/${pid}`, { ...pr, status: 'Closed' });

const dl = join(HERE, 'dl');
const files = () => existsSync(dl) ? readdirSync(dl).filter((f) => !f.endsWith('.crdownload') && f !== 'downloads.htm').sort() : [];
const reset = () => { mkdirSync(dl, { recursive: true }); for (const f of readdirSync(dl)) if (f !== 'downloads.htm') rmSync(join(dl, f), { force: true }); };
const b = await launch(Number(process.env.CDP_PORT ?? 0), mkdtempSync(join(tmpdir(), 'oh-ui345-')), 1440, 900, ['--disable-features=IsolateOrigins,site-per-process', '--disable-site-isolation-trials', '--disable-component-update', '--disable-background-networking']);
const CORS = [{ name: 'Access-Control-Allow-Origin', value: '*' }];
const requested: string[] = [];
let listGate: Promise<void> | null = null;
b.on('Fetch.requestPaused', async (p: any) => {
  if (p.request.url.includes('/api/documents/assets?')) {
    await listGate;
    return b.send('Fetch.continueRequest', { requestId: p.requestId });
  }
  const res = await fetch(s3url(p.request.url));
  const data = Buffer.from(await res.arrayBuffer());
  const out = [...CORS, ...[...res.headers].filter(([k]) => /^content-(type|disposition)$/i.test(k)).map(([name, value]) => ({ name, value }))];
  return b.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: res.status, responseHeaders: out, body: data.toString('base64') });
});
b.on('Network.requestWillBeSent', (p: any) => requested.push(p.request.url));
await b.send('Network.enable');
await b.send('Fetch.enable', { patterns: [{ urlPattern: 'https://127.0.0.1*' }, { urlPattern: 'https://localhost*' }, { urlPattern: '*/api/documents/assets\\?*' }] });
reset();
await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });

const wait = async (expr: string, n = 80) => { for (let i = 0; i < n; i++) { if (await b.evalJs(expr)) return true; await b.sleep(250); } return false; };
const rowNames = `[...document.querySelectorAll('[data-testid=asset-row]')].map(r => r.querySelector('.font-medium').textContent)`;
const boxes = `[...document.querySelectorAll('[data-testid=asset-row] [role=checkbox]')]`;
const head = `document.querySelector('[aria-label="Chọn tất cả file trên trang"]')`;
const headState = () => b.evalJs(`${head}?.getAttribute('data-state')`);
const bar = () => b.evalJs(`document.querySelector('[data-testid=bulk-download]')?.innerText ?? null`);
const pick = (title: string) => b.evalJs(`document.querySelector('[aria-label="Chọn ${title}"]').click()`);
const clickText = (t: string, scope = 'document') => b.evalJs(`(() => { const x = [...${scope}.querySelectorAll('button')].find(e => e.textContent.trim() === ${JSON.stringify(t)}); x?.click(); return !!x; })()`);
const theme = async (dark: boolean) => {
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
  await b.evalJs(`document.documentElement.classList.toggle('dark', ${dark})`);
  await b.sleep(400);
};
const waitDownload = async (n: number) => { for (let i = 0; i < 80 && files().length < n; i++) await b.sleep(250); return files(); };
const finished = () => wait(`document.querySelector('[data-testid=bulk-download-status]')?.textContent.includes('Đã gửi')`, 160);
const start = () => b.evalJs(`document.querySelector('[data-testid=bulk-download-start]').click()`);

try {
  ok('đăng nhập web', (await b.login(A.user, PW)) === 200);
  await b.go(`${BASE}/documents`, 2000);
  ok('bảng kho phòng có hàng', await wait(`${boxes}.length > 0`));
  await theme(false);
  const page1 = await b.evalJs(rowNames) as string[];
  ok('chưa chọn → không có thanh chọn', (await bar()) === null);
  await pick(page1[0]);
  await b.sleep(200);
  ok('chọn 1 → "Đã chọn 1", ô đầu bảng một phần, không mở chi tiết', (await bar())?.includes('Đã chọn 1') && (await headState()) === 'indeterminate' && !(await b.evalJs(`!!document.querySelector('[data-testid=asset-sheet]')`)), [await bar(), await headState()]);
  await b.shot(join(SHOTS, '1-chon-mot-phan.png'));
  await b.evalJs(`${boxes}[1].closest('td').click()`);
  await b.sleep(400);
  ok('bấm vùng quanh ô tích không mở chi tiết', !(await b.evalJs(`!!document.querySelector('[data-testid=asset-sheet]')`)));
  await b.evalJs(`${head}.click()`);
  await b.sleep(200);
  ok('chọn tất cả → đủ cả trang', (await bar())?.includes(`Đã chọn ${page1.length}`) && (await headState()) === 'checked', [await bar(), page1.length]);
  await b.evalJs(`${head}.click()`);
  await b.sleep(200);
  ok('bấm lại → bỏ hết', (await bar()) === null && (await headState()) === 'unchecked');
  await pick(page1[0]);
  await clickText('Bỏ chọn');
  await b.sleep(200);
  ok('nút Bỏ chọn', (await bar()) === null);

  let release = () => {};
  listGate = new Promise<void>((r) => (release = r));
  await pick(page1[0]);
  ok('có nút sang trang sau', await b.evalJs(`(() => { const x = [...document.querySelectorAll('[aria-label]')].find(e => /trang (sau|kế|tiếp)/i.test(e.getAttribute('aria-label'))); x?.click(); return !!x; })()`));
  await b.sleep(500);
  const stale = await b.evalJs(`({ first: ${rowNames}[0], rows: ${boxes}.every(x => x.disabled), head: ${head}.disabled })`) as { first: string; rows: boolean; head: boolean };
  await b.evalJs(`${head}.click(); ${boxes}[0].click()`);
  await b.sleep(200);
  ok('đang chờ trang mới: hàng của trang cũ không chọn / tải được', stale.first === page1[0] && stale.rows && stale.head && (await bar()) === null, [stale, await bar()]);
  await b.shot(join(SHOTS, '7-cho-trang-moi.png'));
  release();
  listGate = null;
  ok('sang trang 2 → bỏ chọn', (await wait(`!document.querySelector('[data-testid=bulk-download]') && ${rowNames}[0] !== ${JSON.stringify(page1[0])} && ${boxes}.every(x => !x.disabled)`)));
  await b.evalJs(`(() => { const x = [...document.querySelectorAll('[aria-label]')].find(e => /trang trước/i.test(e.getAttribute('aria-label'))); x?.click(); })()`);
  ok('quay lại trang 1 → vẫn không chọn', await wait(`${rowNames}[0] === ${JSON.stringify(page1[0])} && !document.querySelector('[data-testid=bulk-download]')`));

  const type = (v: string) => b.evalJs(`(() => { const i = document.querySelector('[aria-label="Tìm tài liệu"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await pick(page1[0]);
  await type('thuong-0');
  ok('đổi từ khoá → bỏ chọn', await wait(`!document.querySelector('[data-testid=bulk-download]')`));
  await type('');
  await b.sleep(1200);
  await pick(page1[0]);
  await clickText('Thư mục con1', 'document.querySelector("section")');
  ok('đổi thư mục → bỏ chọn', await wait(`!document.querySelector('[data-testid=bulk-download]') && ${rowNames}.join() === 'trong-thu-muc'`), await b.evalJs(rowNames));
  await b.go(`${BASE}/documents`, 2000);
  await wait(`${boxes}.length > 0`);

  reset();
  await pick('mat-hop-le'); await pick('hong-giua-chung'); await pick('cuoi-cung');
  await b.sleep(200);
  const mark = requested.length;
  await start();
  ok('báo tiến độ khi đang tải', await wait(`/Đang tải \\d\\/3/.test(document.querySelector('[data-testid=bulk-download-status]')?.textContent ?? '')`, 20), await bar());
  ok('tải xong', await finished(), await bar());
  const got = await waitDownload(2);
  ok('file lỗi ghi tên + lý do, 2 file còn lại vẫn tải về đĩa', got.includes('mat-hop-le.pdf') && got.includes('cuoi-cung.txt') && got.length === 2
    && (await bar() ?? '').includes(`hong-giua-chung.pdf: ${BROKEN}`), [got, await bar()]);
  ok('PDF Mật đi qua protected-file (đóng dấu)', requested.slice(mark).some((u) => u.includes('/protected-file')));
  ok('không điều hướng khỏi trang', (await b.evalJs('location.pathname')) === '/documents');
  await b.shot(join(SHOTS, '2-mot-file-loi-sang.png'));
  await theme(true);
  await b.shot(join(SHOTS, '3-mot-file-loi-toi.png'));
  await theme(false);

  await clickText('Bỏ chọn');
  await b.evalJs(`document.querySelector('[aria-label="Đóng kết quả tải"]').click()`);
  await b.sleep(200);
  ok('đóng kết quả → thanh biến mất', (await bar()) === null);
  reset();
  const names = (await b.evalJs(rowNames) as string[]).filter((n) => n.startsWith('thuong-'));
  await b.evalJs(`${head}.click()`);
  await b.sleep(200);
  const total = await b.evalJs(`${boxes}.length`) as number;
  await start();
  ok('cả trang: chạy xong', await finished(), await bar());
  const all = await waitDownload(total - 1);
  ok(`cả trang ${total} file: ${total - 1} file về đĩa (1 file hỏng)`, all.length === total - 1 && names.every((n) => all.includes(`${n}.txt`)), [all.length, total]);
  ok('nội dung file tải đúng', readFileSync(join(dl, `${names[0]}.txt`), 'utf8') === `nội dung ${Number(names[0].slice(-2))}`);
  const log = await json(admin, 'GET', `/api/documents/assets/${(await json(admin, 'GET', `/api/documents/assets?spaceKind=Department&spaceId=${depId}&search=${names[0]}&page=1&pageSize=5`)).items[0].id}/access-log?page=1&pageSize=20`);
  ok('nhật ký tải ghi từng file', log.items?.filter((l: any) => l.action === 'Download').length === 1, log);

  const idOf = async (title: string) => (await json(admin, 'GET', `/api/documents/assets?spaceKind=Department&spaceId=${depId}&search=${title}&page=1&pageSize=5`)).items[0].id as string;
  const broken = await idOf('hong-giua-chung');
  const good = await idOf('mat-hop-le');
  const logOf = async (id: string) => (await json(admin, 'GET', `/api/documents/assets/${id}/access-log?page=1&pageSize=50`)).items as { action: string }[];
  const direct = await fetch(`${API}/api/documents/assets/${broken}/protected-file?download=true`, { headers: { cookie: admin } });
  const problem = await direct.json() as { detail?: string };
  ok('API: PDF Mật hỏng → 422 kèm câu tiếng Việt', direct.status === 422 && problem.detail === BROKEN, [direct.status, problem]);
  ok('PDF hỏng không có nhật ký xem / tải', (await logOf(broken)).length === 0, await logOf(broken));

  const open = async (id: string) => { await b.go(`${BASE}/documents?asset=${id}`, 2000); await wait(`!!document.querySelector('[data-testid=asset-download]')`); };
  for (const dark of [false, true]) {
    await open(broken);
    await theme(dark);
    ok(`xem trước PDF hỏng (${dark ? 'tối' : 'sáng'}): câu tiếng Việt, không iframe, không phải bấm hiện nội dung`, (await wait(`document.querySelector('[data-testid=doc-preview-error]')?.textContent === ${JSON.stringify(BROKEN)}`))
      && !(await b.evalJs(`!!document.querySelector('[data-testid=asset-sheet] iframe, [data-testid=doc-veil]')`)));
    await b.evalJs(`document.querySelector('[data-testid=asset-download]').click()`);
    ok(`tải một file hỏng (${dark ? 'tối' : 'sáng'}): hiện thông báo, không rời trang`, (await wait(`[...document.querySelectorAll('[data-sonner-toast]')].some(t => t.textContent.includes(${JSON.stringify(BROKEN)}))`))
      && (await b.evalJs('location.pathname')) === '/documents');
    await b.sleep(600);
    await b.shot(join(SHOTS, `8-pdf-hong-${dark ? 'toi' : 'sang'}.png`));
  }
  await theme(false);
  reset();
  const before = (await logOf(good)).length;
  await open(good);
  ok('xem trước PDF hợp lệ: iframe blob, nằm sau lớp làm mờ', await wait(`document.querySelector('[data-testid=doc-veil-content] iframe')?.src.startsWith('blob:')`));
  await b.evalJs(`document.querySelector('[data-testid=doc-veil-show]').click()`);
  await b.sleep(1500);
  await b.shot(join(SHOTS, '9-pdf-hop-le.png'));
  ok('một lần mở = một lượt xem', (await logOf(good)).length === before + 1, [before, await logOf(good)]);
  await b.evalJs(`document.querySelector('[data-testid=asset-download]').click()`);
  ok('tải một file Mật hợp lệ về đĩa', (await waitDownload(1)).join() === 'mat-hop-le.pdf', files());
  ok('PDF hỏng vẫn không có nhật ký sau khi xem / tải trên web', (await logOf(broken)).length === 0);

  for (const dark of [false, true]) {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 780, deviceScaleFactor: 2, mobile: true });
    await b.go(`${BASE}/documents`, 2500);
    await wait(`${boxes}.length > 0`);
    await theme(dark);
    await pick((await b.evalJs(rowNames) as string[])[0]);
    await b.evalJs(`document.querySelector('[data-testid=bulk-download]').scrollIntoView()`);
    await b.sleep(400);
    ok(`375px ${dark ? 'tối' : 'sáng'}: không cuộn ngang trang`, await b.evalJs(`[...document.querySelectorAll('[data-testid=bulk-download], [data-testid=bulk-download] button, section, [data-slot=table-container]')].every(e => e.getBoundingClientRect().right <= 375)`));
    await b.shot(join(SHOTS, `4-375-${dark ? 'toi' : 'sang'}.png`));
  }
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  ok('đăng nhập tài khoản chỉ đọc', (await b.login(B.user, PW)) === 200);
  await b.go(`${BASE}/documents`, 2500);
  await theme(false);
  await b.evalJs(`document.querySelector('#doc-space').click()`);
  await b.sleep(600);
  const at = await b.evalJs(`(() => { const e = [...document.querySelectorAll('body *')].find(x => x.children.length === 0 && x.textContent.startsWith('Dự án · Dự án đã đóng')); const r = e.getBoundingClientRect(); return { x: r.x + 20, y: r.y + r.height / 2 }; })()`) as { x: number; y: number };
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  await b.sleep(2500);
  ok('kho dự án đóng: chỉ đọc, có ô tích', (await wait(`document.body.textContent.includes('kho chỉ đọc') && ${boxes}.length === 2`)), await b.evalJs(rowNames));
  reset();
  await b.evalJs(`${head}.click()`);
  await b.sleep(200);
  await start();
  await finished();
  ok('chỉ đọc vẫn tải được 2 file', (await waitDownload(2)).join() === 'du-an-1.txt,du-an-2.txt', [files(), await bar()]);
  await b.shot(join(SHOTS, '5-chi-doc.png'));

  for (const width of [1440, 375]) {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height: width > 500 ? 900 : 780, deviceScaleFactor: 1, mobile: false });
    await b.login(A.user, PW);
    await b.go(`${BASE}/office`, 9000);
    await theme(false);
    ok(`3D ${width}: mở hộp thoại Tài liệu`, await wait(`!!document.querySelector('[data-testid=office-docs-open]')`, 120));
    await b.evalJs(`document.querySelector('[data-testid=office-docs-open]').click()`);
    ok(`3D ${width}: có ô tích`, await wait(`!!document.querySelector('[data-testid=office-docs] [role=checkbox][aria-label^="Chọn "]')`));
    await b.sleep(2000);
    ok(`3D ${width}: chọn được file`, await wait(`(() => { if (document.querySelector('[data-testid=bulk-download]')) return true; document.querySelector('[data-testid=office-docs] [data-testid=asset-row] [role=checkbox]:not([disabled])')?.click(); return false; })()`));
    await b.evalJs(`document.querySelector('[data-testid=bulk-download]').scrollIntoView({ block: 'center' })`);
    await b.sleep(500);
    const fit = await b.evalJs(`(() => { const d = document.querySelector('[data-testid=office-docs]').getBoundingClientRect(); const x = document.querySelector('[data-testid=bulk-download]').getBoundingClientRect(); return x.left >= d.left && x.right <= d.right; })()`);
    ok(`3D ${width}: thanh chọn nằm trong hộp thoại`, fit === true);
    await b.shot(join(SHOTS, `6-3d-${width}.png`));
    if (width > 500) {
      reset();
      await start();
      await finished();
      ok('3D: tải được', (await waitDownload(1)).length === 1, [files(), await bar()]);
    }
  }
  const errs = b.errors.filter((e) => !/negotiation|start the connection|Failed to load resource/i.test(e));
  ok('không lỗi console ngoài dự kiến', errs.length === 0, errs.slice(0, 3));
} finally {
  b.close();
}
console.log(`Ảnh chụp: ${SHOTS}`);
console.log(`\n${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
