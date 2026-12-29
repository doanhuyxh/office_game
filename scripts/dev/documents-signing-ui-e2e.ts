// E2E TEST-346 (API + Chrome headless): Kho tài liệu nhận .jks / .keystore / .properties (tự Mật, chat / bình luận / bảng tin / token AI không nhận),
// xem trước file chữ qua /assets/{id}/text, khung xem trước tài liệu Mật bị làm mờ tới khi bấm "Hiện nội dung". Dữ liệu file đều là giả.
// CHỈ DB tạm + S3 tạm (RustFS): dựng Api như đầu agent-image-exchange-e2e.ts, rồi Vite (trong frontend/): VITE_API_TARGET=<API_URL> bunx vite --port 5182
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5192 BASE_URL=http://localhost:5182 ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/documents-signing-ui-e2e.ts
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5192';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const SHOTS = process.env.SHOTS_DIR;
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 500) : ''}`);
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
      return await x.json().catch(() => null) as any;
    };
    const s = await post('/api/auth/2fa/setup', {});
    await post('/api/auth/2fa/enable', { code: totp(s.sharedKey) });
    keys[user] = s.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
  }
  return cookie;
};
const call = async (auth: Record<string, string>, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { ...auth, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
const json = (cookie: string, method: string, path: string, body?: unknown) => call({ cookie }, method, path, body);
const s3url = (u: string) => u.replace(/^https:\/\/(127\.0\.0\.1|localhost)([:/])/, 'http://$1$2');
const PW = 'E2e-Local-2026';
const stamp = Date.now().toString(36).slice(-5);
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const mkEmp = async (n: number, name: string) => {
  const user = `e2e.ky.${n}.${stamp}`;
  const emp = (await json(admin, 'POST', '/api/org/employees', { code: `K${n}${stamp}`, fullName: name, email: `${user}@e2e.test`, phone: null, dateOfBirth: null,
    departmentId: null, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null })).body.employee;
  const acc = (await json(admin, 'POST', `/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
  await json(await login(user, acc.tempPassword), 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { emp, user, cookie: await login(user, PW) };
};
const A = await mkEmp(1, 'Người Tải Khoá');
const B = await mkEmp(2, 'Thành Viên Khác');
const P = (await json(admin, 'POST', '/api/projects', { code: `ky-${stamp}`, name: 'App di động', kind: 'Internal', startOn: today, memberIds: [A.emp.id, B.emp.id], sequential: false })).body;
const pid = typeof P === 'string' ? P : P.id;
ok('2 thành viên + dự án', !!pid && !!A.cookie && !!B.cookie, P);
const space = { spaceKind: 'Project', spaceId: pid };
const enc = (s: string) => new TextEncoder().encode(s);
const ticket = async (auth: Record<string, string>, name: string, bytes: Uint8Array) => {
  const t = await call(auth, 'POST', '/api/documents/uploads', { fileName: name, size: bytes.length });
  if (t.status !== 200) throw new Error(`Không xin được vé ${name}: ${JSON.stringify(t.body)}`);
  const put = await fetch(s3url(t.body.url), { method: 'PUT', headers: { 'Content-Type': t.body.contentType }, body: bytes });
  if (!put.ok) throw new Error('PUT S3 lỗi ' + put.status);
  return t.body.ticketId as string;
};
const create = async (name: string, bytes: Uint8Array, extra: Record<string, unknown> = {}) =>
  json(A.cookie, 'POST', '/api/documents/assets', { ticketId: await ticket({ cookie: A.cookie }, name, bytes), ...space, ...extra });

const props = 'storePassword=mat-khau-gia-e2e\nkeyPassword=mat-khau-gia-e2e\nkeyAlias=upload\nstoreFile=softnight-upload.jks\n';
const pr = await create('key.properties', enc(props), { classification: 'Internal' });
ok('tải key.properties (gửi Nội bộ) → tự đặt Mật, loại Văn bản', pr.status === 200 && pr.body.asset.classification === 'Confidential' && pr.body.asset.kind === 'Document', pr.body);
const jksBytes = new Uint8Array([0x30, 0x82, 0x0a, 0x01, 1, 2, 3, 4]);
const jk = await create('softnight-upload.jks', jksBytes);
const ks = await create('debug.keystore', jksBytes, { classification: 'Restricted' });
ok('.jks (nội dung PKCS12) + .keystore → nhận, tự đặt Mật', jk.status === 200 && jk.body.asset.classification === 'Confidential'
  && ks.status === 200 && ks.body.asset.classification === 'Confidential', [jk.body, ks.body]);
const prId = pr.body.asset.id as string, jkId = jk.body.asset.id as string;

