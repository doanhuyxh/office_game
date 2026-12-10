// E2E TEST-285 + TEST-286 + TEST-287: ngăn cài đặt hội thoại (nút ⚙ cạnh kính lúp ở đầu MessagePane) + kho Ảnh / Tệp / Link (GET /api/chat/conversations/{id}/library).
// REST: 3 kind, mới nhất trước, phân trang theo tin (before = nextBefore, không cắt đôi tin nhiều ảnh), bỏ tin thu hồi, tách nhiều link / tin,
// kind sai 400, người ngoài nhóm / người thứ ba của 1-1 404, token AI bị từ chối. Giao diện (Chrome headless): /chat ≥ 600 px → cột phải; ảnh mở
// ImageViewer; tab Tệp / Link (rel noopener noreferrer); gửi link mới → hiện ngay trong kho, thu hồi → biến khỏi kho; 1-1 có phòng ban người kia;
// màn hẹp 390 px → ngăn phủ cả khung + nút quay lại; khung chat văn phòng 3D có cùng nút / ngăn.
// TEST-286: PATCH đổi tên / ảnh nhóm (mọi thành viên; 400 / 404 / 422; ảnh JPEG vuông 256), tin hệ thống, isOwner, rời nhóm chuyển chủ (newOwnerId, tự chọn,
// người cuối, hai người rời đồng thời); 2 trình duyệt: A đổi tên + ảnh → B thấy ngay; B (chủ) rời chọn A → A có nhãn Chủ nhóm.
// TEST-287: xoá lịch sử (DELETE conversations/{id}/messages): quyền 1-1 / chủ nhóm / HR (403 / 404), 204 idempotent, mọi đường đọc lọc theo mốc
// (tin, kho, tìm, tệp /url /preview, chuyển tiếp, sửa / cảm xúc / thu hồi, chưa đọc); 2 trình duyệt: A xoá 1-1 → B đang mở thấy mất tin ngay.
// TẠO DỮ LIỆU THẬT → CHỈ DB tạm + S3 tạm (RustFS). Dựng (Git Bash, từ gốc repo; cổng tuỳ chọn):
//   docker run -d --name e2e285-pg -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -e POSTGRES_DB=e2e -p 127.0.0.1:15485:5432 postgres:17-alpine
//   docker run -d --name e2e285-s3 -p 127.0.0.1:9485:9000 -e RUSTFS_ACCESS_KEY=e2eaccess -e RUSTFS_SECRET_KEY=e2esecret123 rustfs/rustfs
//     (+ tạo bucket e2e-files: RustFS không có CLI → PUT /e2e-files ký SigV4 bằng một script Bun nhỏ ngoài repo)
//   Api :5285 với env như đầu task-comment-files-e2e.ts (S3__ServiceUrl=http://127.0.0.1:9485, S3__KeyPrefix=e2e/, Telegram / FCM / SMTP giả, Seed__*),
//   Realtime :5286 (Realtime__ApiBaseUrl=http://localhost:5285, cùng Chat__*Key), Vite: VITE_API_TARGET=http://localhost:5285 VITE_RT_TARGET=http://localhost:5286 bunx vite --port 5185
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5285 BASE_URL=http://localhost:5185 ADMIN_LOGIN=… ADMIN_PASSWORD=… [SHOTS_DIR=…] bun scripts/dev/chat-settings-e2e.ts
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5285';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_LOGIN || !ADMIN_PASSWORD) throw new Error('Thiếu ADMIN_LOGIN / ADMIN_PASSWORD (admin seed của Api tạm)');
const SHOTS = process.env.SHOTS_DIR;
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 500) : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- REST ----------
const KEYS_FILE = `${tmpdir()}/officehub-e2e-2fa-keys-${new URL(API).port}.json`;
const keys: Record<string, string> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, 'utf8')) : {};
const cookieOf = (r: Response, name: string) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => c.startsWith(name + '=')).at(-1) ?? '';
const json = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};
const login = async (user: string, password: string): Promise<string> => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: user, password }) });
  const body = await r.json().catch(() => null) as any;
  if (r.status === 403 && body?.title === '2fa_required') {
    if (!keys[user]) throw new Error(`${user} đã bật 2FA nhưng không có khoá trong ${KEYS_FILE}`);
    const r2 = await fetch(`${API}/api/auth/login/2fa`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieOf(r, 'officehub.2fa') },
      body: JSON.stringify({ code: totp(keys[user]), isRecoveryCode: false, rememberMe: true }) });
    return cookieOf(r2, 'officehub.auth');
  }
  let cookie = cookieOf(r, 'officehub.auth');
  if (r.ok && body?.mustSetupTwoFactor) { // admin / HR bắt buộc 2FA → bật qua API, lưu khoá cho lần chạy sau
    const post = async (path: string, b: unknown) => {
      const x = await fetch(API + path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(b) });
      cookie = cookieOf(x, 'officehub.auth') || cookie;
      return (await x.json().catch(() => null)) as any;
    };
    const s = await post('/api/auth/2fa/setup', {});
    await post('/api/auth/2fa/enable', { code: totp(s?.sharedKey ?? '') });
    keys[user] = s.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
  }
  return cookie;
};
/** SDK S3 luôn ký link https — S3 tạm chạy http trên máy → đổi giao thức cho link trỏ localhost. */
const s3url = (u: string) => u.replace(/^https:\/\/(127\.0\.0\.1|localhost)([:/])/, 'http://$1$2');

// PNG RGBA tự sinh (màu theo seed) — không cần thư viện
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Uint8Array) => {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length); out.set(new TextEncoder().encode(type), 4); out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
};
const png = (w: number, h: number, seed: number) => {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * (w * 4 + 1) + 1 + x * 4;
    raw[i] = (seed * 70 + (x < w / 2 ? 180 : 40)) % 256; raw[i + 1] = (seed * 40 + 90) % 256; raw[i + 2] = y < h / 2 ? 210 : 60; raw[i + 3] = 255;
  }
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
  v.setUint32(0, w); v.setUint32(4, h); ihdr.set([8, 6, 0, 0, 0], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array())];
  return new Uint8Array(parts.flatMap((p) => [...p]));
};
const PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

