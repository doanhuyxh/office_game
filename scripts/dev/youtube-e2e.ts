// E2E TEST-297: kênh YouTube ở Tài sản → MXH — /api/assets/social/youtube/channels. Máy chủ YouTube Data API giả trong cùng tiến trình
// (cổng FAKE_PORT, mặc định 5197): channels / playlistItems / videos, khoá chỉ nhận qua header X-Goog-Api-Key.
// Kiểm: thêm kênh bằng link @handle / ID (link lạ, /c/, kênh không có → 400), kênh > 500 video (lấy 500 mới nhất, dừng phân trang), kênh ẩn số đăng ký,
// đồng bộ lần 2 không trùng + video bị xoá / video mới, hết quota (giữ số liệu cũ + SyncError), đổi ID kênh (xoá dữ liệu cũ), chặn bấm dồn < 1 phút,
// quyền HR / người giữ / người khác (404), ID kênh YouTube qua route Facebook → 404, bàn giao / thu hồi / ngừng dùng, /api/assets/my, chuông,
// khoá không nằm trong URL. Tuỳ chọn NOKEY_API_URL (Api thứ hai cùng DB, KHÔNG có YouTube__ApiKey): thiếu khoá → chỉ nhận ID, không đồng bộ.
// TEST-298: khoá trên web (Hệ thống → Cấu hình → YouTube, /api/system/settings/youtube) — chỉ admin (HR / nhân viên 403), ưu tiên hơn .env, có hiệu lực
// ngay (không khởi động lại), xoá → về .env, không lộ khoá ở API / DB (mã hoá) / lịch sử sửa, nút Kiểm tra (đúng / sai / hết quota / chưa có khoá).
// TEST-299: nút Kiểm tra dò quyền hạn của khoá — Google giả /probe/{gemini|translate|places} (Api cần YouTube__ProbeUrl): chỉ YouTube → "không quyền thừa",
// gọi được Gemini → cảnh báo, chưa bật API → không báo đã giới hạn, 500 / quá giờ → không xác định (API khác vẫn có kết quả), khoá sai → không dò.
// TEST-300: danh sách kênh mở cho người giữ (chỉ kênh mình giữ), người ngoài → danh sách rỗng.
// TEST-301: ảnh bìa (brandingSettings, chỉ nhận https), số liệu theo ngày (/stats, 1 dòng / ngày), mức tăng 7 ngày (cần PG_CONTAINER để chèn ngày cũ),
// câu SQL khởi tạo lịch sử của migration AssetsYouTubeBannerStats.
// Tuỳ chọn PG_CONTAINER (tên container Postgres tạm) để kiểm bí mật trong DB đã mã hoá + các mục TEST-301 cần sửa DB.
// Có 2 lần đợi 61 giây (chặn bấm dồn) → cả script ~2,5 phút. CHỈ DB tạm:
//   docker run -d --name e2e297-pg -e POSTGRES_DB=e2e -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -p 127.0.0.1:15497:5432 postgres:18-alpine
//   Api (từ backend/): env ASPNETCORE_URLS=http://localhost:5297 'ConnectionStrings__Default=Host=127.0.0.1;Port=15497;Database=e2e;Username=e2e;Password=e2e'
//        Smtp__Host=127.0.0.1 Smtp__Port=1 Smtp__UseSsl=false Telegram__ApiUrl=http://127.0.0.1:9 Firebase__CredentialsPath= Sentry__Dsn= Seq__Url=
//        YouTube__ApiUrl=http://localhost:5197/youtube/v3 YouTube__ProbeUrl=http://localhost:5197/probe YouTube__ApiKey=e2e-yt-key-297 YouTube__SyncInterval=10:00:00
//        Seed__AdminEmail=yt-admin@officehub-e2e.vn Seed__AdminPassword=Yt-Admin-2026 dotnet run --project src/OfficeHub.Api --no-launch-profile
//   (tuỳ chọn) Api thứ hai: như trên nhưng ASPNETCORE_URLS=http://localhost:5298 YouTube__ApiKey= (khoá trống)
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5297 NOKEY_API_URL=http://localhost:5298 bun scripts/dev/youtube-e2e.ts
import { $ } from 'bun';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5297';
const NOKEY_API = process.env.NOKEY_API_URL ?? '';
const FAKE_PORT = Number(process.env.FAKE_PORT ?? 5197);
const KEY = process.env.YT_KEY ?? 'e2e-yt-key-297';
const WEB_KEY = 'AIzaE2eWebKey298-abcdefghijklmnop', WRONG_KEY = 'AIzaE2eWrongKey298-zyxwvutsrqpo';
const PG = process.env.PG_CONTAINER ?? '';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN ?? 'yt-admin@officehub-e2e.vn', ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'Yt-Admin-2026';
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 700) : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------- Máy chủ YouTube Data API giả ----------------
const uc = (s: string) => `UC${s.padEnd(22, '0')}`;
const A = uc('kenhmot'), B = uc('kenhan'), C = uc('kenhquota'), D = uc('kenhmoi');
const vid = (p: string, n: number) => `${p}${String(n).padStart(11 - p.length, '0')}`;
interface FakeVideo { id: string; title: string; at: string; views: number; likes?: number; comments?: number; tags?: string[]; duration: string }
const mkA = (n: number): FakeVideo => ({ id: vid('a', n), title: `Video số ${n}`, at: new Date(Date.UTC(2026, 0, 1) + n * 3600_000).toISOString(),
  views: (n * 37) % 1000, likes: n, comments: n % 5, duration: `PT${n % 3}M${n % 60}S` });
const fake = {
  quota: false, extraA: false, removeB: false, calls: [] as string[], keyInUrl: 0, noHeader: 0,
  keys: new Set([KEY]), lastKey: '',
  // TEST-301: ảnh bìa theo kênh (D = link javascript: → server phải bỏ)
  banners: new Map<string, string>([[A, 'https://yt3.example/kenhmot/banner'], [D, 'javascript:alert(1)']]),
  channels: new Map<string, { title: string; handle: string; hidden: boolean; videos: () => FakeVideo[] }>([
    [A, { title: 'Studio Một', handle: '@kenhmot', hidden: false, videos: () => [
      ...(fake.extraA ? [{ ...mkA(600), id: vid('anew', 1), title: 'Video mới nhất' }] : []),
      ...Array.from({ length: 520 }, (_, i) => mkA(519 - i))] }],
    [B, { title: 'Kênh Ẩn', handle: '@kenhan', hidden: true, videos: () => [
      { id: vid('b', 3), title: 'Ba <b>đậm</b>', at: '2026-03-03T01:00:00Z', views: 30, likes: 3, comments: 3, tags: ['Hậu trường', 'Quay dựng'],
        duration: 'PT1H2M3S' },
      ...(fake.removeB ? [] : [{ id: vid('b', 2), title: 'Hai', at: '2026-03-02T01:00:00Z', views: 20, duration: 'PT10S' }]),
      { id: vid('b', 1), title: 'Một', at: '2026-03-01T01:00:00Z', views: 10, likes: 1, duration: 'P0D' }] }],
    [C, { title: 'Kênh Quota', handle: '@kenhquota', hidden: false, videos: () => [] }],
    [uc('kenhweb'), { title: 'Kênh Khoá Web', handle: '@kenhweb', hidden: false, videos: () => [] }],
    [D, { title: 'Kênh Mới', handle: '@kenhmoi', hidden: false, videos: () => [{ id: vid('d', 1), title: 'Video kênh mới', at: '2026-05-01T00:00:00Z',
      views: 5, duration: 'PT5S' }] }],
  ]),
};
const ytErr = (status: number, reason: string, message: string) =>
  Response.json({ error: { code: status, message, errors: [{ reason, message, domain: 'youtube' }] } }, { status });