const listB = (await json(B.cookie, 'GET', `/api/documents/assets?spaceKind=Project&spaceId=${pid}`)).body?.items ?? [];
ok('thành viên khác không thấy trong danh sách', listB.length === 0, listB);
const hidden = await Promise.all(['', '/file', '/text'].map(async (s) => (await json(B.cookie, 'GET', `/api/documents/assets/${prId}${s}`)).status));
ok('thành viên khác: chi tiết / file / text → 404', hidden.every((s) => s === 404), hidden);
ok('admin thấy', (await json(admin, 'GET', `/api/documents/assets/${prId}`)).status === 200);

const link = (await json(A.cookie, 'GET', `/api/documents/assets/${prId}/file`)).body;
ok('key.properties: link xem là /text trên Api, inline', link.inline === true && link.url === `/api/documents/assets/${prId}/text?version=1`, link);
const txt = await fetch(API + link.url, { headers: { cookie: A.cookie } });
ok('/text trả đúng chữ, text/plain, no-store, nosniff', txt.status === 200 && (await txt.text()) === props && (txt.headers.get('content-type') ?? '').startsWith('text/plain')
  && (txt.headers.get('cache-control') ?? '').includes('no-store') && txt.headers.get('x-content-type-options') === 'nosniff');
const jl = (await json(A.cookie, 'GET', `/api/documents/assets/${jkId}/file`)).body;
ok('.jks: không xem trước (inline = false), link tải attachment', jl.inline === false && ((await fetch(s3url(jl.url))).headers.get('content-disposition') ?? '').startsWith('attachment'), jl);
ok('.jks: /text → 404', (await json(A.cookie, 'GET', `/api/documents/assets/${jkId}/text`)).status === 404);
const big = await create('lon.log', new Uint8Array(2 * 1024 * 1024 + 1).fill(97));
const bl = (await json(A.cookie, 'GET', `/api/documents/assets/${big.body.asset.id}/file`)).body;
ok('file chữ > 2 MB: không xem trước, /text → 413', bl.inline === false && (await json(A.cookie, 'GET', `/api/documents/assets/${big.body.asset.id}/text`)).status === 413, bl);

const tok = (await json(A.cookie, 'POST', '/api/auth/access-tokens', { name: 'e2e-ky', expiresInDays: 30 })).body?.token;
const ai = { authorization: `Bearer ${tok}` };
for (const name of ['a.jks', 'a.keystore', 'key.properties']) {
  const r = await call(ai, 'POST', '/api/documents/uploads', { fileName: name, size: 10 });
  ok(`token AI xin tải ${name} → 400`, r.status === 400 && !!r.body?.errors?.fileName, r);
}
const stolen = await call(ai, 'POST', '/api/documents/assets', { ticketId: await ticket({ cookie: A.cookie }, 'web.properties', enc('a=1')), ...space });
ok('token AI dùng vé web của .properties → 403', stolen.status === 403, stolen);
ok('token AI: /text → 403', (await call(ai, 'GET', `/api/documents/assets/${prId}/text`)).status === 403);

const chat = await json(A.cookie, 'POST', '/api/chat/uploads', { conversationId: 'office', fileName: 'app.jks', size: 10 });
ok('chat: .jks vẫn bị từ chối', chat.status === 400 && !!chat.body?.errors?.fileName, chat);
const T = (await json(admin, 'POST', `/api/projects/${pid}/tasks`, { title: 'Việc', assigneeEmployeeId: A.emp.id })).body;
const cm = await json(A.cookie, 'POST', `/api/projects/tasks/${typeof T === 'string' ? T : T.id}/uploads`, { fileName: 'key.properties', size: 10 });
ok('bình luận việc: .properties vẫn bị từ chối', cm.status === 400 && !!cm.body?.errors?.fileName, cm);
const news = await json(A.cookie, 'POST', '/api/news/uploads', { fileName: 'app.keystore', size: 10, forComment: false });
ok('bảng tin: .keystore vẫn bị từ chối', news.status === 400, news);

