// E2E TEST-277: biên bản / ảnh nghiệm thu mốc — vé tải lên POST /milestones/{mid}/uploads (presigned PUT, khoá S3 projects/{dự án}/milestones/{mốc}/…),
// nghiệm thu kèm uploadIds, gắn thêm sau khi đã nghiệm thu (POST /milestones/{mid}/attachments), MilestoneDto.attachments (link presigned),
// GET /milestone-attachments/{id}(/preview), DELETE /milestone-attachments/{id}; giới hạn 10 tệp / mốc + cỡ như bình luận; thành viên 403, người ngoài 404,
// dự án đóng 409 (vẫn xem được); xoá mốc → xoá file S3. Có BASE_URL → Chrome: nghiệm thu kèm 1 PDF + 1 ảnh, thấy dưới mốc; thành viên không thấy nút thêm / xoá.
// TẠO DỮ LIỆU THẬT → CHỈ DB tạm + S3 tạm (RustFS trong docker):
//   docker run -d --name e2e277-pg -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -e POSTGRES_DB=e2e -p 127.0.0.1:15477:5432 postgres:17-alpine
//   docker run -d --name e2e277-s3 -p 127.0.0.1:19477:9000 -e RUSTFS_ACCESS_KEY=e2eaccess -e RUSTFS_SECRET_KEY=e2esecret123 rustfs/rustfs
//   curl --aws-sigv4 "aws:amz:us-east-1:s3" --user e2eaccess:e2esecret123 -X PUT http://127.0.0.1:19477/e2e-files   (tạo bucket)
//   (UI) bucket bật CORS cho PUT / GET từ trình duyệt: cùng lệnh curl, -X PUT -H "Content-MD5: <md5 base64 của file>" --data-binary @cors.xml "…/e2e-files?cors"
//        cors.xml = <CORSConfiguration><CORSRule><AllowedOrigin>*</AllowedOrigin><AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod><AllowedHeader>*</AllowedHeader></CORSRule></CORSConfiguration>
//   Api (từ backend/): như đầu scripts/dev/task-comment-files-e2e.ts, cổng 5277, DB cổng 15477, S3__ServiceUrl=http://127.0.0.1:19477
//   (UI) Vite: cd frontend && VITE_API_TARGET=http://localhost:5277 bunx vite --port 5177
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5277 ADMIN_LOGIN=… ADMIN_PASSWORD=… [BASE_URL=http://localhost:5177 SHOT_DIR=/tmp] bun scripts/dev/milestone-files-e2e.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { deflateSync } from 'node:zlib';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5277';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(API)) throw new Error('API_URL phải là Api tạm trên máy');
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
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
type Res = { status: number; body: any };
const call = async (headers: Record<string, string>, method: string, path: string, body?: unknown): Promise<Res> => {
  const r = await fetch(API + path, { method, headers: { ...headers, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
const json = (cookie: string, method: string, path: string, body?: unknown) => call({ cookie }, method, path, body);

// ---------- Tệp thử: PNG tự sinh + PDF nhỏ ----------
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Uint8Array) => {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length); out.set(new TextEncoder().encode(type), 4); out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
};
const png = (w: number, h: number) => {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * (w * 4 + 1) + 1 + x * 4;
    raw[i] = x < w / 2 ? 40 : 230; raw[i + 1] = 150; raw[i + 2] = y < h / 2 ? 90 : 200; raw[i + 3] = 255;
  }
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
  v.setUint32(0, w); v.setUint32(4, h); ihdr.set([8, 6, 0, 0, 0], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())];
  return new Uint8Array(parts.flatMap((p) => [...p]));
};
const IMG = png(800, 500);
/** SDK S3 luôn ký link https — S3 tạm chạy http trên máy → đổi giao thức cho link trỏ localhost (như task-comment-files-e2e.ts). */
const s3url = (u: string) => u.replace(/^https:\/\/(127\.0\.0\.1|localhost)([:/])/, 'http://$1$2');
const PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

const PW = 'E2e-Local-2026';
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const stamp = Date.now().toString(36).slice(-5);
const vnToday = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

// ---------- Chuẩn bị: PM (quản lý dự án), Mem (thành viên), Out (ngoài dự án); dự án nội bộ P ----------
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `NV tệp mốc ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Tệp mốc ${stamp}`, code: `MF${stamp}` })).body;
let seq = 1;
const mkEmp = async (name: string, user: string, roles: string[]) => {
  const e = (await json(admin, 'POST', '/api/org/employees', { code: `MF${seq++}${stamp}`.slice(0, 20), fullName: name, email: `${user}@e2e.test`, phone: null,
    dateOfBirth: null, departmentId: dept, positionId: pos.id ?? pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
  const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { e, user, cookie: await login(user, PW) };
};
const PM = await mkEmp('Quản Lý Tệp', `e2e.mf.pm.${stamp}`, ['employee', 'manager']);
const Mem = await mkEmp('Thành Viên Tệp', `e2e.mf.mem.${stamp}`, ['employee']);
const Out = await mkEmp('Người Ngoài Tệp', `e2e.mf.out.${stamp}`, ['employee']);
ok('3 nhân viên đăng nhập', !!PM.cookie && !!Mem.cookie && !!Out.cookie);
const CODE = `MF${stamp}`.toUpperCase();
const base = { code: CODE, name: `Tệp mốc ${stamp}`, kind: 'Internal', sequential: false };
const pr = await json(PM.cookie, 'POST', '/api/projects', { ...base, memberIds: [Mem.e.id] });
const P = (pr.body?.id ?? pr.body) as string;
ok('Tạo dự án', !!P, pr);
const mkMs = async (title: string) => (await json(PM.cookie, 'POST', `/api/projects/${P}/milestones`, { title })).body as string;
const detail = async (cookie = PM.cookie) => {
  let r = await json(cookie, 'GET', `/api/projects/${P}`);
  if (r.status === 401 && cookie === PM.cookie) { PM.cookie = await login(PM.user, PW); r = await json(PM.cookie, 'GET', `/api/projects/${P}`); }
  return r;
};
const ms = async (mid: string, cookie = PM.cookie): Promise<any> => ((await detail(cookie)).body?.milestones as any[] ?? []).find((m) => m.id === mid);
const ticket = (cookie: string, mid: string, fileName: string, size: number) => json(cookie, 'POST', `/api/projects/milestones/${mid}/uploads`, { fileName, size });
/** Xin vé + PUT tệp lên S3 tạm → uploadId. */
const upload = async (cookie: string, mid: string, fileName: string, bytes: Uint8Array, put = true): Promise<string> => {
  const t = await ticket(cookie, mid, fileName, bytes.length);
  if (t.status !== 200) throw new Error(`Vé ${fileName}: ${t.status} ${JSON.stringify(t.body)}`);
  if (put) {
    const r = await fetch(s3url(t.body.url), { method: 'PUT', headers: { 'content-type': t.body.contentType }, body: bytes });
    if (!r.ok) throw new Error(`PUT ${fileName}: ${r.status}`);
  }
  return t.body.id;
};
const exists = async (url: string) => (await fetch(s3url(url))).status === 200;

// ---------- Quyền + kiểm tệp khi xin vé ----------
const m1 = await mkMs('Bàn giao MVP');
ok('Mốc mới: attachments = []', Array.isArray((await ms(m1)).attachments) && (await ms(m1)).attachments.length === 0);
ok('Thành viên xin vé → 403', (await ticket(Mem.cookie, m1, 'a.pdf', 100)).status === 403);
ok('Người ngoài dự án xin vé → 404', (await ticket(Out.cookie, m1, 'a.pdf', 100)).status === 404);
ok('.exe → 400', (await ticket(PM.cookie, m1, 'cai-dat.exe', 100)).status === 400);
ok('Ảnh 11 MB → 400', (await ticket(PM.cookie, m1, 'anh.png', 11 * 1024 * 1024)).status === 400);
ok('PDF 26 MB → 400', (await ticket(PM.cookie, m1, 'bien-ban.pdf', 26 * 1024 * 1024)).status === 400);
ok('PDF 25 MB → 200 (vé)', (await ticket(PM.cookie, m1, 'bien-ban.pdf', 25 * 1024 * 1024)).status === 200);
const tk = await ticket(PM.cookie, m1, 'Biên bản nghiệm thu.pdf', PDF.length);
ok('Vé: khoá S3 dưới projects/{dự án}/milestones/{mốc}/', tk.status === 200 && String(tk.body?.url).includes(`projects/${P.replaceAll('-', '')}/milestones/${m1.replaceAll('-', '')}/`), tk.body?.url);

// ---------- Nghiệm thu kèm 1 PDF + 1 ảnh ----------
const pdfId = await upload(PM.cookie, m1, 'Biên bản nghiệm thu.pdf', PDF);
const imgId = await upload(PM.cookie, m1, 'anh-ky.png', IMG);
const notPut = await upload(PM.cookie, m1, 'chua-tai.pdf', PDF, false);
const a0 = await json(PM.cookie, 'POST', `/api/projects/milestones/${m1}/accept`, { acceptedOn: vnToday, uploadIds: [pdfId, notPut] });
ok('Nghiệm thu kèm vé chưa PUT → 409, mốc chưa nghiệm thu', a0.status === 409 && (await ms(m1)).status === 'Open', a0);
const otherT = await upload(admin, m1, 'cua-hr.pdf', PDF);
const a1x = await json(PM.cookie, 'POST', `/api/projects/milestones/${m1}/accept`, { acceptedOn: vnToday, uploadIds: [otherT] });
ok('Vé của người khác → 400', a1x.status === 400, a1x);
const a1 = await json(PM.cookie, 'POST', `/api/projects/milestones/${m1}/accept`, { acceptedOn: vnToday, note: 'Khách ký', uploadIds: [pdfId, imgId] });
const d1 = await ms(m1);
ok('Nghiệm thu kèm 2 tệp → 204, Đã nghiệm thu', a1.status === 204 && d1.status === 'Accepted', a1);
ok('attachments: 2 tệp đúng thứ tự, tên, isImage, người tải', d1.attachments?.length === 2 && d1.attachments[0].fileName === 'Biên bản nghiệm thu.pdf'
  && !d1.attachments[0].isImage && d1.attachments[1].isImage && d1.attachments[1].size === IMG.length && d1.attachments[0].uploadedByName === 'Quản Lý Tệp', d1.attachments);
const dl = await fetch(s3url(d1.attachments[0].url));
ok('Link tải PDF → đúng nội dung', dl.status === 200 && (await dl.text()).startsWith('%PDF-1.4'));
ok('Vé chưa PUT vẫn còn (chưa gắn)', !(d1.attachments as any[]).some((a) => a.fileName === 'chua-tai.pdf'));

// ---------- Bổ sung sau khi đã nghiệm thu; xem / tải theo quyền ----------
const late = await upload(PM.cookie, m1, 'email-xac-nhan.png', IMG);
const add = await json(PM.cookie, 'POST', `/api/projects/milestones/${m1}/attachments`, { uploadIds: [late] });
ok('Bổ sung tệp sau khi đã nghiệm thu → 200, 3 tệp', add.status === 200 && add.body?.length === 3 && (await ms(m1)).attachments.length === 3, add);
const hrT = await upload(admin, m1, 'hr-bo-sung.pdf', PDF);
ok('HR bổ sung tệp → 200', (await json(admin, 'POST', `/api/projects/milestones/${m1}/attachments`, { uploadIds: [hrT] })).status === 200);
const memView = await ms(m1, Mem.cookie);
ok('Thành viên thấy 4 tệp kèm link', memView?.attachments?.length === 4 && memView.attachments.every((a: any) => !!a.url), memView?.attachments);
const att0 = d1.attachments[0].id, attImg = d1.attachments[1].id;
const info = await json(Mem.cookie, 'GET', `/api/projects/milestone-attachments/${att0}`);
ok('Thành viên xem thông tin tệp → 200 + link', info.status === 200 && !!info.body?.url && info.body?.fileName === 'Biên bản nghiệm thu.pdf', info);
ok('Người ngoài xem tệp → 404', (await json(Out.cookie, 'GET', `/api/projects/milestone-attachments/${att0}`)).status === 404);
const pv = await fetch(`${API}/api/projects/milestone-attachments/${attImg}/preview`, { headers: { cookie: Mem.cookie } });
ok('Ảnh xem trước → JPEG', pv.status === 200 && pv.headers.get('content-type') === 'image/jpeg');
ok('PDF xem trước → 400', (await fetch(`${API}/api/projects/milestone-attachments/${att0}/preview`, { headers: { cookie: Mem.cookie } })).status === 400);
ok('Người ngoài không thấy dự án → 404', (await detail(Out.cookie)).status === 404);

// ---------- Xoá tệp ----------
ok('Thành viên xoá tệp → 403', (await json(Mem.cookie, 'DELETE', `/api/projects/milestone-attachments/${attImg}`)).status === 403);
ok('Người ngoài xoá tệp → 404', (await json(Out.cookie, 'DELETE', `/api/projects/milestone-attachments/${attImg}`)).status === 404);
const imgUrl = d1.attachments[1].url;
ok('PM xoá tệp → 204, còn 3 tệp', (await json(PM.cookie, 'DELETE', `/api/projects/milestone-attachments/${attImg}`)).status === 204 && (await ms(m1)).attachments.length === 3);
ok('File S3 của tệp đã xoá không tải được nữa', !(await exists(imgUrl)));

// ---------- Giới hạn 10 tệp / mốc ----------
const m2 = await mkMs('Nhiều tệp');
const ids11: string[] = [];
for (let i = 1; i <= 11; i++) ids11.push(await upload(PM.cookie, m2, `trang-${i}.pdf`, PDF));
const over = await json(PM.cookie, 'POST', `/api/projects/milestones/${m2}/attachments`, { uploadIds: ids11 });
ok('Gắn 11 tệp → 400 "tối đa 10"', over.status === 400 && JSON.stringify(over.body).includes('tối đa 10'), over.body);
ok('Gắn 10 tệp → 200', (await json(PM.cookie, 'POST', `/api/projects/milestones/${m2}/attachments`, { uploadIds: ids11.slice(0, 10) })).status === 200);
ok('Mốc đủ 10 tệp: xin vé tiếp → 400', (await ticket(PM.cookie, m2, 'them.pdf', PDF.length)).status === 400);
ok('Mốc đủ 10 tệp: gắn vé cũ còn lại → 400', (await json(PM.cookie, 'POST', `/api/projects/milestones/${m2}/attachments`, { uploadIds: [ids11[10]] })).status === 400);

// ---------- Xoá mốc → xoá file S3 (cả vé đang treo) ----------
const urls2 = ((await ms(m2)).attachments as any[]).map((a) => a.url);
ok('File của mốc tải được trước khi xoá', await exists(urls2[0]));
const delM = await json(PM.cookie, 'DELETE', `/api/projects/milestones/${m2}`);
ok('Xoá mốc chưa nghiệm thu → 204', delM.status === 204, delM);
const left = (await Promise.all(urls2.map(exists))).filter(Boolean).length;
ok('Xoá mốc → 10 file S3 đã xoá', left === 0, left);

// ---------- Dự án đóng: chặn thêm / xoá, vẫn xem ----------
const m3 = await mkMs('Trước khi đóng');
const t3 = await upload(PM.cookie, m3, 'truoc-dong.pdf', PDF);
await json(PM.cookie, 'POST', `/api/projects/milestones/${m3}/attachments`, { uploadIds: [t3] });
const pending3 = await upload(PM.cookie, m3, 'con-treo.pdf', PDF);
const close = await json(PM.cookie, 'PUT', `/api/projects/${P}`, { ...base, status: 'Closed' });
ok('Đóng dự án', close.status === 204, close);
ok('Dự án đóng: xin vé → 409', (await ticket(PM.cookie, m3, 'sau-dong.pdf', PDF.length)).status === 409);
ok('Dự án đóng: gắn tệp → 409', (await json(PM.cookie, 'POST', `/api/projects/milestones/${m3}/attachments`, { uploadIds: [pending3] })).status === 409);
const a3 = (await ms(m3)).attachments[0];
ok('Dự án đóng: xoá tệp → 409', (await json(PM.cookie, 'DELETE', `/api/projects/milestone-attachments/${a3.id}`)).status === 409);
ok('Dự án đóng: thành viên vẫn xem / tải được', (await json(Mem.cookie, 'GET', `/api/projects/milestone-attachments/${a3.id}`)).status === 200 && await exists(a3.url));
await json(PM.cookie, 'PUT', `/api/projects/${P}`, { ...base, status: 'Active' });

// ---------- Chrome: nghiệm thu kèm 1 PDF + 1 ảnh; thành viên không có nút thêm / xoá ----------
if (process.env.BASE_URL) {
  const { launch } = await import('./cdp');
  const shotDir = process.env.SHOT_DIR ?? tmpdir();
  const m4 = await mkMs('Bàn giao bản thử');
  const b = await launch(9277, `${tmpdir()}/e2e277-chrome-${stamp}`, 1280, 900);
  try {
    // Link S3 https → http cho S3 tạm: vá XHR (PUT) + src ảnh trong trang (chỉ trong script, app thật dùng https)
    await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const fix = (u) => typeof u === 'string' ? u.replace(/^https:\\/\\/(127\\.0\\.0\\.1|localhost)([:/])/, 'http://$1$2') : u;
      const open = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...rest) { return open.call(this, m, fix(u), ...rest); };
      new MutationObserver(() => document.querySelectorAll('img[src^="https://127.0.0.1"], a[href^="https://127.0.0.1"]').forEach((el) => {
        if (el.tagName === 'IMG') el.src = fix(el.src); else el.href = fix(el.href); })).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'href'] });
    })()` });
    ok('Chrome đăng nhập PM', (await b.login(PM.user, PW)) === 200);
    const msUi = async (mid: string): Promise<any> => (await b.evalJs(`fetch('/api/projects/${P}').then(r => r.json())`) as any).milestones.find((m: any) => m.id === mid);
    await b.go(`${process.env.BASE_URL}/projects/${P}?tab=milestones`, 3500);
    const opened = await b.evalJs(`(() => { const row = [...document.querySelectorAll('[data-testid=milestone-row]')].find(r => r.textContent.includes('Bàn giao bản thử'));
      const btn = row && [...row.querySelectorAll('button')].find(x => x.textContent.includes('Nghiệm thu')); btn?.click(); return !!btn; })()`);
    ok('Bấm Nghiệm thu', opened === true);
    await b.sleep(1200);
    const pngB64 = Buffer.from(IMG).toString('base64'), pdfB64 = Buffer.from(PDF).toString('base64');
    await b.evalJs(`(() => { const bin = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bin(${JSON.stringify(pdfB64)})], 'Biên bản ký.pdf', { type: 'application/pdf' }));
      dt.items.add(new File([bin(${JSON.stringify(pngB64)})], 'anh-hien-truong.png', { type: 'image/png' }));
      const input = document.querySelector('[role=dialog] [data-testid=milestone-file-input]'); input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await b.sleep(800);
    const chosen = await b.evalJs(`document.querySelector('[role=dialog] [data-testid=milestone-file-picker]')?.textContent ?? ''`) as string;
    ok('Hộp thoại hiện 2 tệp đã chọn', chosen.includes('Biên bản ký.pdf') && chosen.includes('anh-hien-truong.png'), chosen);
    await b.shot(`${shotDir}/test-277-nghiem-thu-kem-tep.png`);
    await b.evalJs(`[...document.querySelectorAll('[role=dialog] button')].find(x => x.textContent.includes('Xác nhận nghiệm thu')).click()`);
    await b.sleep(3000);
    const u4 = await msUi(m4);
    ok('UI nghiệm thu kèm 2 tệp → Đã nghiệm thu + 2 tệp', u4.status === 'Accepted' && u4.attachments.length === 2, u4);
    const row = await b.evalJs(`(() => { const row = [...document.querySelectorAll('[data-testid=milestone-row]')].find(r => r.textContent.includes('Bàn giao bản thử'));
      return { img: row.querySelectorAll('[data-testid=milestone-image] img').length, file: row.querySelector('[data-testid=milestone-file]')?.textContent ?? '',
        del: row.querySelectorAll('[data-testid=milestone-file-delete]').length, add: !!row.querySelector('[data-testid=milestone-add-files]') }; })()`) as any;
    ok('Dưới mốc: 1 ảnh thu nhỏ + chip PDF, PM có nút xoá + thêm', row.img === 1 && row.file.includes('Biên bản ký.pdf') && row.del === 2 && row.add, row);
    const imgOk = await b.evalJs(`new Promise(r => { const i = document.querySelector('[data-testid=milestone-image] img'); i.complete ? r(i.naturalWidth > 0) : (i.onload = () => r(true), i.onerror = () => r(false)); })`);
    ok('Ảnh thu nhỏ tải được từ S3', imgOk === true);
    await b.shot(`${shotDir}/test-277-duoi-moc.png`);
    // Thành viên: đăng nhập trong cùng trình duyệt
    ok('Chrome đăng nhập thành viên', (await b.login(Mem.user, PW)) === 200);
    await b.go(`${process.env.BASE_URL}/projects/${P}?tab=milestones`, 3500);
    const memRow = await b.evalJs(`(() => { const row = [...document.querySelectorAll('[data-testid=milestone-row]')].find(r => r.textContent.includes('Bàn giao bản thử'));
      return { img: row.querySelectorAll('[data-testid=milestone-image]').length, file: row.querySelectorAll('[data-testid=milestone-file]').length,
        del: row.querySelectorAll('[data-testid=milestone-file-delete]').length, add: document.querySelectorAll('[data-testid=milestone-add-files]').length }; })()`) as any;
    ok('Thành viên: thấy ảnh + tệp, không có nút thêm / xoá', memRow.img === 1 && memRow.file === 1 && memRow.del === 0 && memRow.add === 0, memRow);
    await b.shot(`${shotDir}/test-277-thanh-vien.png`);
    const jsErr = b.errors.filter((e) => !/negotiation|start the connection|502/.test(e));
    ok('Không lỗi JS', jsErr.length === 0, jsErr);
  } finally { b.close(); }
}

console.log(`\n${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