// TEST-299: API Google giả để dò quyền của khoá — /probe/{gemini|translate|places}/… (Api chạy với YouTube__ProbeUrl=http://localhost:5197/probe).
type ProbeMode = 'allow' | 'blocked' | 'disabled' | 'timeout' | 'html500';
const probe = { mode: { gemini: 'blocked', translate: 'blocked', places: 'blocked' } as Record<string, ProbeMode>,
  calls: [] as { path: string; key: string | null; fieldMask: string | null }[] };
const gErr = (status: number, reason: string) => Response.json({ error: { code: status, message: 'Google says no', status: 'PERMISSION_DENIED',
  details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason, domain: 'googleapis.com', metadata: { service: 'x.googleapis.com' } }] } }, { status });
const probeReply = async (u: URL, req: Request) => {
  const [, , id] = u.pathname.split('/');
  const key = req.headers.get('x-goog-api-key');
  probe.calls.push({ path: `${u.pathname}${u.search}`, key, fieldMask: req.headers.get('x-goog-fieldmask') });
  if (!key || !fake.keys.has(key)) return gErr(400, 'API_KEY_INVALID');
  switch (probe.mode[id] ?? 'blocked') {
    case 'allow': return Response.json({ ok: true });
    case 'disabled': return gErr(403, 'SERVICE_DISABLED');
    case 'timeout': await sleep(9000); return Response.json({ ok: true });
    case 'html500': return new Response('<html>Internal error</html>', { status: 500, headers: { 'content-type': 'text/html' } });
    default: return gErr(403, 'API_KEY_SERVICE_BLOCKED');
  }
};
const server = Bun.serve({
  port: FAKE_PORT,
  idleTimeout: 30,
  fetch(req) {
    const u = new URL(req.url);
    if (u.pathname.startsWith('/probe/')) {
      if (/key=/i.test(u.search)) fake.keyInUrl++;
      return probeReply(u, req);
    }
    fake.calls.push(`${u.pathname}${u.search}`);
    if (/key=/i.test(u.search)) fake.keyInUrl++;
    const key = req.headers.get('x-goog-api-key');
    if (!key) { fake.noHeader++; return ytErr(403, 'forbidden', 'The request is missing a valid API key.'); }
    fake.lastKey = key;
    if (!fake.keys.has(key)) return ytErr(400, 'badRequest', 'API key not valid. Please pass a valid API key.');
    if (fake.quota) return ytErr(403, 'quotaExceeded', 'The request cannot be completed because you have exceeded your quota.');
    const p = u.pathname.replace(/^\/youtube\/v3\//, '');
    const q = u.searchParams;
    if (p === 'channels') {
      const id = q.get('id') ?? [...fake.channels].find(([, c]) => c.handle.toLowerCase() === (q.get('forHandle') ?? '').toLowerCase())?.[0];
      const c = id ? fake.channels.get(id) : undefined;
      if (!c) return Response.json({ kind: 'youtube#channelListResponse', pageInfo: { totalResults: 0 } }); // YouTube: không có "items"
      const vs = c.videos();
      return Response.json({ items: [{ id, snippet: { title: c.title, customUrl: c.handle.slice(1), description: `Mô tả ${c.title}`,
        publishedAt: '2022-03-14T02:00:00Z', thumbnails: { default: { url: `https://yt3.example/${id}/s88` }, high: { url: `https://yt3.example/${id}/s800` } } },
        statistics: { viewCount: String(vs.reduce((s, v) => s + v.views, 0)), hiddenSubscriberCount: c.hidden, videoCount: String(vs.length),
          ...(c.hidden ? {} : { subscriberCount: '12400' }) },
        contentDetails: { relatedPlaylists: { uploads: `UU${id!.slice(2)}` } },
        ...(fake.banners.has(id!) && q.get('part')?.includes('brandingSettings') ? { brandingSettings: { image: { bannerExternalUrl: fake.banners.get(id!) } } } : {}) }] });
    }
    if (p === 'playlistItems') {
      const id = `UC${(q.get('playlistId') ?? '').slice(2)}`;
      const c = fake.channels.get(id);
      if (!c) return ytErr(404, 'playlistNotFound', 'The playlist identified with the request playlistId parameter cannot be found.');
      const all = c.videos(), start = Number(q.get('pageToken')?.replace('p', '') ?? 0), size = Number(q.get('maxResults') ?? 5);
      const page = all.slice(start, start + size);
      return Response.json({ items: page.map((v) => ({ contentDetails: { videoId: v.id } })),
        ...(start + size < all.length ? { nextPageToken: `p${start + size}` } : {}) });
    }
    if (p === 'videos') {
      const ids = (q.get('id') ?? '').split(',');
      const all = [...fake.channels.values()].flatMap((c) => c.videos());
      return Response.json({ items: ids.map((id) => all.find((v) => v.id === id)).filter(Boolean).map((v) => ({ id: v!.id,
        snippet: { title: v!.title, description: `Mô tả ${v!.title}\n00:00 Mở đầu`, publishedAt: v!.at, tags: v!.tags,
          thumbnails: { medium: { url: `https://i.ytimg.example/${v!.id}/mq.jpg` } } },
        contentDetails: { duration: v!.duration },
        statistics: { viewCount: String(v!.views), ...(v!.likes != null ? { likeCount: String(v!.likes) } : {}),
          ...(v!.comments != null ? { commentCount: String(v!.comments) } : {}) } })) });
    }
    return ytErr(404, 'notFound', `Không hỗ trợ: ${u.pathname}`);
  },
});

// ---------------- Đăng nhập (giống social-token-check-e2e.ts) ----------------
const keysFile = (api: string) => `${tmpdir()}/officehub-e2e-2fa-keys-${new URL(api).port}.json`;
const cookieOf = (r: Response, name: string) => (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => c.startsWith(name + '=')).at(-1) ?? '';
const login = async (login: string, password: string, api = API): Promise<string> => {
  const KEYS_FILE = keysFile(api);
  const keys: Record<string, string> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, 'utf8')) : {};
  const r = await fetch(`${api}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password }) });
  const body = await r.json().catch(() => null) as any;
  if (r.status === 403 && body?.title === '2fa_required') {
    const k = keys[login] ?? JSON.parse(existsSync(keysFile(API)) ? readFileSync(keysFile(API), 'utf8') : '{}')[login];
    if (!k) throw new Error(`${login} đã bật 2FA nhưng không có khoá trong ${KEYS_FILE}`);
    const r2 = await fetch(`${api}/api/auth/login/2fa`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieOf(r, 'officehub.2fa') },
      body: JSON.stringify({ code: totp(k), isRecoveryCode: false, rememberMe: true }) });
    return cookieOf(r2, 'officehub.auth');
  }
  let cookie = cookieOf(r, 'officehub.auth');
  if (r.ok && body?.mustSetupTwoFactor) {
    const post = async (path: string, b: unknown) => {
      const x = await fetch(api + path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(b) });
      cookie = cookieOf(x, 'officehub.auth') || cookie;
      return { status: x.status, body: await x.json().catch(() => null) as any };
    };
    const s = await post('/api/auth/2fa/setup', {});
    const e = await post('/api/auth/2fa/enable', { code: totp(s.body?.sharedKey ?? '') });
    if (e.status !== 200) throw new Error(`Không bật được 2FA cho ${login}: ${s.status} ${e.status} ${JSON.stringify(e.body)}`);
    keys[login] = s.body.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
  }
  return cookie;
};
const call = async (cookie: string, method: string, path: string, body?: unknown, api = API) => {
  const r = await fetch(api + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let parsed: any = null;
  try { parsed = JSON.parse(text); } catch { /* rỗng */ }
  return { status: r.status, body: parsed, text };
};

const PW = 'E2e-Local-2026';
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const stamp = Date.now().toString(36).slice(-5);
const pos = (await call(admin, 'GET', '/api/org/positions')).body[0].id;
const mkEmp = async (code: string, name: string, departmentId: string, user: string, roles: string[]) => {
  const e = (await call(admin, 'POST', '/api/org/employees', { code, fullName: name, email: `${user}@officehub-e2e.vn`, phone: null, dateOfBirth: null,
    departmentId, positionId: pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
  const acc = (await call(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await call(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { e, user, cookie: await login(user, PW) };
};
const dept = (await call(admin, 'POST', '/api/org/departments', { name: `YouTube E2E ${stamp}`, code: `YT${stamp}` })).body;
const holder = await mkEmp(`YH${stamp}`, 'Người Giữ Kênh', dept, `e2e.yt.holder.${stamp}`, ['employee']);
const hr = await mkEmp(`YR${stamp}`, 'HR Kênh', dept, `e2e.yt.hr.${stamp}`, ['hr']);
const outsider = await mkEmp(`YO${stamp}`, 'Người Ngoài Kênh', dept, `e2e.yt.out.${stamp}`, ['employee']);
ok('Người giữ, HR, người ngoài đăng nhập', !!holder.cookie && !!hr.cookie && !!outsider.cookie);

const Y = '/api/assets/social/youtube/channels';
const H = hr.cookie;
const videos = (cookie: string, id: string, qs = '') => call(cookie, 'GET', `${Y}/${id}/videos?page=1&pageSize=200${qs}`);
const allVideoIds = async (id: string) => {
  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const r = await call(H, 'GET', `${Y}/${id}/videos?page=${page}&pageSize=200`);
    ids.push(...r.body.items.map((v: any) => v.videoId));
    if (ids.length >= r.body.total || r.body.items.length === 0) return { ids, total: r.body.total as number };
  }
};

// ---------------- Thêm kênh ----------------
// /api/system/ops kiểm cả S3 → Api tạm có S3 giả (127.0.0.1:9) trả 500: khi đó bỏ qua kiểm tra này
const ops = await call(admin, 'GET', '/api/system/ops');
if (ops.status === 200) {
  ok('Hệ thống → Vận hành có job "Tài sản: đồng bộ kênh YouTube"', (ops.body?.jobs ?? []).some((j: any) => j.key === 'assets.youtube-sync'),
    ops.body?.jobs?.map((j: any) => j.key));
} else console.log(`(bỏ qua kiểm tra job ở Hệ thống → Vận hành: /api/system/ops trả ${ops.status} — S3 của Api tạm không chạy)`);
const list0 = await call(H, 'GET', Y);
ok('HR xem danh sách: có khoá YouTube', list0.status === 200 && list0.body.apiKeyConfigured === true, list0.body);
const bad = async (channel: string) => (await call(H, 'POST', Y, { channel, name: 'X', loginHint: null, ownerDepartmentId: null, note: null }));
for (const [input, why] of [['kênh của tôi', 'chuỗi lạ'], ['https://evil.example.com/@kenhmot', 'không phải youtube.com'], ['https://www.youtube.com/c/TenKenh', 'link /c/'],
  ['@khongcokenh', 'handle không có trên YouTube']] as const) {
  const r = await bad(input);
  ok(`Thêm kênh "${input}" (${why}) → 400 ở ô channel`, r.status === 400 && !!r.body?.errors?.channel, r.body);
}
ok('Không gọi YouTube với link ngoài youtube.com', !fake.calls.some((c) => c.includes('evil')));
const missingName = await call(H, 'POST', Y, { channel: A, name: ' ', loginHint: null, ownerDepartmentId: null, note: null });
ok('Thiếu tên gọi nội bộ → 400', missingName.status === 400 && !!missingName.body?.errors?.name, missingName.body);

const callsBefore = fake.calls.length;
const cA = await call(H, 'POST', Y, { channel: 'https://www.youtube.com/@kenhmot/videos', name: `Kênh truyền thông ${stamp}`, loginHint: 'kenh@officehub-e2e.vn',
  ownerDepartmentId: dept, note: 'Ghi chú HR' });
const a = cA.body?.channel;
ok('Thêm kênh bằng link @handle → tra ra ID kênh + đồng bộ', cA.status === 200 && a?.channelId === A && a?.title === 'Studio Một' && a?.handle === '@kenhmot',
  cA.body);
ok('Số liệu kênh: 12.400 đăng ký, 520 video, giờ đồng bộ, không lỗi', a?.subscriberCount === 12400 && a?.videoCount === 520 && !!a?.syncedAt && !a?.syncError, a);
const plCalls = fake.calls.slice(callsBefore).filter((c) => c.includes('playlistItems')).length;
ok('Kênh > 500 video: dừng phân trang ở 500 (10 trang playlistItems)', plCalls === 10, plCalls);
const va = await allVideoIds(a.id);
ok('Lưu đúng 500 video mới nhất', va.total === 500 && va.ids.length === 500 && va.ids[0] === vid('a', 519) && !va.ids.includes(vid('a', 19)), va.ids.slice(0, 3));
ok('Chi tiết kênh có mô tả, ngày tạo kênh, link YouTube, ghi chú (HR)', cA.body.description === 'Mô tả Studio Một' && cA.body.publishedAt?.startsWith('2022-03-14')
  && cA.body.url === `https://www.youtube.com/channel/${A}` && cA.body.note === 'Ghi chú HR' && cA.body.canManage === true, cA.body);
const dup = await bad(A);
ok('Thêm trùng kênh (ID) → 400 "đã được thêm"', dup.status === 400 && /đã được thêm/.test(dup.body?.errors?.channel?.[0] ?? ''), dup.body);

const cB = await call(H, 'POST', Y, { channel: B, name: `Kênh podcast ${stamp}`, loginHint: null, ownerDepartmentId: null, note: null });
const b = cB.body?.channel;
ok('Kênh ẩn số đăng ký → subscriberCount null, vẫn có lượt xem / video', cB.status === 200 && b?.subscriberCount === null && b?.viewCount === 60 && b?.videoCount === 3, b);
const vb = (await videos(H, b.id)).body;
const b3 = vb.items.find((v: any) => v.videoId === vid('b', 3)), b2 = vb.items.find((v: any) => v.videoId === vid('b', 2));
ok('Video: thời lượng ISO 8601 → giây, thích / bình luận ẩn → null', b3?.durationSeconds === 3723 && b2?.durationSeconds === 10 && b2?.likeCount === null
  && b2?.commentCount === null && vb.items.find((v: any) => v.videoId === vid('b', 1))?.durationSeconds === 0, vb.items);
const vd = await call(H, 'GET', `${Y}/${b.id}/videos/${vid('b', 3)}`);
ok('Chi tiết video: mô tả chữ thuần, thẻ, link, tên kênh YouTube', vd.status === 200 && vd.body.description.startsWith('Mô tả Ba <b>đậm</b>')
  && vd.body.tags.join('|') === 'Hậu trường|Quay dựng' && vd.body.url === `https://www.youtube.com/watch?v=${vid('b', 3)}` && vd.body.channelTitle === 'Kênh Ẩn', vd.body);
ok('Chi tiết video không có → 404', (await call(H, 'GET', `${Y}/${b.id}/videos/khongco`)).status === 404);
ok('Video của kênh khác qua ID kênh này → 404', (await call(H, 'GET', `${Y}/${a.id}/videos/${vid('b', 3)}`)).status === 404);

// ---------------- Tìm / sắp xếp / phân trang ----------------
const s1 = (await videos(H, a.id, '&search=' + encodeURIComponent('số 51'))).body;
ok('Tìm theo tiêu đề (ILIKE)', s1.total === 11 && s1.items.every((v: any) => v.title.includes('số 51')), s1.items.map((v: any) => v.title));
const pct = (await videos(H, a.id, '&search=%25')).body;
ok('Tìm "%" không thành ký tự đại diện', pct.total === 0, pct.total);
const byViews = (await call(H, 'GET', `${Y}/${a.id}/videos?page=1&pageSize=5&sort=views`)).body;
ok('Sắp xếp xem nhiều nhất', byViews.items.length === 5 && byViews.items.every((v: any, i: number, arr: any[]) => i === 0 || arr[i - 1].viewCount >= v.viewCount)
  && byViews.items[0].viewCount === 999, byViews.items.map((v: any) => v.viewCount));
const p2 = (await call(H, 'GET', `${Y}/${a.id}/videos?page=2&pageSize=20`)).body;
ok('Phân trang ở back-end', p2.page === 2 && p2.pageSize === 20 && p2.items.length === 20 && p2.items[0].videoId === vid('a', 499), p2.items[0]);
ok('sort lạ → 400', (await call(H, 'GET', `${Y}/${a.id}/videos?sort=likes`)).status === 400);

// ---------------- Quyền ----------------
const asg = await call(H, 'POST', `${Y}/${a.id}/assign`, { employeeId: holder.e.id, note: 'Giao kênh' });
ok('HR bàn giao kênh cho nhân viên', asg.status === 200 && asg.body.channel.holderEmployeeId === holder.e.id && !!asg.body.holderSince && asg.body.history.length === 1,
  asg.body);
ok('Bàn giao kênh đang có người giữ → 409', (await call(H, 'POST', `${Y}/${a.id}/assign`, { employeeId: outsider.e.id, note: null })).status === 409);
const hGet = await call(holder.cookie, 'GET', `${Y}/${a.id}`);
ok('Người giữ xem chi tiết kênh: không có quyền quản lý, không có ghi chú / lịch sử', hGet.status === 200 && hGet.body.canManage === false && hGet.body.note === null
  && hGet.body.history.length === 0 && hGet.body.loginHint === 'kenh@officehub-e2e.vn', hGet.body);
ok('Người giữ xem video + chi tiết video', (await videos(holder.cookie, a.id)).status === 200
  && (await call(holder.cookie, 'GET', `${Y}/${a.id}/videos/${vid('a', 519)}`)).status === 200);
ok('Người giữ bấm đồng bộ ngay sau khi thêm → 409 chặn bấm dồn', /thử lại sau \d+ giây/.test((await call(holder.cookie, 'POST', `${Y}/${a.id}/sync`)).body?.detail ?? ''));
ok('Người giữ: kênh không giữ → 404', (await call(holder.cookie, 'GET', `${Y}/${b.id}`)).status === 404
  && (await videos(holder.cookie, b.id)).status === 404 && (await call(holder.cookie, 'POST', `${Y}/${b.id}/sync`)).status === 404);
const hList = await call(holder.cookie, 'GET', Y);
const oList = await call(outsider.cookie, 'GET', Y);
ok('[TEST-300] Người giữ xem danh sách → chỉ kênh mình giữ; người ngoài → rỗng', hList.status === 200
  && hList.body.items.length === 1 && hList.body.items[0].id === a.id && oList.status === 200 && oList.body.items.length === 0, { h: hList.body, o: oList.body });
ok('Người giữ không sửa / bàn giao được (HR) → 403', (await call(holder.cookie, 'PUT', `${Y}/${a.id}`, { channel: A, name: 'Đổi', loginHint: null, ownerDepartmentId: null, note: null })).status === 403
  && (await call(holder.cookie, 'POST', `${Y}/${a.id}/return`, { note: null })).status === 403);
ok('Người khác → 404 (chi tiết, video, chi tiết video, đồng bộ)', (await call(outsider.cookie, 'GET', `${Y}/${a.id}`)).status === 404
  && (await videos(outsider.cookie, a.id)).status === 404 && (await call(outsider.cookie, 'GET', `${Y}/${a.id}/videos/${vid('a', 519)}`)).status === 404
  && (await call(outsider.cookie, 'POST', `${Y}/${a.id}/sync`)).status === 404);
const my = (await call(holder.cookie, 'GET', '/api/assets/my')).body;
const myYt = my?.socials?.find((s: any) => s.id === a.id);
ok('/api/assets/my của người giữ có kênh YouTube (handle, số video, ảnh)', myYt?.platform === 'YouTube' && myYt?.handle === '@kenhmot' && myYt?.videoCount === 520
  && !!myYt?.thumbnailUrl, my?.socials);
await sleep(300);
const note = ((await call(holder.cookie, 'GET', '/api/notifications?take=20')).body?.items ?? []).find((n: any) => n.title?.includes('kênh YouTube'));
ok('Người giữ nhận chuông bàn giao → đích youtube_channel', note?.target?.type === 'youtube_channel' && note?.target?.id === a.id, note);

// ---------------- Tách khỏi Facebook ----------------
const F = '/api/assets/social/facebook/accounts';
ok('ID kênh YouTube qua route Facebook → 404 (chi tiết, sửa, token, đồng bộ, bàn giao, thu hồi, trạng thái)',
  (await call(H, 'GET', `${F}/${a.id}`)).status === 404
  && (await call(H, 'PUT', `${F}/${a.id}`, { name: 'x', externalId: null, loginHint: null, ownerDepartmentId: null, note: null })).status === 404
  && (await call(H, 'PUT', `${F}/${a.id}/token`, { token: 'EAAGabc' })).status === 404 && (await call(H, 'POST', `${F}/${a.id}/sync`)).status === 404
  && (await call(H, 'POST', `${F}/${b.id}/assign`, { employeeId: outsider.e.id, note: null })).status === 404
  && (await call(H, 'POST', `${F}/${a.id}/return`, { note: null })).status === 404
  && (await call(H, 'POST', `${F}/${a.id}/status`, { status: 'Disabled' })).status === 404);
const fbList = (await call(H, 'GET', F)).body;
ok('Danh sách BM Facebook không có kênh YouTube', Array.isArray(fbList) && !fbList.some((x: any) => x.id === a.id || x.id === b.id), fbList);
const fbPages = await call(holder.cookie, 'GET', '/api/assets/social/facebook/pages');
ok('Người chỉ giữ kênh YouTube không có trang Facebook để đăng', fbPages.status === 200 ? fbPages.body.length === 0 : fbPages.status === 403, fbPages);
const fbPost = await call(holder.cookie, 'POST', '/api/assets/social/facebook/posts', { message: 'x', link: null, pageIds: [], mediaIds: [], scheduledAt: null });
ok('Giữ kênh YouTube không đăng được bài Facebook', fbPost.status === 403 || fbPost.status === 400, fbPost);

// ---------------- Đồng bộ lần 2: không trùng, video bị xoá / video mới ----------------
console.log('… đợi 61 giây hết chặn bấm dồn');
await sleep(61_000);
fake.removeB = true;
fake.extraA = true;
const sB = await call(H, 'POST', `${Y}/${b.id}/sync`);
const vb2 = (await videos(H, b.id)).body;
ok('Đồng bộ lần 2: video bị xoá trên YouTube bỏ khỏi DB, không trùng', sB.status === 200 && vb2.total === 2 && !vb2.items.some((v: any) => v.videoId === vid('b', 2))
  && new Set(vb2.items.map((v: any) => v.videoId)).size === 2 && sB.body.channel.videoCount === 2, vb2.items);
const sA = await call(holder.cookie, 'POST', `${Y}/${a.id}/sync`);
const va2 = await allVideoIds(a.id);
ok('Người giữ đồng bộ: video mới lên đầu, vẫn 500 video (bỏ video cũ nhất), không trùng', sA.status === 200 && va2.total === 500
  && va2.ids[0] === vid('anew', 1) && !va2.ids.includes(vid('a', 20)) && new Set(va2.ids).size === 500 && sA.body.channel.videoCount === 521, va2.ids.slice(0, 2));
ok('Đồng bộ lại ngay → 409', (await call(H, 'POST', `${Y}/${a.id}/sync`)).status === 409);

// ---------------- Hết quota ----------------
fake.quota = true;
const cC = await call(H, 'POST', Y, { channel: C, name: `Kênh quota ${stamp}`, loginHint: null, ownerDepartmentId: null, note: null });
ok('Thêm kênh bằng ID khi hết quota → vẫn lưu, SyncError "hết hạn mức", chưa có số liệu', cC.status === 200 && /hết hạn mức/.test(cC.body.channel.syncError ?? '')
  && cC.body.channel.videoCount === null && cC.body.channel.syncedAt === null, cC.body.channel);
const hQuota = await bad('@kenhmoi');
ok('Thêm bằng handle khi hết quota → 400 báo hết hạn mức', hQuota.status === 400 && /hết hạn mức/.test(hQuota.body?.errors?.channel?.[0] ?? ''), hQuota.body);
const syncedBefore = sA.body.channel.syncedAt;
console.log('… đợi 61 giây hết chặn bấm dồn');
await sleep(61_000);
const qA = await call(H, 'POST', `${Y}/${a.id}/sync`);
ok('Hết quota khi đồng bộ → SyncError, giữ số liệu + giờ đồng bộ cũ', qA.status === 200 && /hết hạn mức/.test(qA.body.channel.syncError ?? '')
  && qA.body.channel.videoCount === 521 && qA.body.channel.syncedAt === syncedBefore, qA.body.channel);
ok('Hết quota: video cũ còn nguyên', (await videos(H, a.id)).body.total === 500);
const listQ = (await call(H, 'GET', Y)).body;
ok('Danh sách báo kênh đồng bộ lỗi', listQ.items.find((x: any) => x.id === a.id)?.syncError?.includes('hết hạn mức'), listQ.items);
fake.quota = false;

// ---------------- Đổi ID kênh ----------------
const ch = await call(H, 'PUT', `${Y}/${b.id}`, { channel: `https://www.youtube.com/channel/${D}`, name: `Kênh podcast ${stamp}`, loginHint: null,
  ownerDepartmentId: null, note: null });
const vbD = (await videos(H, b.id)).body;
ok('Đổi sang kênh khác → xoá số liệu + video kênh cũ, đồng bộ kênh mới', ch.status === 200 && ch.body.channel.channelId === D && ch.body.channel.title === 'Kênh Mới'
  && ch.body.channel.subscriberCount === 12400 && vbD.total === 1 && vbD.items[0].videoId === vid('d', 1), { c: ch.body?.channel, v: vbD.items });
const same = await call(H, 'PUT', `${Y}/${a.id}`, { channel: '@KenhMot', name: `Kênh truyền thông ${stamp}`, loginHint: null, ownerDepartmentId: dept, note: null });
ok('Sửa giữ nguyên kênh (handle hoa / thường) → không xoá video', same.status === 200 && (await videos(H, a.id)).body.total === 500, same.body);
ok('Sửa sang ID kênh đang dùng ở kênh khác → 400', (await call(H, 'PUT', `${Y}/${a.id}`, { channel: D, name: 'x', loginHint: null, ownerDepartmentId: null,
  note: null })).status === 400);

// ---------------- TEST-301: ảnh bìa + số liệu theo ngày + mức tăng 7 ngày ----------------
const vnDay = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const today = vnDay();
const l301 = (await call(H, 'GET', Y)).body.items;
const a301 = l301.find((x: any) => x.id === a.id), b301 = l301.find((x: any) => x.id === b.id);
ok('[TEST-301] Ảnh bìa https lưu từ brandingSettings; link javascript: bị bỏ', a301?.bannerUrl === 'https://yt3.example/kenhmot/banner'
  && b301 && b301.bannerUrl === null, { a: a301?.bannerUrl, b: b301?.bannerUrl });
ok('[TEST-301] channels.list gọi kèm brandingSettings (vẫn 1 lệnh)', fake.calls.some((c) => /channels\?part=snippet,statistics,contentDetails,brandingSettings&/.test(c)));
const st1 = await call(H, 'GET', `${Y}/${a.id}/stats`);
ok('[TEST-301] /stats: đồng bộ nhiều lần trong ngày → 1 dòng hôm nay, số liệu lần thành công cuối', st1.status === 200 && st1.body.length === 1
  && st1.body[0].date === today && st1.body[0].subscriberCount === 12400 && st1.body[0].videoCount === 521, st1.body);
ok('[TEST-301] Chưa đủ 7 ngày lịch sử → mức tăng null', a301?.subscriberGrowth7d === null && a301?.viewGrowth7d === null && a301?.videoGrowth7d === null, a301);
ok('[TEST-301] /stats: người giữ xem được, người ngoài 404', (await call(holder.cookie, 'GET', `${Y}/${a.id}/stats`)).status === 200
  && (await call(outsider.cookie, 'GET', `${Y}/${a.id}/stats`)).status === 404);
const stB = (await call(H, 'GET', `${Y}/${b.id}/stats`)).body ?? [];
ok('[TEST-301] Đổi sang kênh khác → lịch sử kênh cũ (ẩn số đăng ký) bị xoá, chỉ còn số liệu kênh mới', stB.length === 1 && stB[0].subscriberCount === 12400
  && stB[0].videoCount === 1, stB);
if (PG) {
  const sql = (q: string) => $`docker exec ${PG} psql -U e2e -d e2e -tAc ${q}`.text();
  const views = st1.body[0].viewCount as number;
  const ins = (day: string, subs: number, v: number, vids: number) =>
    sql(`insert into assets.social_youtube_channel_stats ("Id","AccountId","Date","SubscriberCount","ViewCount","VideoCount") values (gen_random_uuid(),'${a.id}','${day}',${subs},${v},${vids})`);
  await ins(vnDay(-20), 11000, views - 5000, 500);
  await ins(vnDay(-8), 12000, views - 1000, 515);
  await ins(vnDay(-3), 12300, views - 200, 520);
  const g = (await call(H, 'GET', Y)).body.items.find((x: any) => x.id === a.id);
  ok('[TEST-301] Mức tăng 7 ngày = hiện tại − ngày muộn nhất cách ≥ 7 ngày (bỏ ngày −3, −20)', g?.subscriberGrowth7d === 400 && g?.viewGrowth7d === 1000
    && g?.videoGrowth7d === 6, g);
  const d = (await call(holder.cookie, 'GET', `${Y}/${a.id}`)).body?.channel;
  ok('[TEST-301] Chi tiết kênh (người giữ) cũng có mức tăng', d?.subscriberGrowth7d === 400, d);
  const s30 = (await call(H, 'GET', `${Y}/${a.id}/stats?days=30`)).body;
  const s10 = (await call(H, 'GET', `${Y}/${a.id}/stats?days=10`)).body;
  ok('[TEST-301] /stats?days=: tăng dần theo ngày, cắt đúng khoảng', s30.length === 4 && s30[0].date === vnDay(-20) && s30.at(-1).date === today
    && s10.length === 3 && s10[0].date === vnDay(-8), { s30, s10 });
  await sql(`delete from assets.social_youtube_channel_stats where "Date" = '${vnDay(-8)}' and "AccountId" = '${a.id}'`);
  await sql(`update assets.social_youtube_channel_stats set "Date" = '${vnDay(-16)}' where "Date" = '${vnDay(-20)}' and "AccountId" = '${a.id}'`);
  const g2 = (await call(H, 'GET', Y)).body.items.find((x: any) => x.id === a.id);
  ok('[TEST-301] Mốc cũ hơn 14 ngày (kênh lâu không có dữ liệu) → không tính mức tăng', g2?.subscriberGrowth7d === null, g2);
  // Câu SQL khởi tạo lịch sử trong migration AssetsYouTubeBannerStats (chạy lại trên kênh b sau khi xoá lịch sử của nó)
  await sql(`delete from assets.social_youtube_channel_stats where "AccountId" = '${b.id}'`);
  await sql(`INSERT INTO assets.social_youtube_channel_stats ("Id", "AccountId", "Date", "SubscriberCount", "ViewCount", "VideoCount")
    SELECT gen_random_uuid(), c."AccountId", (c."SyncedAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, c."SubscriberCount", c."ViewCount", c."VideoCount"
    FROM assets.social_youtube_channels c WHERE c."SyncedAt" IS NOT NULL ON CONFLICT DO NOTHING`);
  const seeded = (await sql(`select "Date" || '|' || "VideoCount" from assets.social_youtube_channel_stats where "AccountId" = '${b.id}'`)).trim();
  ok('[TEST-301] SQL khởi tạo của migration: kênh đã đồng bộ → 1 dòng ngày giờ VN của lần đồng bộ, kênh đã có dòng không trùng', seeded === `${today}|1`, seeded);
} else console.log('(bỏ qua mức tăng 7 ngày / SQL migration — đặt PG_CONTAINER)');

// ---------------- Thu hồi / ngừng dùng ----------------
const dis1 = await call(H, 'POST', `${Y}/${a.id}/status`, { status: 'Disabled' });
ok('Ngừng dùng kênh đang có người giữ → 409 (phải thu hồi trước)', dis1.status === 409 && /thu hồi/.test(dis1.body?.detail ?? ''), dis1.body);
const ret = await call(H, 'POST', `${Y}/${a.id}/return`, { note: 'Nghỉ việc' });
ok('Thu hồi kênh → người giữ không còn xem được (404)', ret.status === 200 && ret.body.channel.holderEmployeeId === null && ret.body.history[0].returnedAt
  && (await call(holder.cookie, 'GET', `${Y}/${a.id}`)).status === 404, ret.body);
ok('Thu hồi kênh chưa giao → 409', (await call(H, 'POST', `${Y}/${a.id}/return`, { note: null })).status === 409);
const dis2 = await call(H, 'POST', `${Y}/${a.id}/status`, { status: 'Disabled' });
ok('Ngừng dùng → không đồng bộ / bàn giao được', dis2.status === 200 && dis2.body.channel.status === 'Disabled' && dis2.body.canSync === false
  && (await call(H, 'POST', `${Y}/${a.id}/sync`)).status === 409
  && (await call(H, 'POST', `${Y}/${a.id}/assign`, { employeeId: holder.e.id, note: null })).status === 409, dis2.body);
ok('Dùng lại kênh', (await call(H, 'POST', `${Y}/${a.id}/status`, { status: 'Active' })).body?.channel?.status === 'Active');

// ---------------- Khoá YouTube ----------------
ok('Khoá YouTube chỉ gửi qua header X-Goog-Api-Key, không nằm trong URL', fake.keyInUrl === 0 && fake.noHeader === 0, { keyInUrl: fake.keyInUrl, noHeader: fake.noHeader });
const leak = [JSON.stringify(list0.body), JSON.stringify(cA.body), JSON.stringify(my)].some((s) => s.includes(KEY));
ok('Khoá không lộ ra API', !leak);

// ---------------- Api thiếu khoá (tuỳ chọn) ----------------
if (NOKEY_API) {
  const nk = await login(hr.user, PW, NOKEY_API);
  const l = await call(nk, 'GET', Y, undefined, NOKEY_API);
  ok('[thiếu khoá] danh sách báo chưa cấu hình khoá, vẫn có kênh cũ', l.status === 200 && l.body.apiKeyConfigured === false && l.body.items.length >= 3, l.body);
  const callsNk = fake.calls.length;
  const h = await call(nk, 'POST', Y, { channel: '@kenhmoi', name: 'X', loginHint: null, ownerDepartmentId: null, note: null }, NOKEY_API);
  ok('[thiếu khoá] thêm bằng handle → 400 "chỉ nhận ID"', h.status === 400 && /chỉ nhận ID/.test(h.body?.errors?.channel?.[0] ?? ''), h.body);
  const E = uc('kenhkhongkhoa');
  const add = await call(nk, 'POST', Y, { channel: E, name: `Kênh không khoá ${stamp}`, loginHint: null, ownerDepartmentId: null, note: null }, NOKEY_API);
  ok('[thiếu khoá] thêm bằng ID UC… → lưu, không đồng bộ, không lỗi', add.status === 200 && add.body.apiKeyConfigured === false && add.body.canSync === false
    && add.body.channel.syncedAt === null && add.body.channel.syncError === null, add.body);
  const sNk = await call(nk, 'POST', `${Y}/${add.body.channel.id}/sync`, undefined, NOKEY_API);
  ok('[thiếu khoá] đồng bộ → 409 "Chưa cấu hình khoá YouTube"', sNk.status === 409 && /Chưa cấu hình khoá YouTube/.test(sNk.body?.detail ?? ''), sNk.body);
  // Danh mục nhân viên cache trong từng tiến trình Api (TEST-245, TTL 5 phút) → tạo nhân viên qua chính Api thiếu khoá để nó thấy ngay.
  const nkAdmin = await login(ADMIN_LOGIN, ADMIN_PASSWORD, NOKEY_API);
  const nkEmp = (await call(nkAdmin, 'POST', '/api/org/employees', { code: `YK${stamp}`, fullName: 'Người Nhận Kênh', email: `e2e.yt.nk.${stamp}@officehub-e2e.vn`,
    phone: null, dateOfBirth: null, departmentId: dept, positionId: pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null },
    NOKEY_API)).body?.employee;
  const asg = await call(nk, 'POST', `${Y}/${add.body.channel.id}/assign`, { employeeId: nkEmp?.id, note: null }, NOKEY_API);
  ok('[thiếu khoá] bàn giao được', asg.status === 200 && asg.body.channel.holderEmployeeId === nkEmp.id, asg.body);
  ok('[thiếu khoá] không gọi YouTube', fake.calls.length === callsNk, fake.calls.slice(callsNk));
} else console.log('(bỏ qua phần thiếu khoá — đặt NOKEY_API_URL để chạy)');

// ---------------- Khoá YouTube trên web (TEST-298) ----------------
{
  // Phần thiếu khoá ở trên đăng nhập admin ở Api thứ hai → phiên admin cũ đã hết (một thiết bị mỗi lúc): đăng nhập lại.
  const adm = NOKEY_API ? await login(ADMIN_LOGIN, ADMIN_PASSWORD) : admin;
  const S = '/api/system/settings/youtube';
  const env0 = await call(adm, 'GET', S);
  ok('[web] chưa lưu: nguồn .env, đã có khoá, không trả giá trị', env0.status === 200 && env0.body.source === 'env' && env0.body.secrets.apiKey === true
    && Object.keys(env0.body.values).length === 0 && !env0.text.includes(KEY), env0.body);
  const forbidden = await Promise.all([[H, 'GET'], [H, 'PUT'], [H, 'DELETE'], [H, 'POST'], [holder.cookie, 'GET'], [holder.cookie, 'PUT']].map(([c, m]) =>
    call(c, m, m === 'POST' ? `${S}/test` : S, m === 'PUT' ? { values: {}, secrets: { apiKey: WEB_KEY } } : m === 'POST' ? {} : undefined)));
  ok('[web] HR / nhân viên → 403 (xem, lưu, xoá, kiểm tra)', forbidden.every((r) => r.status === 403), forbidden.map((r) => r.status));
  ok('[web] vẫn chưa lưu sau các lần bị chặn', (await call(adm, 'GET', S)).body.source === 'env');
  const blank = await call(adm, 'PUT', S, { values: {}, secrets: { apiKey: '' } });
  ok('[web] lưu lần đầu để trống → 400 (không chép ngầm khoá .env)', blank.status === 400 && !!blank.body?.errors?.apiKey, blank.body);
  const bad = await call(adm, 'PUT', S, { values: {}, secrets: { apiKey: 'khoá sai định dạng' } });
  ok('[web] khoá sai định dạng → 400', bad.status === 400 && !!bad.body?.errors?.apiKey, bad.body);
  const tEnv = await call(adm, 'POST', `${S}/test`, {});
  ok('[web] Kiểm tra khoá .env → đạt', tEnv.status === 200 && tEnv.body.ok === true && /\.env/.test(tEnv.body.message) && fake.lastKey === KEY, tEnv.body);
  ok('[web] Kiểm tra dùng channels.list, không search.list', /\/channels\?part=id&id=UC/.test(fake.calls.at(-1) ?? '')
    && !fake.calls.some((c) => c.includes('/search')), fake.calls.at(-1));

  // ---- TEST-299: quyền hạn của khoá (dò bằng cách gọi thử) ----
  const scopeOf = (r: { body: any }) => r.body?.keyScope;
  const st = (r: { body: any }, api: string) => scopeOf(r)?.apis?.find((a: any) => a.api === api)?.status;
  const sc0 = scopeOf(tEnv);
  ok('[quyền] khoá chỉ gọi được YouTube → "Không phát hiện quyền thừa", YouTube Gọi được, 3 API bị khoá chặn', sc0?.verdict === 'ok'
    && /Không phát hiện quyền thừa/.test(sc0.summary) && st(tEnv, 'youtube') === 'Allowed'
    && ['gemini', 'translate', 'places'].every((a) => st(tEnv, a) === 'KeyBlocked') && sc0.apis.every((a: any) => !!a.label && !!a.call)
    && sc0.consoleUrl === 'https://console.cloud.google.com/apis/credentials' && sc0.notes.some((n: string) => /không xác định được từ đây/.test(n)), sc0);
  ok('[quyền] dò bằng header, đúng khoá đang hiệu lực, không có key trong URL, Places có field mask id',
    probe.calls.length === 3 && probe.calls.every((c) => c.key === KEY && !/key=/i.test(c.path))
    && probe.calls.find((c) => c.path.startsWith('/probe/places/'))?.fieldMask === 'id'
    && probe.calls.some((c) => c.path === '/probe/gemini/v1beta/models?pageSize=1'), probe.calls);
  ok('[quyền] phản hồi không chứa khoá / nguyên văn lỗi Google', !tEnv.text.includes(KEY) && !tEnv.text.includes('Google says no'), tEnv.text.slice(0, 300));

  probe.mode.gemini = 'allow';
  const tAllow = await call(adm, 'POST', `${S}/test`, {});
  ok('[quyền] khoá gọi được thêm Gemini → cảnh báo nêu đúng tên', scopeOf(tAllow)?.verdict === 'warning' && st(tAllow, 'gemini') === 'Allowed'
    && /Gemini/.test(scopeOf(tAllow).summary) && !/Translation|Places/.test(scopeOf(tAllow).summary) && /chỉ còn YouTube Data API v3/.test(scopeOf(tAllow).summary),
  scopeOf(tAllow));
  probe.mode.gemini = 'blocked';
  probe.mode.translate = 'disabled';
  const tDis = await call(adm, 'POST', `${S}/test`, {});
  ok('[quyền] API chưa bật trên project → không báo là khoá đã giới hạn', scopeOf(tDis)?.verdict === 'info' && st(tDis, 'translate') === 'ServiceDisabled'
    && !/Không phát hiện quyền thừa/.test(scopeOf(tDis).summary) && scopeOf(tDis).notes.some((n: string) => /Translation.*chưa bật/.test(n)), scopeOf(tDis));
  probe.mode.translate = 'html500';
  probe.mode.places = 'timeout';
  const t0 = Date.now();
  const tErr = await call(adm, 'POST', `${S}/test`, {});
  const took = Date.now() - t0;
  ok('[quyền] một API lỗi 500 / quá giờ → Không xác định được, API còn lại vẫn có kết quả, không chờ quá timeout', tErr.body?.ok === true
    && st(tErr, 'translate') === 'Unknown' && st(tErr, 'places') === 'Unknown' && st(tErr, 'gemini') === 'KeyBlocked' && scopeOf(tErr).verdict === 'info'
    && took < 8500, { took, scope: scopeOf(tErr) });
  probe.mode.translate = 'blocked';
  probe.mode.places = 'blocked';

  // Khoá trên web ưu tiên hơn .env: YouTube giả chỉ nhận khoá web → lưu xong dùng được ngay (không khởi động lại).
  fake.keys = new Set([WEB_KEY]);
  const saved = await call(adm, 'PUT', S, { values: {}, secrets: { apiKey: ` ${WEB_KEY} ` } });
  ok('[web] lưu khoá → nguồn db, có người + giờ sửa, không trả khoá', saved.status === 200 && saved.body.source === 'db' && saved.body.secrets.apiKey === true
    && !!saved.body.updatedAt && !!saved.body.updatedBy && !saved.text.includes(WEB_KEY), saved.body);
  const tWeb = await call(adm, 'POST', `${S}/test`, {});
  ok('[web] Kiểm tra ngay sau khi lưu → đạt bằng khoá web', tWeb.body?.ok === true && /trên trang/.test(tWeb.body.message) && fake.lastKey === WEB_KEY, tWeb.body);
  const addWeb = await call(H, 'POST', Y, { channel: '@kenhweb', name: `Kênh khoá web ${stamp}`, loginHint: null, ownerDepartmentId: null, note: null });
  ok('[web] thêm kênh bằng @handle + đồng bộ ngay bằng khoá web', addWeb.status === 200 && addWeb.body.channel.syncError === null && !!addWeb.body.channel.syncedAt
    && fake.lastKey === WEB_KEY, addWeb.body);
  const keep = await call(adm, 'PUT', S, { values: {}, secrets: {} });
  ok('[web] đã lưu rồi, để trống → giữ khoá cũ', keep.status === 200 && (await call(adm, 'POST', `${S}/test`, {})).body?.ok === true && fake.lastKey === WEB_KEY, keep.body);
  ok('[web] xoá khoá đang lưu (clearSecrets) → 400', (await call(adm, 'PUT', S, { values: {}, clearSecrets: ['apiKey'] })).status === 400);

  // Nút Kiểm tra: khoá sai, hết quota
  await call(adm, 'PUT', S, { values: {}, secrets: { apiKey: WRONG_KEY } });
  const tWrong = await call(adm, 'POST', `${S}/test`, {});
  ok('[web] Kiểm tra khoá sai → báo không hợp lệ', tWrong.body?.ok === false && /không hợp lệ/.test(tWrong.body.message) && !tWrong.text.includes(WRONG_KEY), tWrong.body);
  ok('[quyền] khoá sai → không dò tiếp (không có keyScope, không gọi API dò)', !scopeOf(tWrong) && !probe.calls.some((c) => c.key === WRONG_KEY),
    { scope: scopeOf(tWrong), calls: probe.calls.length });
  await call(adm, 'PUT', S, { values: {}, secrets: { apiKey: WEB_KEY } });
  fake.quota = true;
  const tQuota = await call(adm, 'POST', `${S}/test`, {});
  fake.quota = false;
  ok('[web] Kiểm tra khi hết quota → báo hết hạn mức', tQuota.body?.ok === false && /hạn mức/.test(tQuota.body.message), tQuota.body);

  // Không lộ: lịch sử sửa, DB
  const hist = await call(adm, 'GET', '/api/audit/changes?entity=SystemSetting&take=50');
  ok('[web] lịch sử sửa có dòng YouTube, không chứa khoá', hist.status === 200 && hist.text.includes('YouTube')
    && ![WEB_KEY, WRONG_KEY, KEY].some((k) => hist.text.includes(k)), hist.text.slice(0, 500));
  if (PG) {
    const row = await $`docker exec ${PG} psql -U e2e -d e2e -tAc ${`select coalesce("SecretsEncrypted", '') || ' | ' || "ValuesJson" from settings.system_settings where "Group" = 'youtube'`}`.text();
    ok('[web] bí mật trong DB đã mã hoá', row.trim().length > 0 && !row.includes(WEB_KEY), row);
  } else console.log('(bỏ qua kiểm tra DB — đặt PG_CONTAINER)');

  // Xoá khoá trên web → về .env ngay
  fake.keys = new Set([KEY]);
  const reset = await call(adm, 'DELETE', S);
  const tBack = await call(adm, 'POST', `${S}/test`, {});
  ok('[web] Dùng lại .env → nguồn .env, Kiểm tra đạt bằng khoá .env', reset.status === 200 && reset.body.source === 'env' && tBack.body?.ok === true
    && fake.lastKey === KEY, { reset: reset.body, tBack: tBack.body });

  // Api không có khoá .env: chưa cấu hình → lưu trên web → có khoá ngay → xoá → lại chưa cấu hình
  if (NOKEY_API) {
    const nkAdmin = await login(ADMIN_LOGIN, ADMIN_PASSWORD, NOKEY_API);
    const nkHr = await login(hr.user, PW, NOKEY_API);
    const g0 = await call(nkAdmin, 'GET', S, undefined, NOKEY_API);
    const t0 = await call(nkAdmin, 'POST', `${S}/test`, {}, NOKEY_API);
    ok('[web, không .env] chưa có khoá: secrets.apiKey = false, Kiểm tra báo chưa cấu hình', g0.body?.source === 'env' && g0.body.secrets.apiKey === false
      && t0.body?.ok === false && /Chưa cấu hình khoá YouTube/.test(t0.body.message), { g0: g0.body, t0: t0.body });
    fake.keys = new Set([WEB_KEY]);
    await call(nkAdmin, 'PUT', S, { values: {}, secrets: { apiKey: WEB_KEY } }, NOKEY_API);
    const l1 = await call(nkHr, 'GET', Y, undefined, NOKEY_API);
    ok('[web, không .env] lưu khoá → danh sách kênh có khoá ngay (không khởi động lại)', l1.body?.apiKeyConfigured === true, l1.body?.apiKeyConfigured);
    await call(nkAdmin, 'DELETE', S, undefined, NOKEY_API);
    const l2 = await call(nkHr, 'GET', Y, undefined, NOKEY_API);
    ok('[web, không .env] xoá khoá → lại báo chưa cấu hình', l2.body?.apiKeyConfigured === false, l2.body?.apiKeyConfigured);
    fake.keys = new Set([KEY]);
  }
}

server.stop(true);
console.log(`\n${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