const plain = await create('ghi-chu.txt', enc('ghi chú nội bộ'));
ok('đối chứng .txt: Nội bộ', plain.body.asset.classification === 'Internal');
const v2 = await json(A.cookie, 'POST', `/api/documents/assets/${plain.body.asset.id}/versions`, { ticketId: await ticket({ cookie: A.cookie }, 'key.properties', enc(props)) });
ok('thay phiên bản bằng key.properties → nâng lên Mật', v2.status === 200 && v2.body.asset.classification === 'Confidential' && v2.body.asset.currentVersion === 2, v2.body);

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const im = await create('anh-mat.png', png, { classification: 'Confidential' });
const rs = await create('han-che.txt', enc('nội dung hạn chế'), { classification: 'Restricted' });
const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>'];
let doc = '%PDF-1.4\n';
const at = objs.map((o, i) => { const p = doc.length; doc += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
doc += `xref\n0 4\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 4/Root 1 0 R>>\nstartxref\n${doc.length}\n%%EOF\n`;
const pdf = await create('hop-dong-mat.pdf', enc(doc), { classification: 'Confidential' });

const b = await launch(9366, mkdtempSync(join(tmpdir(), 'oh-ui346-')));
const CORS = [{ name: 'Access-Control-Allow-Origin', value: '*' }];
// RustFS chạy http, AWS SDK luôn ký link https → CDP Fetch chặn, Node tải thay bằng http
b.on('Fetch.requestPaused', async (p: any) => {
  const res = await fetch(s3url(p.request.url));
  const data = Buffer.from(await res.arrayBuffer());
  const out = [...CORS, ...[...res.headers].filter(([k]) => /^content-(type|disposition)$/i.test(k)).map(([name, value]) => ({ name, value }))];
  return b.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: res.status, responseHeaders: out, body: data.toString('base64') });
});
await b.send('Fetch.enable', { patterns: [{ urlPattern: 'https://127.0.0.1*' }, { urlPattern: 'https://localhost*' }] });
const wait = async (expr: string) => {
  for (let i = 0; i < 40; i++) { if (await b.evalJs(expr)) return true; await b.sleep(250); }
  return false;
};
const open = async (id: string, ready: string) => { await b.go(`${BASE}/documents?asset=${id}`, 1500); return wait(ready); };
const blur = `(() => { const c = document.querySelector('[data-testid=doc-veil-content]'); return c ? { blur: getComputedStyle(c).filter, inert: c.inert } : null; })()`;
try {
  ok('đăng nhập web', (await b.login(A.user, PW)) === 200);
  ok('mở key.properties có chữ xem trước', await open(prId, `document.querySelector('[data-testid=doc-text-preview]')?.textContent.includes('keyAlias=upload')`));
  let s = await b.evalJs(blur);
  ok('tài liệu Mật: nội dung bị làm mờ + không tương tác được', s?.blur?.startsWith('blur(') && s.inert === true, s);
  if (SHOTS) await b.shot(`${SHOTS}/346-mat-mo.png`);
  await b.evalJs(`document.querySelector('[data-testid=doc-veil-show]').click()`);
  await b.sleep(400);
  s = await b.evalJs(blur);
  ok('bấm "Hiện nội dung" → hết mờ, nút biến mất', s?.blur === 'none' && s.inert === false && !(await b.evalJs(`!!document.querySelector('[data-testid=doc-veil-show]')`)), s);
  if (SHOTS) await b.shot(`${SHOTS}/346-mat-hien.png`);
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  ok('Esc đóng khung', await wait(`!document.querySelector('[data-testid=asset-sheet]')`));
  await b.evalJs(`history.pushState({}, '', '/documents?asset=${prId}'); dispatchEvent(new PopStateEvent('popstate'))`);
  ok('đóng rồi mở lại (không tải lại trang) → mờ như cũ', (await wait(`!!document.querySelector('[data-testid=doc-veil-show]')`)) && (await b.evalJs(blur))?.blur.startsWith('blur('));
  ok('PDF Mật (bản đóng dấu trong iframe) cũng bị làm mờ', (await open(pdf.body.asset.id, `!!document.querySelector('[data-testid=doc-veil-content] iframe')`)) && (await b.evalJs(blur)).blur.startsWith('blur('));
  await b.sleep(1500);
  if (SHOTS) await b.shot(`${SHOTS}/346-pdf-mo.png`);
  ok('.jks: chỉ báo không xem trước + nút Tải về', await open(jkId, `document.querySelector('[data-testid=asset-sheet]')?.textContent.includes('không xem trước được')`)
    && !(await b.evalJs(`!!document.querySelector('[data-testid=doc-veil]')`)));
  if (SHOTS) await b.shot(`${SHOTS}/346-jks.png`);
  ok('ảnh Mật cũng bị làm mờ', await open(im.body.asset.id, `(() => { const i = document.querySelector('[data-testid=doc-veil-content] img'); return !!i && i.complete && i.naturalWidth > 0; })()`)
    && (await b.evalJs(blur)).blur.startsWith('blur('));
  ok('tài liệu Hạn chế: hiện rõ', await open(rs.body.asset.id, `document.querySelector('[data-testid=doc-text-preview]')?.textContent.includes('hạn chế')`)
    && !(await b.evalJs(`!!document.querySelector('[data-testid=doc-veil]')`)));
  const errs = b.errors.filter((e) => !/negotiation|start the connection/i.test(e));
  ok('không lỗi console (ngoài kết nối Realtime)', errs.length === 0, errs);
} finally {
  b.close();
}
console.log(`\n${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