// ---------- Dữ liệu: phòng ban + 3 nhân viên (A xem giao diện, B gửi tin, C người ngoài) ----------
const PW = 'E2e-Local-2026', stamp = Date.now().toString(36).slice(-5);
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const DEPT = `Phòng Thiết kế ${stamp}`;
const dep = (await json(admin, 'POST', '/api/org/departments', { name: DEPT, code: `TK${stamp}`.slice(0, 10) })).body;
const positions = (await json(admin, 'GET', '/api/org/positions')).body;
const pos = positions.find((p: any) => p.name === 'Nhân viên') ?? positions[0];
let n = 500 + Math.floor(Math.random() * 90);
const mkEmp = async (name: string, user: string) => {
  const e = (await json(admin, 'POST', '/api/org/employees', { code: `NV${n++}${stamp}`.slice(0, 20), fullName: name, email: `${user}@e2e.test`, phone: null,
    dateOfBirth: null, departmentId: dep, positionId: pos?.id ?? null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
  const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  const cookie = await login(user, PW);
  const me = (await json(cookie, 'GET', '/api/auth/me')).body;
  return { user, name, cookie, userId: me?.id as string };
};
const A = await mkEmp('Nguyễn Văn An', `e2e285.a.${stamp}`);
const B = await mkEmp('Trần Thị Bình', `e2e285.b.${stamp}`);
const C = await mkEmp('Lê Văn Cường', `e2e285.c.${stamp}`);
ok('3 tài khoản', [A, B, C].every((x) => x.userId), [A.userId, B.userId, C.userId]);

const upload = async (conv: string, fileName: string, contentType: string, data: Uint8Array) => {
  const t = await json(B.cookie, 'POST', '/api/chat/uploads', { conversationId: conv, fileName, contentType, size: data.length });
  if (t.status !== 200) throw new Error(`xin vé ${fileName}: ${t.status} ${JSON.stringify(t.body)}`);
  const put = await fetch(s3url(t.body.url), { method: 'PUT', headers: { 'content-type': t.body.contentType }, body: data });
  if (put.status !== 200) throw new Error(`PUT ${fileName}: ${put.status}`);
  return t.body.id as string;
};
const send = async (conv: string, text: string | null, uploadIds: string[] = []) => {
  await sleep(1100); // 1 tin / giây / tài khoản
  const r = await json(B.cookie, 'POST', `/api/chat/conversations/${conv}/messages`, { text, uploadIds });
  if (r.status !== 200) throw new Error(`gửi tin: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.message as { id: string; seq: number };
};

const GROUP = `Dự án mặt bằng ${stamp}`;
const group = (await json(B.cookie, 'POST', '/api/chat/conversations/group', { title: GROUP, userIds: [A.userId] })).body;
ok('B tạo nhóm với A', !!group?.id, group);
const g1 = await send(group.id, 'Ảnh mặt bằng + biên bản', [await upload(group.id, 'mat-bang.png', 'image/png', png(640, 400, 1)),
  await upload(group.id, 'bien-ban.pdf', 'application/pdf', PDF)]);
const g2 = await send(group.id, 'Tài liệu: https://docs.example.com/spec?v=2, bản vẽ (https://figma.example/file/abc). Lặp lại https://docs.example.com/spec?v=2');
const g3 = await send(group.id, 'Hai ảnh hiện trường', [await upload(group.id, 'hien-truong-1.png', 'image/png', png(400, 600, 2)),
  await upload(group.id, 'hien-truong-2.png', 'image/png', png(600, 600, 3))]);
const g4 = await send(group.id, 'Gửi nhầm https://thu-hoi.example/x', [await upload(group.id, 'thu-hoi.png', 'image/png', png(300, 300, 4))]);
await send(group.id, 'Chỉ chữ, có từ http nhưng không phải link');
const del = await json(B.cookie, 'DELETE', `/api/chat/messages/${g4.id}`);
ok('B thu hồi tin có ảnh + link', del.status === 200, del);

const dm = (await json(B.cookie, 'POST', '/api/chat/conversations/direct', { userId: A.userId })).body;
await send(dm.id, 'Hợp đồng ở https://rieng.example/hop-dong', [await upload(dm.id, 'hop-dong.pdf', 'application/pdf', PDF)]);

// ---------- REST: kho ----------
const lib = (cookie: string, conv: string, q: string) => json(cookie, 'GET', `/api/chat/conversations/${conv}/library?${q}`);
const names = (r: any) => (r.body?.items ?? []).map((i: any) => i.attachment?.fileName ?? i.url);
const media = await lib(B.cookie, group.id, 'kind=media');
ok('media: 3 ảnh, mới nhất trước, bỏ ảnh tin thu hồi', media.status === 200
  && JSON.stringify(names(media)) === JSON.stringify(['hien-truong-1.png', 'hien-truong-2.png', 'mat-bang.png']) && media.body.hasMore === false, media.body);
ok('media: mục có người gửi, thời điểm, link presigned', media.body?.items?.[0]?.senderName === B.name && !!media.body.items[0].createdAt
  && /^https?:\/\//.test(media.body.items[0].attachment.url) && media.body.items[0].messageId === g3.id);
const files = await lib(B.cookie, group.id, 'kind=files');
ok('files: chỉ biên bản PDF', JSON.stringify(names(files)) === JSON.stringify(['bien-ban.pdf']) && files.body.items[0].attachment.isImage === false, files.body);
const links = await lib(B.cookie, group.id, 'kind=links');
ok('links: tách 2 link (bỏ trùng, bỏ dấu câu / ngoặc), không có link tin thu hồi', JSON.stringify(names(links))
  === JSON.stringify(['https://docs.example.com/spec?v=2', 'https://figma.example/file/abc']), links.body);
ok('links: host + messageId', links.body?.items?.[0]?.host === 'docs.example.com' && links.body.items.every((i: any) => i.messageId === g2.id && !i.attachment));
const p1 = await lib(B.cookie, group.id, 'kind=media&take=1');
ok('trang 1 (take=1 tin): đủ 2 ảnh của tin mới nhất, còn nữa', p1.body?.items?.length === 2 && p1.body.hasMore === true && p1.body.nextBefore === g3.seq, p1.body);
const p2 = await lib(B.cookie, group.id, `kind=media&take=1&before=${p1.body?.nextBefore}`);
ok('trang 2 (before=nextBefore): ảnh cũ hơn, hết', JSON.stringify(names(p2)) === JSON.stringify(['mat-bang.png']) && p2.body.hasMore === false && p2.body.nextBefore === null, p2.body);
ok('kind sai → 400', (await lib(B.cookie, group.id, 'kind=photos')).status === 400);
ok('thiếu kind → 400', (await lib(B.cookie, group.id, '')).status === 400);
ok('take quá lớn vẫn 200 (kẹp 50)', (await lib(B.cookie, group.id, 'kind=links&take=999')).status === 200);
ok('C ngoài nhóm → 404', (await lib(C.cookie, group.id, 'kind=media')).status === 404);
ok('C người thứ ba của 1-1 A–B → 404', (await lib(C.cookie, dm.id, 'kind=files')).status === 404);
ok('C xem kho Toàn văn phòng → 200', (await lib(C.cookie, 'office', 'kind=links')).status === 200);
ok('chưa đăng nhập → 401', (await fetch(`${API}/api/chat/conversations/${group.id}/library?kind=media`)).status === 401);
const tok = (await json(B.cookie, 'POST', '/api/auth/access-tokens', { name: 'Agent e2e285', expiresInDays: 30, confirm: PW })).body?.token;
const viaToken = await fetch(`${API}/api/chat/conversations/${group.id}/library?kind=media`, { headers: { authorization: `Bearer ${tok}` } });
ok('token AI gọi kho → bị từ chối (không trong allowlist)', !!tok && viaToken.status >= 400 && viaToken.status < 500, viaToken.status);
const dmLinks = await lib(B.cookie, dm.id, 'kind=links'), dmFiles = await lib(B.cookie, dm.id, 'kind=files');
ok('1-1: 1 link + 1 tệp', JSON.stringify(names(dmLinks)) === JSON.stringify(['https://rieng.example/hop-dong'])
  && JSON.stringify(names(dmFiles)) === JSON.stringify(['hop-dong.pdf']), [dmLinks.body, dmFiles.body]);

// ---------- Giao diện (A) ----------
const br = await launch(9385, mkdtempSync(join(tmpdir(), 'oh-ui285-')));
// S3 tạm (RustFS) chạy http + không trả CORS, SDK ký link https → CDP Fetch chặn, Node gửi thay bằng http rồi trả kèm header CORS
const CORS = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Methods', value: 'GET, PUT' },
  { name: 'Access-Control-Allow-Headers', value: 'content-type' }];
br.on('Fetch.requestPaused', async (p: any) => {
  const req = p.request;
  if (req.method === 'OPTIONS') return br.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 204, responseHeaders: CORS });
  const body = req.postDataEntries?.length ? Buffer.concat(req.postDataEntries.map((e: any) => Buffer.from(e.bytes ?? '', 'base64'))) : undefined;
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers as Record<string, string>)) if (/^content-type$/i.test(k)) headers[k] = v;
  const res = await fetch(s3url(String(req.url)), { method: req.method, headers, body });
  const data = Buffer.from(await res.arrayBuffer());
  const out = [...CORS, ...[...res.headers].filter(([k]) => /^content-(type|disposition)$/i.test(k)).map(([name, value]) => ({ name, value }))];
  return br.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: res.status, responseHeaders: out, body: data.toString('base64') });
});
await br.send('Fetch.enable', { patterns: [{ urlPattern: 'https://127.0.0.1*' }, { urlPattern: 'https://localhost*' }] });

const q = (expr: string) => br.evalJs(expr);
const waitFor = async (expr: string, ms = 10000) => { for (let t = 0; t < ms; t += 250) { if (await q(expr)) return true; await sleep(250); } return false; };
/** Bấm bằng chuột thật (Radix Tabs / DropdownMenu đổi trên pointerdown — `el.click()` không đủ). */
const clickAt = async (sel: string) => {
  const r = await q(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' });
    const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  if (!r) return false;
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await br.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  return true;
};
const openConv = (scope: string, title: string) => q(`(() => { const e = [...document.querySelectorAll('${scope} [data-testid=chat-conversation]')]
  .find((x) => x.textContent.includes(${JSON.stringify(title)}) || x.getAttribute('title') === ${JSON.stringify(title)}); e?.click(); return !!e; })()`); // khung 3D thu gọn: tên ở title
const count = (sel: string) => q(`document.querySelectorAll(${JSON.stringify(sel)}).length`) as Promise<number>;
const texts = (sel: string) => q(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent)`) as Promise<string[]>;
const shot = async (name: string) => { if (SHOTS) await br.shot(join(SHOTS, name)); };
const S = '[data-testid=chat-settings]';

try {
  ok('A đăng nhập web', (await br.login(A.user, PW)) === 200);
  await br.go(`${BASE}/chat`, 3500);
  ok('mở nhóm', await openConv('', GROUP) && await waitFor(`document.querySelector('[data-testid=chat-title]')?.textContent === ${JSON.stringify(GROUP)}`));
  ok('nút ⚙ ngay sau kính lúp; không còn nút "Thành viên nhóm" riêng', await q(`(() => { const t = document.querySelector('[data-testid=chat-settings-toggle]');
    return t?.previousElementSibling?.dataset.testid === 'chat-search-toggle' && !document.querySelector('button[aria-label="Thành viên nhóm"]'); })()`));
  await q(`document.querySelector('[data-testid=chat-settings-toggle]').click()`);
  ok('bấm ⚙ → mở ngăn', await waitFor(`!!document.querySelector('${S}')`));
  const side = await q(`(() => { const s = document.querySelector('${S}'); const r = s.getBoundingClientRect(); const pane = s.parentElement.getBoundingClientRect();
    return { pos: getComputedStyle(s).position, w: Math.round(r.width), right: Math.round(pane.right - r.right), paneW: Math.round(pane.width),
      msgsVisible: document.querySelector('[data-testid=chat-messages]').getBoundingClientRect().width > 200 }; })()`) as any;
  ok('khung ≥ 600 px → cột phải 320 px, đoạn chat vẫn thấy', side.pos === 'static' && side.w === 320 && side.right === 0 && side.msgsVisible, side);
  ok('tên nhóm + "Nhóm chat"', await q(`document.querySelector('[data-testid=chat-settings-title]').textContent === ${JSON.stringify(GROUP)}
    && document.querySelector('[data-testid=chat-settings-subtitle]').textContent === 'Nhóm chat'`));
  ok('thành viên nhóm trong ngăn (A, B; B là chủ nhóm — TEST-286)', await waitFor(`(() => { const t = document.querySelector('${S} [data-testid=chat-group-member-list]')?.textContent ?? '';
    return t.includes(${JSON.stringify(A.name)}) && t.includes(${JSON.stringify(B.name)}) && t.includes('Chủ nhóm'); })()`));
  ok('nút Rời nhóm + Thêm người trong ngăn', await count(`${S} [data-testid=chat-group-leave]`) === 1 && await count(`${S} [data-testid=chat-group-add]`) === 1);

  ok('tab Ảnh: 3 ảnh', await waitFor(`document.querySelectorAll('${S} [data-testid=chat-library-image]').length === 3`));
  ok('ảnh thumbnail tải được (S3)', await waitFor(`[...document.querySelectorAll('${S} [data-testid=chat-library-image] img')].every((i) => i.complete && i.naturalWidth > 0)`, 15000));
  await q(`document.querySelectorAll('${S} [data-testid=chat-library-image]')[1].click()`);
  ok('bấm ảnh → trình xem ảnh dùng chung, ảnh 2 / 3', await waitFor(`[...document.querySelectorAll('[role=dialog]')].some((d) => d.textContent.includes('2 / 3') && d.textContent.includes('hien-truong-2.png'))`));
  await shot('2-anh-mo-trinh-xem.png');
  await br.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight' });
  await br.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight' });
  ok('→ chuyển sang ảnh tiếp của kho (mat-bang.png, 3 / 3)', await waitFor(`[...document.querySelectorAll('[role=dialog]')].some((d) => d.textContent.includes('3 / 3') && d.textContent.includes('mat-bang.png'))`));
  await br.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
  await br.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
  ok('Esc đóng trình xem, ngăn vẫn mở', await waitFor(`!document.querySelector('[role=dialog]') && !!document.querySelector('${S}')`));
  await shot('1-ngan-cai-dat-nhom.png');

  await clickAt(`${S} [data-testid=chat-library-tab-files]`);
  ok('tab Tệp: biên bản PDF + cỡ + người gửi + nút tải', await waitFor(`(() => { const r = [...document.querySelectorAll('${S} [data-testid=chat-library-file]')];
    return r.length === 1 && r[0].textContent.includes('bien-ban.pdf') && r[0].textContent.includes(${JSON.stringify(B.name)}) && /\\d+ B/.test(r[0].textContent) && !!r[0].querySelector('button'); })()`));
  await clickAt(`${S} [data-testid=chat-library-tab-links]`);
  ok('tab Link: 2 link mới nhất trước', await waitFor(`document.querySelectorAll('${S} [data-testid=chat-library-link]').length === 2`)
    && JSON.stringify(await q(`[...document.querySelectorAll('${S} [data-testid=chat-library-link]')].map((a) => a.getAttribute('href'))`))
      === JSON.stringify(['https://docs.example.com/spec?v=2', 'https://figma.example/file/abc']));
  ok('link mở tab mới, rel="noopener noreferrer"', await q(`[...document.querySelectorAll('${S} [data-testid=chat-library-link]')].every((a) => a.target === '_blank' && a.rel === 'noopener noreferrer')`));

  // Gửi link mới từ ô soạn → kho tự làm mới (cache tin đổi); thu hồi → biến khỏi kho
  await q(`(() => { const i = document.querySelector('[data-testid=chat-input]'); const proto = i.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(i, 'Link mới https://moi.example/z'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(200);
  await q(`document.querySelector('[data-testid=chat-send]').click()`);
  ok('A gửi link mới → hiện đầu tab Link', await waitFor(`document.querySelector('${S} [data-testid=chat-library-link]')?.getAttribute('href') === 'https://moi.example/z'`, 12000),
    await texts(`${S} [data-testid=chat-library-link]`));
  await shot('3-tab-link.png');
  const menuSel = await q(`(() => { const m = [...document.querySelectorAll('[data-testid=chat-message]')].find((x) => x.textContent.includes('moi.example/z'));
    const b = m?.querySelector('[data-testid=chat-message-menu]'); if (!b) return null; b.id = 'e2e285-menu'; return '#e2e285-menu'; })()`) as string | null;
  ok('mở menu tin vừa gửi', !!menuSel && await clickAt(menuSel!) && await waitFor(`!!document.querySelector('[data-testid=chat-recall]')`));
  await q(`document.querySelector('[data-testid=chat-recall]').click()`);
  ok('hộp xác nhận thu hồi', await waitFor(`!!document.querySelector('[data-testid=chat-recall-confirm]')`));
  await q(`document.querySelector('[data-testid=chat-recall-confirm]').click()`);
  ok('thu hồi → link biến khỏi kho', await waitFor(`document.querySelectorAll('${S} [data-testid=chat-library-link]').length === 2
    && ![...document.querySelectorAll('${S} [data-testid=chat-library-link]')].some((a) => a.href.includes('moi.example'))`, 12000),
    await texts(`${S} [data-testid=chat-library-link]`));

  await q(`document.querySelector('[data-testid=chat-settings-close]').click()`);
  ok('nút ✕ đóng ngăn', await waitFor(`!document.querySelector('${S}')`));

  // 1-1: phòng ban người kia, không có mục thành viên
  ok('mở 1-1 với B', await openConv('', B.name) && await waitFor(`document.querySelector('[data-testid=chat-title]')?.textContent === ${JSON.stringify(B.name)}`));
  await q(`document.querySelector('[data-testid=chat-settings-toggle]').click()`);
  ok('1-1: phòng ban người kia', await waitFor(`(document.querySelector('[data-testid=chat-settings-subtitle]')?.textContent ?? '').includes(${JSON.stringify(DEPT)})`),
    await q(`document.querySelector('[data-testid=chat-settings-subtitle]')?.textContent`));
  ok('1-1: không có thành viên / rời nhóm', await count(`${S} [data-testid=chat-group-members]`) === 0 && await count(`${S} [data-testid=chat-group-leave]`) === 0);
  ok('1-1: tab Ảnh trống có lời nhắn', await waitFor(`(document.querySelector('${S} [data-testid=chat-library-media]')?.textContent ?? '').includes('Chưa có ảnh nào')`));
  await clickAt(`${S} [data-testid=chat-library-tab-files]`);
  ok('1-1: tab Tệp có hop-dong.pdf', await waitFor(`(document.querySelector('${S} [data-testid=chat-library-files]')?.textContent ?? '').includes('hop-dong.pdf')`));
  await shot('4-ngan-1-1.png');

  // Toàn văn phòng: có ngăn + kho
  ok('mở Toàn văn phòng', await openConv('', 'Toàn văn phòng') && await waitFor(`document.querySelector('[data-testid=chat-title]')?.textContent === 'Toàn văn phòng'`));
  await q(`document.querySelector('[data-testid=chat-settings-toggle]').click()`);
  ok('Toàn văn phòng: ngăn + kho', await waitFor(`!!document.querySelector('${S} [data-testid=chat-library]')`)
    && await q(`document.querySelector('[data-testid=chat-settings-subtitle]').textContent === 'Kênh chung cho cả văn phòng'`));

  // Màn hẹp (mobile 390 px): ngăn phủ cả khung + nút quay lại
  await br.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await br.go(`${BASE}/chat`, 3500);
  ok('mobile: mở nhóm', await openConv('', GROUP) && await waitFor(`!!document.querySelector('[data-testid=chat-settings-toggle]')`));
  await q(`document.querySelector('[data-testid=chat-settings-toggle]').click()`);
  const narrow = await waitFor(`!!document.querySelector('${S}')`) && await q(`(() => { const s = document.querySelector('${S}'); const r = s.getBoundingClientRect();
    const pane = s.parentElement.getBoundingClientRect(); const back = document.querySelector('[data-testid=chat-settings-back]');
    return { pos: getComputedStyle(s).position, cover: Math.abs(r.width - pane.width) < 1 && Math.abs(r.height - pane.height) < 1,
      back: !!back && back.getBoundingClientRect().width > 0, close: document.querySelector('[data-testid=chat-settings-close]')?.getBoundingClientRect().width ?? -1 }; })()`) as any;
  ok('mobile: ngăn phủ cả khung, có nút quay lại (ẩn ✕)', narrow?.pos === 'absolute' && narrow.cover && narrow.back && narrow.close === 0, narrow);
  ok('mobile: 3 ảnh', await waitFor(`document.querySelectorAll('${S} [data-testid=chat-library-image] img').length === 3
    && [...document.querySelectorAll('${S} [data-testid=chat-library-image] img')].every((i) => i.complete && i.naturalWidth > 0)`, 15000));
  await shot('5-mobile-390.png');
  await q(`document.querySelector('[data-testid=chat-settings-back]').click()`);
  ok('mobile: quay lại → về đoạn chat', await waitFor(`!document.querySelector('${S}') && !!document.querySelector('[data-testid=chat-messages]')`));

  // Khung chat văn phòng 3D (dùng chung MessagePane)
  await br.send('Emulation.clearDeviceMetricsOverride', {});
  await br.go(`${BASE}/office`, 6000);
  const O = '[data-testid=office-chat]';
  ok('3D: khung chat mở', await waitFor(`!!document.querySelector('${O} [data-testid=chat-title]')`, 20000));
  // Khung hẹp mở thẳng đoạn chat Toàn văn phòng (danh sách ẩn) → quay lại danh sách rồi chọn nhóm
  if (!(await openConv(O, GROUP))) {
    await q(`document.querySelector('${O} [data-testid=chat-back]')?.click()`);
    await waitFor(`document.querySelectorAll('${O} [data-testid=chat-conversation]').length > 0`);
  }
  ok('3D: chọn nhóm', await openConv(O, GROUP) &&await waitFor(`document.querySelector('${O} [data-testid=chat-title]')?.textContent === ${JSON.stringify(GROUP)}`));
  ok('3D: có nút ⚙', await count(`${O} [data-testid=chat-settings-toggle]`) === 1);
  await q(`document.querySelector('${O} [data-testid=chat-settings-toggle]').click()`);
  const o3d = await waitFor(`!!document.querySelector('${O} ${S}')`) && await q(`(() => { const s = document.querySelector('${O} ${S}');
    const pane = s.parentElement.getBoundingClientRect(); return { pos: getComputedStyle(s).position, paneW: Math.round(pane.width), w: Math.round(s.getBoundingClientRect().width) }; })()`) as any;
  ok('3D: ngăn mở — khung < 600 px phủ cả khung, ≥ 600 px cột phải', !!o3d && (o3d.paneW < 600 ? o3d.pos === 'absolute' && o3d.w === o3d.paneW : o3d.pos === 'static' && o3d.w === 320), o3d);
  ok('3D: 3 ảnh trong kho', await waitFor(`document.querySelectorAll('${O} ${S} [data-testid=chat-library-image] img').length === 3
    && [...document.querySelectorAll('${O} ${S} [data-testid=chat-library-image] img')].every((i) => i.complete && i.naturalWidth > 0)`, 15000));
  await shot('6-van-phong-3d.png');

  const errs = br.errors.filter((e) => !/negotiat|WebSocket|livekit|LiveKit|favicon|ERR_CONNECTION_REFUSED|Failed to load resource/i.test(e));
  ok('không lỗi console', errs.length === 0, errs);
} finally {
  br.close();
}
// ================= TEST-286: ảnh + tên nhóm (mọi thành viên), chủ nhóm, chuyển quyền khi rời =================
{
  A.cookie = await login(A.user, PW); // phần giao diện TEST-285 đăng nhập A trên trình duyệt → cookie API cũ của A hết hiệu lực
  const shot286 = async (b: { shot: (p: string) => Promise<void> }, name: string) => { if (SHOTS) await b.shot(join(SHOTS, name)); };
  const patch = (cookie: string, conv: string, body: unknown) => json(cookie, 'PATCH', `/api/chat/conversations/${conv}`, body);
  const members = async (cookie: string, conv: string) => (await json(cookie, 'GET', `/api/chat/conversations/${conv}/members`)).body as any[];
  const ownerOf = async (cookie: string, conv: string) => (await members(cookie, conv)).find((m) => m.isOwner)?.userId ?? null;
  const uploadAs = async (who: { cookie: string }, conv: string, fileName: string, contentType: string, data: Uint8Array) => {
    const t = await json(who.cookie, 'POST', '/api/chat/uploads', { conversationId: conv, fileName, contentType, size: data.length });
    if (t.status !== 200) throw new Error(`xin vé ${fileName}: ${t.status} ${JSON.stringify(t.body)}`);
    const put = await fetch(s3url(t.body.url), { method: 'PUT', headers: { 'content-type': t.body.contentType }, body: data });
    if (put.status !== 200) throw new Error(`PUT ${fileName}: ${put.status}`);
    return t.body.id as string;
  };
  const jpegSize = (b: Uint8Array) => { // đọc kích thước từ khung SOF của JPEG
    for (let i = 2; i < b.length - 9;) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
      if (m >= 0xc0 && m <= 0xc3) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
      i += 2 + len;
    }
    return null;
  };

  // ---- REST: đổi tên / ảnh (nhóm `group` = A + B, chủ B) ----
  ok('286: nhóm mới có ownerId = người tạo', group.ownerId === B.userId, group);
  const ren = await patch(A.cookie, group.id, { title: `  ${GROUP} (mới)  ` });
  ok('286: thành viên thường (A) đổi tên → 200 + tin hệ thống', ren.status === 200 && ren.body.conversation.title === `${GROUP} (mới)`
    && ren.body.messages?.[0]?.text === `${A.name} đã đổi tên nhóm thành "${GROUP} (mới)"` && ren.body.messages[0].senderId === '00000000-0000-0000-0000-000000000000'
    && ren.body.recipients.includes(B.userId), ren.body);
  ok('286: tên trống → 400', (await patch(A.cookie, group.id, { title: '   ' })).status === 400);
  ok('286: tên 101 ký tự → 400', (await patch(A.cookie, group.id, { title: 'x'.repeat(101) })).status === 400);
  ok('286: 1-1 → 400', (await patch(B.cookie, dm.id, { title: 'Không được' })).status === 400);
  ok('286: Toàn văn phòng → 400', (await patch(C.cookie, 'office', { title: 'Không được' })).status === 400);
  ok('286: C ngoài nhóm → 404', (await patch(C.cookie, group.id, { title: 'Chen ngang' })).status === 404);
  const viaTok = await fetch(`${API}/api/chat/conversations/${group.id}`, { method: 'PATCH', headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'bot' }) });
  ok('286: token AI → bị từ chối', viaTok.status >= 400 && viaTok.status < 500, viaTok.status);

  const av = await patch(A.cookie, group.id, { avatarUploadId: await uploadAs(A, group.id, 'nhom.png', 'image/png', png(900, 500, 7)) });
  ok('286: A đổi ảnh nhóm → avatarUrl + tin hệ thống', av.status === 200 && !!av.body.conversation.avatarUrl
    && av.body.messages?.[0]?.text === `${A.name} đã đổi ảnh nhóm`, av.body);
  const img = new Uint8Array(await (await fetch(s3url(av.body.conversation.avatarUrl ?? ''))).arrayBuffer());
  ok('286: ảnh nhóm là JPEG vuông 256 px', img[0] === 0xff && img[1] === 0xd8 && JSON.stringify(jpegSize(img)) === JSON.stringify({ h: 256, w: 256 }), jpegSize(img));
  const listB = (await json(B.cookie, 'GET', '/api/chat/conversations')).body.find((c: any) => c.id === group.id);
  ok('286: B thấy tên + ảnh mới trong danh sách', listB?.title === `${GROUP} (mới)` && !!listB.avatarUrl && listB.ownerId === B.userId, listB);
  ok('286: ảnh sai loại (PDF) → 400', (await patch(A.cookie, group.id, { avatarUploadId: await uploadAs(A, group.id, 'x.pdf', 'application/pdf', PDF) })).status === 400);
  const broken = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4, 5, 6, 7, 8]);
  ok('286: ảnh hỏng → 422', (await patch(A.cookie, group.id, { avatarUploadId: await uploadAs(A, group.id, 'hong.png', 'image/png', broken) })).status === 422);
  // Tin hệ thống do A gây ra: B có 2 tin chưa đọc (đổi tên, đổi ảnh), A thì không (server đánh dấu A đã đọc tới tin đó)
  const unreadOf = async (cookie: string) => (await json(cookie, 'GET', '/api/chat/conversations')).body.find((c: any) => c.id === group.id)?.unread;
  const [unreadA, unreadB] = [await unreadOf(A.cookie), await unreadOf(B.cookie)];
  ok('286: tin hệ thống không tính chưa đọc với người gây ra, có với người khác', unreadA === 0 && unreadB === 2, { unreadA, unreadB });
  const rm = await patch(B.cookie, group.id, { removeAvatar: true });
  ok('286: B gỡ ảnh → avatarUrl null + tin hệ thống', rm.status === 200 && rm.body.conversation.avatarUrl === null && rm.body.messages?.[0]?.text === `${B.name} đã gỡ ảnh nhóm`, rm.body);
  ok('286: GET members có isOwner (B)', await ownerOf(A.cookie, group.id) === B.userId);

  // ---- REST: rời nhóm + chuyển quyền ----
  const mk = async (title: string, ids: string[]) => (await json(B.cookie, 'POST', '/api/chat/conversations/group', { title, userIds: ids })).body.id as string;
  const leave = (cookie: string, conv: string, newOwnerId?: string) =>
    json(cookie, 'DELETE', `/api/chat/conversations/${conv}/members/me${newOwnerId ? `?newOwnerId=${newOwnerId}` : ''}`);
  const g5 = await mk(`Rời nhóm ${stamp}`, [A.userId]);
  ok('286: newOwnerId ngoài nhóm → 400, B vẫn là chủ', (await leave(B.cookie, g5, C.userId)).status === 400 && await ownerOf(B.cookie, g5) === B.userId);
  const lv = await leave(B.cookie, g5, A.userId);
  ok('286: chủ rời có newOwnerId → A là chủ + tin hệ thống', lv.status === 200 && lv.body.conversation.ownerId === A.userId
    && lv.body.messages?.[0]?.text === `${B.name} đã rời nhóm · ${A.name} là chủ nhóm mới` && await ownerOf(A.cookie, g5) === A.userId, lv.body);
  ok('286: B đã rời → 404', (await leave(B.cookie, g5)).status === 404);
  const last = await leave(A.cookie, g5);
  ok('286: chủ là người cuối rời → ownerId null, không tin hệ thống', last.status === 200 && last.body.conversation.ownerId === null && last.body.messages.length === 0, last.body);

  const g6 = await mk(`Tự chọn ${stamp}`, [A.userId, C.userId]);
  const auto = await leave(B.cookie, g6);
  const expected = [A.userId, C.userId].sort()[0]; // cùng lúc vào nhóm → UserId nhỏ hơn
  ok('286: chủ rời không gửi newOwnerId → server tự chọn người vào sớm nhất', auto.status === 200 && auto.body.conversation.ownerId === expected, auto.body);
  const g7 = await mk(`Rời đồng thời ${stamp}`, [A.userId, C.userId]);
  const [r1, r2] = await Promise.all([leave(B.cookie, g7), leave(A.cookie, g7)]);
  const own7 = await members(C.cookie, g7);
  ok('286: chủ + thành viên rời đồng thời → còn C và C là chủ', r1.status === 200 && r2.status === 200 && own7.length === 1 && own7[0].userId === C.userId && own7[0].isOwner,
    { r1: r1.status, r2: r2.status, own7 });

  // ---- Giao diện: 2 trình duyệt (A đổi, B thấy ngay; B chủ rời chọn A) ----
  const UI = `Nhóm UI ${stamp}`;
  const gu = await mk(UI, [A.userId]);
  const ba = await launch(9387, mkdtempSync(join(tmpdir(), 'oh-ui286a-')));
  const bb = await launch(9388, mkdtempSync(join(tmpdir(), 'oh-ui286b-')));
  for (const b of [ba, bb]) {
    b.on('Fetch.requestPaused', async (p: any) => {
      const req = p.request;
      if (req.method === 'OPTIONS') return b.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 204, responseHeaders: CORS });
      const body = req.postDataEntries?.length ? Buffer.concat(req.postDataEntries.map((e: any) => Buffer.from(e.bytes ?? '', 'base64'))) : undefined;
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers as Record<string, string>)) if (/^content-type$/i.test(k)) headers[k] = v;
      const res = await fetch(s3url(String(req.url)), { method: req.method, headers, body });
      const data = Buffer.from(await res.arrayBuffer());
      const out = [...CORS, ...[...res.headers].filter(([k]) => /^content-(type|disposition)$/i.test(k)).map(([name, value]) => ({ name, value }))];
      return b.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: res.status, responseHeaders: out, body: data.toString('base64') });
    });
    await b.send('Fetch.enable', { patterns: [{ urlPattern: 'https://127.0.0.1*' }, { urlPattern: 'https://localhost*' }] });
  }
  const qa = (e: string) => ba.evalJs(e), qb = (e: string) => bb.evalJs(e);
  const until = async (fn: (e: string) => Promise<any>, expr: string, ms = 10000) => { for (let t = 0; t < ms; t += 250) { if (await fn(expr)) return true; await sleep(250); } return false; };
  const open = (fn: (e: string) => Promise<any>, title: string) => fn(`(() => { const e = [...document.querySelectorAll('[data-testid=chat-conversation]')]
    .find((x) => x.textContent.includes(${JSON.stringify(title)})); e?.click(); return !!e; })()`);
  try {
    ok('286 UI: A + B đăng nhập', (await ba.login(A.user, PW)) === 200 && (await bb.login(B.user, PW)) === 200);
    await ba.go(`${BASE}/chat`, 3500);
    await bb.go(`${BASE}/chat`, 3500);
    ok('286 UI: A, B mở nhóm', await open(qa, UI) && await open(qb, UI) && await until(qb, `document.querySelector('[data-testid=chat-title]')?.textContent === ${JSON.stringify(UI)}`));
    await qa(`document.querySelector('[data-testid=chat-settings-toggle]').click()`);
    ok('286 UI: ngăn nhóm có nút đổi ảnh + đổi tên', await until(qa, `!!document.querySelector('[data-testid=chat-group-avatar-open]') && !!document.querySelector('[data-testid=chat-group-title-edit]')`));
    ok('286 UI: nhãn Chủ nhóm ở B', await until(qa, `[...document.querySelectorAll('[data-testid=chat-group-member]')].some((r) => r.textContent.includes(${JSON.stringify(B.name)})
      && !!r.querySelector('[data-testid=chat-group-owner-badge]'))`));

    // A đổi tên
    const NEW = `${UI} — đã đổi`;
    await qa(`document.querySelector('[data-testid=chat-group-title-edit]').click()`);
    await until(qa, `!!document.querySelector('[data-testid=chat-group-title-input]')`);
    await qa(`(() => { const i = document.querySelector('[data-testid=chat-group-title-input]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(NEW)});
      i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(200);
    await qa(`document.querySelector('[data-testid=chat-group-title-save]').click()`);
    ok('286 UI: A thấy tên mới ở ngăn + đầu khung', await until(qa, `document.querySelector('[data-testid=chat-settings-title]')?.textContent === ${JSON.stringify(NEW)}
      && document.querySelector('[data-testid=chat-title]')?.textContent === ${JSON.stringify(NEW)}`));
    ok('286 UI: B thấy ngay tên mới (danh sách + đầu khung) + tin hệ thống, không tải lại', await until(qb, `document.querySelector('[data-testid=chat-title]')?.textContent === ${JSON.stringify(NEW)}
      && [...document.querySelectorAll('[data-testid=chat-conversation]')].some((x) => x.textContent.includes(${JSON.stringify(NEW)}))
      && document.body.textContent.includes(${JSON.stringify(`${A.name} đã đổi tên nhóm thành "${NEW}"`)})`, 12000));

    // A đổi ảnh: chọn → xem trước → Lưu
    await qa(`document.querySelector('[data-testid=chat-group-avatar-open]').click()`);
    ok('286 UI: hộp ảnh nhóm mở', await until(qa, `!!document.querySelector('[data-testid=chat-group-avatar-dialog]')`));
    // File trong bộ nhớ (như task-comment-files-ui-e2e): file từ ổ đĩa (setFileInputFiles) không có thân trong Fetch.requestPaused → PUT rỗng
    await qa(`(() => { const bin = atob(${JSON.stringify(Buffer.from(png(700, 420, 9)).toString('base64'))}); const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const inp = document.querySelector('[data-testid=chat-group-avatar-input]'); const dt = new DataTransfer();
      dt.items.add(new File([u], 'anh-nhom.png', { type: 'image/png' })); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    ok('286 UI: xem trước ảnh đã chọn', await until(qa, `!!document.querySelector('[data-testid=chat-group-avatar-preview]')`));
    await shot286(ba, '7-doi-anh-xem-truoc.png');
    await qa(`document.querySelector('[data-testid=chat-group-avatar-save]').click()`);
    ok('286 UI: lưu ảnh → hộp đóng, ngăn hiện ảnh nhóm', await until(qa, `!document.querySelector('[data-testid=chat-group-avatar-dialog]')
      && [...document.querySelectorAll('[data-testid=chat-settings] [data-testid=chat-group-avatar] img')].some((i) => i.complete && i.naturalWidth > 0)`, 15000));
    ok('286 UI: B thấy ảnh nhóm ở danh sách + đầu khung + tin hệ thống', await until(qb, `(() => {
      const row = [...document.querySelectorAll('[data-testid=chat-conversation]')].find((x) => x.textContent.includes(${JSON.stringify(NEW)}));
      const head = document.querySelector('[data-testid=chat-title]')?.parentElement?.parentElement;
      const loaded = (el) => [...(el?.querySelectorAll('[data-testid=chat-group-avatar] img') ?? [])].some((i) => i.complete && i.naturalWidth > 0);
      return loaded(row) && loaded(head) && document.body.textContent.includes(${JSON.stringify(`${A.name} đã đổi ảnh nhóm`)}); })()`, 15000));
    await shot286(ba, '8-ngan-nhom-anh-ten-moi.png');
    await shot286(bb, '9-b-thay-ngay.png');

    // B (chủ) rời → hộp chọn người nhận (chọn sẵn A) → A có nhãn Chủ nhóm
    await qb(`document.querySelector('[data-testid=chat-settings-toggle]').click()`);
    await until(qb, `!!document.querySelector('[data-testid=chat-group-leave]')`);
    await qb(`document.querySelector('[data-testid=chat-group-leave]').click()`);
    ok('286 UI: chủ bấm Rời nhóm → hộp chọn người nhận, chọn sẵn A', await until(qb, `(() => { const d = document.querySelector('[data-testid=chat-transfer-owner]');
      const o = [...(d?.querySelectorAll('[data-testid=chat-transfer-owner-option]') ?? [])];
      return o.length === 1 && o[0].textContent.includes(${JSON.stringify(A.name)}) && o[0].querySelector('[role=radio]')?.getAttribute('aria-checked') === 'true'; })()`));
    await shot286(bb, '10-chon-chu-moi.png');
    await qb(`document.querySelector('[data-testid=chat-transfer-owner-confirm]').click()`);
    ok('286 UI: B rời → nhóm biến khỏi danh sách của B', await until(qb, `![...document.querySelectorAll('[data-testid=chat-conversation]')].some((x) => x.textContent.includes(${JSON.stringify(NEW)}))`, 12000));
    ok('286 UI: A thấy ngay mình có nhãn Chủ nhóm + tin "… là chủ nhóm mới"', await until(qa, `[...document.querySelectorAll('[data-testid=chat-group-member]')].some((r) => r.textContent.includes(${JSON.stringify(A.name)})
      && !!r.querySelector('[data-testid=chat-group-owner-badge]')) && document.body.textContent.includes(${JSON.stringify(`${B.name} đã rời nhóm · ${A.name} là chủ nhóm mới`)})`, 12000));
    await shot286(ba, '11-a-la-chu-nhom.png');
    const errs = [...ba.errors, ...bb.errors].filter((e) => !/negotiat|WebSocket|livekit|LiveKit|favicon|ERR_CONNECTION_REFUSED|Failed to load resource/i.test(e));
    ok('286 UI: không lỗi console', errs.length === 0, errs);
  } finally {
    ba.close();
    bb.close();
  }
}
// ================= TEST-287: xoá lịch sử trò chuyện (xoá mềm theo mốc, mọi thành viên) =================
{
  A.cookie = await login(A.user, PW); // phần giao diện TEST-286 đăng nhập A / B trên trình duyệt → cookie API cũ hết hiệu lực
  B.cookie = await login(B.user, PW);
  const adminC = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
  const shot287 = async (b: { shot: (p: string) => Promise<void> }, name: string) => { if (SHOTS) await b.shot(join(SHOTS, name)); };
  const clear = (cookie: string, conv: string) => json(cookie, 'DELETE', `/api/chat/conversations/${conv}/messages`);
  const convOf = async (cookie: string, conv: string) =>
    (await json(cookie, 'GET', '/api/chat/conversations')).body.find((c: any) => c.id === conv || (conv === 'office' && c.type === 'Office'));
  const msgs = async (cookie: string, conv: string) => (await json(cookie, 'GET', `/api/chat/conversations/${conv}/messages?take=100`)).body.items as any[];
  const sendAs = async (cookie: string, conv: string, text: string | null, uploadIds: string[] = []) => {
    await sleep(1100);
    const r = await json(cookie, 'POST', `/api/chat/conversations/${conv}/messages`, { text, uploadIds });
    if (r.status !== 200) throw new Error(`gửi tin: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body.message as { id: string; seq: number; attachments: { id: string }[] };
  };
  const uploadBy = async (cookie: string, conv: string, fileName: string, contentType: string, data: Uint8Array) => {
    const t = await json(cookie, 'POST', '/api/chat/uploads', { conversationId: conv, fileName, contentType, size: data.length });
    if (t.status !== 200) throw new Error(`xin vé ${fileName}: ${t.status} ${JSON.stringify(t.body)}`);
    const put = await fetch(s3url(t.body.url), { method: 'PUT', headers: { 'content-type': t.body.contentType }, body: data });
    if (put.status !== 200) throw new Error(`PUT ${fileName}: ${put.status}`);
    return t.body.id as string;
  };

  // ---- REST: 1-1 (dm = A + B, đã có tin hợp đồng + tệp của B) ----
  const before = await sendAs(B.cookie, dm.id, 'Xem ảnh https://truoc-khi-xoa.example/a',
    [await uploadBy(B.cookie, dm.id, 'truoc.png', 'image/png', png(320, 200, 11))]);
  const oldAtt = before.attachments[0].id;
  ok('287: canClear — A (1-1) true, C ở Toàn văn phòng false, HR ở Toàn văn phòng true',
    (await convOf(A.cookie, dm.id))?.canClear === true && (await convOf(C.cookie, 'office'))?.canClear === false && (await convOf(adminC, 'office'))?.canClear === true);
  ok('287: người thứ ba (C) xoá 1-1 → 404', (await clear(C.cookie, dm.id)).status === 404);
  ok('287: HR không ở trong 1-1 → 404', (await clear(adminC, dm.id)).status === 404);
  const viaTok = await fetch(`${API}/api/chat/conversations/${dm.id}/messages`, { method: 'DELETE', headers: { authorization: `Bearer ${tok}` } });
  ok('287: token AI → bị từ chối', viaTok.status >= 400 && viaTok.status < 500, viaTok.status);
  const cl = await clear(A.cookie, dm.id);
  ok('287: A xoá lịch sử 1-1 → 200, mốc = tin mới nhất, tin hệ thống sau mốc', cl.status === 200 && cl.body.clearedSeq === before.seq
    && cl.body.message?.text === `${A.name} đã xoá lịch sử trò chuyện` && cl.body.message.seq > cl.body.clearedSeq
    && cl.body.message.senderId === '00000000-0000-0000-0000-000000000000' && cl.body.recipients.includes(B.userId), cl.body);
  ok('287: xoá lại khi chưa có tin mới → 204', (await clear(B.cookie, dm.id)).status === 204);
  const afterB = await msgs(B.cookie, dm.id);
  ok('287: B chỉ còn thấy tin hệ thống', afterB.length === 1 && afterB[0].id === cl.body.message.id, afterB.map((m) => m.text));
  const libs = await Promise.all(['media', 'files', 'links'].map((k) => lib(B.cookie, dm.id, `kind=${k}`)));
  ok('287: kho media / tệp / link rỗng', libs.every((r) => r.status === 200 && r.body.items.length === 0), libs.map((r) => r.body?.items?.length));
  ok('287: tệp cũ (/url, /attachments, /preview) → 404', (await json(B.cookie, 'GET', `/api/chat/attachments/${oldAtt}/url`)).status === 404
    && (await json(B.cookie, 'GET', `/api/chat/attachments/${oldAtt}`)).status === 404
    && (await fetch(`${API}/api/chat/attachments/${oldAtt}/preview`, { headers: { cookie: B.cookie } })).status === 404);
  ok('287: tìm tin cũ → rỗng', (await json(B.cookie, 'GET', `/api/chat/conversations/${dm.id}/search?q=truoc-khi-xoa`)).body?.length === 0);
  await sleep(1100);
  ok('287: chuyển tiếp tệp trước mốc → 400',
    (await json(B.cookie, 'POST', `/api/chat/conversations/${group.id}/messages`, { text: 'fw', forwardAttachmentIds: [oldAtt] })).status === 400);
  ok('287: sửa / thả cảm xúc / thu hồi tin trước mốc → 404', (await json(B.cookie, 'PATCH', `/api/chat/messages/${before.id}`, { text: 'sửa' })).status === 404
    && (await json(A.cookie, 'POST', `/api/chat/messages/${before.id}/reactions`, { emoji: '👍' })).status === 404
    && (await json(B.cookie, 'DELETE', `/api/chat/messages/${before.id}`)).status === 404);
  const convB = await convOf(B.cookie, dm.id), convA = await convOf(A.cookie, dm.id);
  ok('287: chưa đọc tính lại (B: 1 = tin hệ thống; A: 0) + dòng xem trước là tin hệ thống', convB?.unread === 1 && convA?.unread === 0
    && convB?.lastPreview === `${A.name} đã xoá lịch sử trò chuyện`, { b: convB?.unread, a: convA?.unread, p: convB?.lastPreview });
  const fresh = await sendAs(B.cookie, dm.id, 'Tin mới sau khi xoá https://sau-khi-xoa.example');
  ok('287: tin mới sau mốc hiện bình thường (tin + kho link)', (await msgs(A.cookie, dm.id)).some((m) => m.id === fresh.id)
    && (await lib(A.cookie, dm.id, 'kind=links')).body.items.some((i: any) => i.url === 'https://sau-khi-xoa.example'));

  // ---- REST: nhóm (chỉ chủ nhóm) + Toàn văn phòng (HR) ----
  const G8 = `Xoá lịch sử ${stamp}`;
  const g8 = (await json(B.cookie, 'POST', '/api/chat/conversations/group', { title: G8, userIds: [A.userId] })).body.id as string;
  await sendAs(A.cookie, g8, 'tin trong nhóm');
  ok('287: nhóm — canClear chủ (B) true, thành viên (A) false', (await convOf(B.cookie, g8))?.canClear === true && (await convOf(A.cookie, g8))?.canClear === false);
  ok('287: thành viên thường xoá nhóm → 403', (await clear(A.cookie, g8)).status === 403);
  ok('287: người ngoài nhóm (C) → 404', (await clear(C.cookie, g8)).status === 404);
  ok('287: chủ nhóm xoá → 200', (await clear(B.cookie, g8)).status === 200);
  await sendAs(C.cookie, 'office', 'Tin toàn văn phòng trước khi HR xoá');
  ok('287: nhân viên thường xoá Toàn văn phòng → 403', (await clear(C.cookie, 'office')).status === 403);
  const off = await clear(adminC, 'office');
  ok('287: HR xoá Toàn văn phòng → 200, recipients null (mọi người)', off.status === 200 && off.body.recipients === null, off.body);

  // ---- Giao diện: 2 trình duyệt — A xoá 1-1, B đang mở thấy mất tin ngay ----
  await sendAs(B.cookie, dm.id, 'Ảnh trước khi xoá trên giao diện', [await uploadBy(B.cookie, dm.id, 'ui-truoc.png', 'image/png', png(300, 300, 12))]);
  const ba = await launch(9389, mkdtempSync(join(tmpdir(), 'oh-ui287a-')));
  const bb = await launch(9390, mkdtempSync(join(tmpdir(), 'oh-ui287b-')));
  for (const b of [ba, bb]) {
    b.on('Fetch.requestPaused', async (p: any) => {
      const req = p.request;
      if (req.method === 'OPTIONS') return b.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 204, responseHeaders: CORS });
      const res = await fetch(s3url(String(req.url)), { method: req.method });
      const data = Buffer.from(await res.arrayBuffer());
      const out = [...CORS, ...[...res.headers].filter(([k]) => /^content-(type|disposition)$/i.test(k)).map(([name, value]) => ({ name, value }))];
      return b.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: res.status, responseHeaders: out, body: data.toString('base64') });
    });
    await b.send('Fetch.enable', { patterns: [{ urlPattern: 'https://127.0.0.1*' }, { urlPattern: 'https://localhost*' }] });
  }
  const qa = (e: string) => ba.evalJs(e), qb = (e: string) => bb.evalJs(e);
  const until = async (fn: (e: string) => Promise<any>, expr: string, ms = 10000) => {
    for (let t = 0; t < ms; t += 250) { if (await fn(expr)) return true; await sleep(250); }
    return false;
  };
  const open = (fn: (e: string) => Promise<any>, title: string) => fn(`(() => { const e = [...document.querySelectorAll('[data-testid=chat-conversation]')]
    .find((x) => x.textContent.includes(${JSON.stringify(title)})); e?.click(); return !!e; })()`);
  const SYS = `${A.name} đã xoá lịch sử trò chuyện`;
  const userMsgs = `document.querySelectorAll('[data-testid=chat-message]').length`;
  try {
    ok('287 UI: A + B đăng nhập', (await ba.login(A.user, PW)) === 200 && (await bb.login(B.user, PW)) === 200);
    await ba.go(`${BASE}/chat`, 3500);
    await bb.go(`${BASE}/chat`, 3500);
    ok('287 UI: A mở 1-1 với B, B mở 1-1 với A (thấy tin cũ)', await open(qa, B.name) && await open(qb, A.name)
      && await until(qb, `${userMsgs} >= 2 && document.body.textContent.includes('Ảnh trước khi xoá trên giao diện')`));
    await qa(`document.querySelector('[data-testid=chat-settings-toggle]').click()`);
    ok('287 UI: ngăn 1-1 có nút Xoá lịch sử', await until(qa, `!!document.querySelector('[data-testid=chat-clear-history]')`));
    await qa(`document.querySelector('[data-testid=chat-clear-history]').click()`);
    ok('287 UI: hộp xác nhận ghi rõ xoá với mọi thành viên',
      await until(qa, `(document.querySelector('[data-testid=confirm-dialog]')?.textContent ?? '').includes('Xoá với mọi thành viên, không hoàn tác được trên giao diện')`));
    await shot287(ba, '12-xac-nhan-xoa-lich-su.png');
    await qa(`document.querySelector('[data-testid=confirm-dialog-ok]').click()`);
    ok('287 UI: A — đoạn chat chỉ còn tin hệ thống', await until(qa, `${userMsgs} === 0 && document.body.textContent.includes(${JSON.stringify(SYS)})`, 12000));
    ok('287 UI: A — kho ảnh rỗng', await until(qa, `!document.querySelector('[data-testid=chat-settings] [data-testid=chat-library-image]')`, 8000));
    await shot287(ba, '13-a-sau-khi-xoa.png');
    ok('287 UI: B (đang mở) thấy mất tin ngay + tin hệ thống, không tải lại', await until(qb, `${userMsgs} === 0
      && [...document.querySelectorAll('[data-testid=chat-system-message]')].some((x) => x.textContent.includes(${JSON.stringify(SYS)}))`, 12000));
    await shot287(bb, '14-b-thay-ngay.png');
    await bb.go(`${BASE}/chat`, 3500);
    await open(qb, A.name);
    ok('287 UI: B tải lại vẫn mất tin cũ', await until(qb, `document.body.textContent.includes(${JSON.stringify(SYS)})`) && await qb(`${userMsgs} === 0`));
    await qb(`document.querySelector('[data-testid=chat-settings-toggle]').click()`);
    await until(qb, `!!document.querySelector('[data-testid=chat-settings]')`);
    await sleep(1500);
    ok('287 UI: B — kho ảnh rỗng', !(await qb(`!!document.querySelector('[data-testid=chat-library-image]')`)));
    // Nhóm g8: A là thành viên thường → không thấy nút
    await ba.go(`${BASE}/chat`, 3500);
    await open(qa, G8);
    await until(qa, `document.querySelector('[data-testid=chat-title]')?.textContent === ${JSON.stringify(G8)}`);
    await qa(`document.querySelector('[data-testid=chat-settings-toggle]').click()`);
    ok('287 UI: nhóm — thành viên thường không thấy nút Xoá lịch sử (vẫn có Rời nhóm)', await until(qa, `!!document.querySelector('[data-testid=chat-group-leave]')`)
      && !(await qa(`!!document.querySelector('[data-testid=chat-clear-history]')`)));
    await shot287(ba, '15-nhom-thanh-vien-khong-co-nut.png');
    const errs = [...ba.errors, ...bb.errors].filter((e) => !/negotiat|WebSocket|livekit|LiveKit|favicon|ERR_CONNECTION_REFUSED|Failed to load resource/i.test(e));
    ok('287 UI: không lỗi console', errs.length === 0, errs);
  } finally {
    ba.close();
    bb.close();
  }
}
console.log(`\n${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
