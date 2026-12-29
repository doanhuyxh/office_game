// E2E giao diện TEST-349 (Chrome headless): thanh thao tác khi chọn nhiều việc ở tab Công việc — chọn 1 / 3 việc ở Cột và Danh sách,
// hộp thoại + menu, Bỏ chọn, hiệu ứng trượt / phóng số, giảm chuyển động, 375px, tương phản chữ khi thường / hover / focus
// trên 4 bảng màu (gồm 1 tự chỉnh) × sáng / tối (ngưỡng đạt 3.5:1, in ra mức thấp nhất). TẠO DỮ LIỆU THẬT → CHỈ DB tạm trống (không cần S3, không cần Realtime).
// Dựng (Git Bash, gốc repo). .env nạp NoClobber → PHẢI đè đủ biến dịch vụ ngoài như dưới:
//   docker run -d --name e2e349-pg -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -e POSTGRES_DB=e2e -p 127.0.0.1:15449:5432 postgres:17-alpine
//   (cd backend && env ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://localhost:5349 \
//     "ConnectionStrings__Default=Host=127.0.0.1;Port=15449;Database=e2e;Username=e2e;Password=e2e" Database__MigrateOnStartup=true \
//     App__BaseUrl=http://localhost:5179 Seed__AdminEmail=admin@officehub-e2e.vn Seed__AdminPassword=E2e349-Admin-2026 \
//     Encryption__Key=BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc= Encryption__PreviousKeys= \
//     S3__Region=us-east-1 S3__ServiceUrl=http://127.0.0.1:9 S3__ForcePathStyle=true S3__AccessKey=e2e S3__SecretKey=e2esecret123 \
//     S3__BucketFiles=e2e-files S3__KeyPrefix=e2e/ S3__BucketBackup= S3__BucketWeb= \
//     Smtp__Host=127.0.0.1 Smtp__Port=1 Smtp__UseSsl=false Smtp__Username= Smtp__Password= Smtp__FromEmail=e2e@officehub-e2e.vn \
//     Smtp__CheckCertificateRevocation=false Chat__InternalKey=e2e349-internal-key-0123456789abcdefgh \
//     Chat__McpToRealtimeKey= Chat__RealtimeToApiKey= Chat__McpToApiKey= Telegram__ApiUrl=http://127.0.0.1:9 Firebase__CredentialsPath= \
//     YouTube__ApiKey= LiveKit__Url= LiveKit__ApiKey= LiveKit__ApiSecret= LiveKit__ApiUrl= Seq__Url= Seq__ApiKey= Sentry__Dsn= \
//     SystemTools__LogsUrl= SystemTools__MailUrl= dotnet run --project src/OfficeHub.Api --no-launch-profile)
//   (cd frontend && VITE_API_TARGET=http://localhost:5349 bunx vite --port 5179 --strictPort)
// Chạy:
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5349 BASE_URL=http://localhost:5179 ADMIN_LOGIN=admin@officehub-e2e.vn \
//     ADMIN_PASSWORD=E2e349-Admin-2026 SHOTS_DIR=<thư mục ảnh, tuỳ chọn> bun scripts/dev/task-bulk-bar-ui-e2e.ts
// Xong: dừng Api + Vite, docker rm -f e2e349-pg.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5349';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const WORK = mkdtempSync(join(tmpdir(), 'officehub-bulk-bar-'));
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
const pos = await json(admin, 'POST', '/api/org/positions', { name: `NV ${stamp}`, level: 7, financePermissions: 0 });
const dept = await json(admin, 'POST', '/api/org/departments', { name: `Đội ${stamp}`, code: `D${stamp}` });
const user = `e2e.pm.${stamp}`;
const emp = (await json(admin, 'POST', '/api/org/employees', { code: `P${stamp}`, fullName: 'Quản Lý Thử', email: `${user}@e2e.test`, phone: null, dateOfBirth: null, departmentId: dept, positionId: pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).employee;
const acc = await json(admin, 'POST', `/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee', 'manager'], userName: user });
let c = await login(user, acc.tempPassword);
await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
c = await login(user, PW);
const created = await json(c, 'POST', '/api/projects', { code: `UI${stamp}`.toUpperCase(), name: `Thanh chọn nhiều ${stamp}`, kind: 'Internal', sequential: false, memberIds: [] });
const P = created?.id ?? created;
const cols = (await json(c, 'GET', `/api/projects/${P}`)).columns;
for (const [i, t] of ['Soạn hợp đồng', 'Kiểm thử đăng nhập', 'Cập nhật tài liệu', 'Thiết kế màn hình', 'Sửa lỗi báo cáo', 'Họp khách hàng'].entries())
  await json(c, 'POST', `/api/projects/${P}/tasks`, { title: t, columnId: cols[i % 3].id });

const br = await launch(Number(process.env.CDP_PORT ?? 9349), join(WORK, 'chrome'), 1280, 800);
const { evalJs, send, sleep } = br;
const q = (id: string) => `document.querySelector('[data-testid="${id}"]')`;
const click = async (id: string, i = 0) => { await evalJs(`document.querySelectorAll('[data-testid="${id}"]')[${i}].click()`); await sleep(400); };
const esc = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(500); };
const press = async (id: string) => {
  const p = await evalJs(`(()=>{const r=${q(id)}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p });
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 });
  await sleep(500);
};
await br.login(user, PW);
const media = (scheme: string, reduce = false) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }, { name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
const open = async (theme: string, palette: string, view = 'board') => {
  await media(theme);
  await evalJs(`localStorage.setItem('officehub:theme','${theme}');localStorage.setItem('officehub:palette','${palette}');localStorage.setItem('officehub:palette-custom',JSON.stringify({name:'Vàng thử',seeds:{primary:'#facc15',surface:'#facc15',tint:3,radius:0.625}}));localStorage.setItem('officehub:projects.taskView','${view}')`);
  const st = await evalJs(`fetch('/api/me/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({theme:{mode:'${theme}',palette:'${palette}',custom:{name:'Vàng thử',seeds:{primary:'#facc15',surface:'#facc15',tint:3,radius:0.625}}}})}).then(r=>r.status)`); if (st !== 200) console.log('pref', st);
  await br.go(`${BASE}/projects/${P}`, 1000);
  for (let i = 0; i < 60 && !(await evalJs(`!!document.querySelector('[data-testid="task-check"]')`)); i++) await sleep(300);
};
const count = () => evalJs(`${q('bulk-count')}?.textContent`);
const BUTTONS = ['bulk-clear', 'bulk-move', 'bulk-assign', 'bulk-due-btn', 'bulk-follow-menu', 'bulk-more'];
const colors = (id: string) => evalJs(`(()=>{const bar=${q('bulk-bar')},el=${q(id)};const cv=document.createElement('canvas');cv.width=cv.height=1;const x=cv.getContext('2d',{willReadFrequently:true});
  const paint=(...l)=>{x.clearRect(0,0,1,1);for(const c of l){x.fillStyle=c;x.fillRect(0,0,1,1)}return [...x.getImageData(0,0,1,1).data].slice(0,3)};
  const lum=(c)=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
  const cr=(a,b)=>{const [h,l]=[lum(a),lum(b)].sort((m,n)=>n-m);return (h+.05)/(l+.05)};
  const barBg=getComputedStyle(bar).backgroundColor,s=getComputedStyle(el);const bg=paint(barBg,s.backgroundColor);
  return {text:cr(paint(s.color),bg),bgChange:cr(bg,paint(barBg)),shadow:s.boxShadow,barBg}})()`);

for (const view of ['board', 'list']) {
  await open('light', 'default', view);
  ok(`${view}: chưa chọn thì không có thanh`, !(await evalJs(`!!${q('bulk-bar')}`)));
  const idx = `[...document.querySelectorAll('[data-testid="task-check"]')]`;
  await evalJs(`${idx}[0].click()`);
  const anim = await evalJs(`new Promise(r=>requestAnimationFrame(()=>r(document.getAnimations().filter(a=>a.animationName).map(a=>[a.effect.target.dataset.testid ?? a.effect.target.textContent, a.effect.getTiming().duration]))))`);
  ok(`${view}: thanh trượt lên 300ms, số phóng 200ms`, anim.some((a: any) => a[0] === 'bulk-bar' && a[1] === 300) && anim.some((a: any) => a[0] === '1' && a[1] === 200), anim);
  await sleep(500);
  ok(`${view}: chọn 1 việc`, (await count()) === 'Đã chọn 1 việc', await count());
  await evalJs(`${idx}[1].click()`); await evalJs(`${idx}[2].click()`); await sleep(500);
  ok(`${view}: chọn 3 việc`, (await count()) === 'Đã chọn 3 việc', await count());
  for (const [btn, sel] of [['bulk-move', '[role="dialog"]'], ['bulk-assign', '[role="dialog"]'], ['bulk-due-btn', '[role="dialog"]']]) {
    await click(btn); ok(`${view}: ${btn} mở hộp thoại`, await evalJs(`!!document.querySelector('${sel}')`)); await esc();
  }
  await press('bulk-follow-menu'); ok(`${view}: menu Theo dõi`, await evalJs(`!!${q('bulk-follow')} && !!${q('bulk-unfollow')}`)); await esc();
  await press('bulk-more'); ok(`${view}: menu ⋯`, await evalJs(`!!${q('bulk-delete')}`)); await esc();
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
  await br.shot(`${SHOTS}/${view}-light.png`);
  await click('bulk-clear'); ok(`${view}: Bỏ chọn ẩn thanh`, !(await evalJs(`!!${q('bulk-bar')}`)));
}

const bars = new Set<string>();
for (const palette of ['default', 'forest', 'sunset', 'custom']) for (const theme of ['light', 'dark']) {
  await open(theme, palette);
  for (const i of [0, 1]) await evalJs(`document.querySelectorAll('[data-testid="task-check"]')[${i}].click()`);
  await sleep(600);
  const low: unknown[] = []; let min = 99;
  for (const id of BUTTONS) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await evalJs(`document.activeElement.blur()`); await sleep(250);
    const rest = await colors(id);
    const p = await evalJs(`(()=>{const r=${q(id)}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p }); await sleep(300);
    const hover = await colors(id);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
    await evalJs(`${q(id)}.focus({focusVisible:true})`); await sleep(300);
    const focus = await colors(id);
    bars.add(rest.barBg); min = Math.min(min, rest.text, hover.text);
    if (rest.text < 3.5 || hover.text < 3.5 || focus.shadow === rest.shadow) low.push([id, rest.text, hover.text, focus.shadow]);
    if (id === 'bulk-assign' && hover.bgChange <= 1.05) low.push([id, 'hover không đổi nền', hover.bgChange]);
  }
  ok(`${palette}/${theme}: chữ đọc rõ khi thường + hover (min ${min.toFixed(2)}:1), có viền focus`, low.length === 0, low);
  await br.shot(`${SHOTS}/p-${palette}-${theme}.png`);
  await evalJs(`${q('bulk-move')}.focus({focusVisible:true})`); await sleep(300);
  await br.shot(`${SHOTS}/f-${palette}-${theme}.png`);
}
ok(`nền thanh đổi theo bảng màu / sáng tối (${bars.size} màu)`, bars.size >= 6, [...bars]);

await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 740, deviceScaleFactor: 2, mobile: true });
for (const view of ['board', 'list']) {
  await open('light', 'default', view);
  for (const i of [0, 1]) await evalJs(`document.querySelectorAll('[data-testid="task-check"]')[${i}].click()`);
  await sleep(600);
  const without = await evalJs(`(()=>{const b=${q('bulk-bar')};b.style.display='none';const w=document.documentElement.scrollWidth;b.style.display='';return w})()`);
  console.log('375px: bề rộng trang khi ẩn thanh', without);
  const m = await evalJs(`(()=>{const b=${q('bulk-bar')},r=b.getBoundingClientRect();return {page:document.documentElement.scrollWidth,sw:b.scrollWidth,cw:b.clientWidth,out:[...b.querySelectorAll('button')].filter(e=>{const x=e.getBoundingClientRect();return x.left<r.left||x.right>r.right}).length,left:r.left,right:r.right}})()`);
  ok(`375px ${view}: không tràn ngang`, m.page <= without && m.sw <= m.cw && m.out === 0 && m.right <= 375, {...m, without});
  await sleep(2500);
  await br.shot(`${SHOTS}/m-${view}.png`);
}
await media('light', true);
await evalJs(`${q('bulk-clear')}.click()`); await sleep(300);
await evalJs(`document.querySelectorAll('[data-testid="task-check"]')[0].click()`);
const red = await evalJs(`new Promise(r=>requestAnimationFrame(()=>r([!!${q('bulk-bar')}, document.getAnimations().filter(a=>a.animationName && ${q('bulk-bar')}.contains(a.effect.target)).length])))`);
ok('giảm chuyển động: không trượt / phóng số', red[0] && red[1] === 0, red);
ok('không lỗi console', br.errors.filter((e) => !/negotiat|502|hub|WebSocket|404/i.test(e)).length === 0, br.errors.slice(0, 5));
br.close();
console.log(`${pass} pass, ${fail} fail — ảnh ở ${SHOTS}`);
process.exit(fail ? 1 : 0);
