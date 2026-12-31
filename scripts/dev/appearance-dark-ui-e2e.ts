// E2E giao diện thông số chế độ tối của bộ màu (TEST-355) — Chrome headless: 2 điều khiển "Chế độ tối" + khung xem thử, chế độ sáng
// không đổi, lưu / đọc lại, tải lại trang (theme-init), ảnh bảng dự án / danh sách / hộp thoại / menu / sidebar ở nền gần đen.
// TẠO TÀI KHOẢN THẬT → CHỈ chạy trên DB tạm (admin seed của DB tạm CHƯA bật 2FA):
//   docker run -d --name e2e-dark-pg -e POSTGRES_DB=e2e -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -p 127.0.0.1:15471:5432 postgres:18-alpine
//   cd backend && ConnectionStrings__Default='Host=127.0.0.1;Port=15471;Database=e2e;Username=e2e;Password=e2e' Smtp__Host=127.0.0.1 Smtp__Port=1 \
//     Telegram__ApiUrl=http://127.0.0.1:9 Firebase__CredentialsPath= Sentry__Dsn= Seq__Url= \
//     Seed__AdminEmail=admindark@officehub.test Seed__AdminPassword=AdminDark123 \
//     ASPNETCORE_URLS=http://localhost:5371 dotnet run --project src/OfficeHub.Api --no-launch-profile
//   cd frontend && VITE_API_TARGET=http://localhost:5371 bunx vite --port 5372 --strictPort
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5371 BASE_URL=http://localhost:5372 ADMIN_LOGIN=admindark@officehub.test \
//     ADMIN_PASSWORD=AdminDark123 [SHOTS_DIR=<thư mục>] bun scripts/dev/appearance-dark-ui-e2e.ts
//   docker rm -f e2e-dark-pg
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5371';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN ?? 'admindark@officehub.test';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'AdminDark123';
const SHOTS = process.env.SHOTS_DIR;
const PW = 'E2e-Dark-2026';
const RUN = Date.now().toString(36).slice(-4).toUpperCase();

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 400) : ''}`);
};

function client() {
  const jar = new Map<string, string>();
  return async (path: string, body?: unknown) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const r = await fetch(API + path, { method: 'POST', headers, body: JSON.stringify(body ?? {}) });
    for (const c of r.headers.getSetCookie()) {
      const kv = c.split(';')[0], i = kv.indexOf('=');
      jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    return { status: r.status, body: (await r.json().catch(() => null)) as any };
  };
}

const admin = client();
const al = await admin('/api/auth/login', { login: ADMIN_LOGIN, password: ADMIN_PASSWORD });
if (al.status !== 200) throw new Error(`Không đăng nhập được admin seed (${al.status}) — DB tạm mới chưa?`);
const setup = await admin('/api/auth/2fa/setup');
await admin('/api/auth/2fa/enable', { code: totp(setup.body.sharedKey) });
const user = `e2e.dark.${RUN.toLowerCase()}`;
const emp = (await admin('/api/org/employees', { code: `NVD${RUN}`, fullName: 'Người Thử Nền Tối', email: `${user}@e2e-dark.vn`,
  phone: null, dateOfBirth: null, departmentId: null, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null })).body?.employee;
if (!emp) throw new Error('Không tạo được nhân viên thử');
const acc = (await admin(`/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
const own = client();
await own('/api/auth/login', { login: user, password: acc.tempPassword });
await own('/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
const today = new Date().toISOString().slice(0, 10);
const project = (await admin('/api/projects', { code: `DK${RUN}`, name: 'Dự án thử nền tối', kind: 'Internal', startOn: today, memberIds: [emp.id], sequential: false })).body as string;
for (const title of ['Rà soát viền thẻ ở nền gần đen', 'Kiểm tra menu và hộp thoại', 'Đối chiếu màu nút với xvps.vn'])
  await admin(`/api/projects/${project}/tasks`, { title, assigneeEmployeeId: emp.id });

const profile = mkdtempSync(join(tmpdir(), 'e2e-dark-'));
const br = await launch(0, profile);
const q = (testid: string) => `document.querySelector('[data-testid="${testid}"]')`;
const until = async (expr: string, ms = 15000) => {
  for (let t = 0; t < ms; t += 250) {
    if (await br.evalJs(expr)) return true;
    await br.sleep(250);
  }
  return false;
};
const click = async (testid: string) => {
  if (!(await until(`!!${q(testid)}`))) throw new Error(`Không thấy ${testid}`);
  await br.evalJs(`${q(testid)}.click()`);
  await br.sleep(400);
};
const type = (selector: string, value: string) => br.evalJs(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});
  e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
const saved = async () => {
  await br.sleep(2200);
  return br.evalJs(`fetch('/api/me/preferences').then(r=>r.json()).then(j=>j.theme)`);
};
const rootVar = (name: string) => br.evalJs(`document.documentElement.style.getPropertyValue('${name}')`);
const rootVars = () => br.evalJs(`document.documentElement.getAttribute('style')`);
const previewVar = (testid: string, name: string) => br.evalJs(`${q(testid)}?.style.getPropertyValue('${name}') ?? null`);
const mode = async (label: string) => {
  await br.evalJs(`[...${q('appearance-dialog')}.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(label)}).click()`);
  await br.sleep(500);
};
const openDialog = async () => {
  await br.evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`);
  const item = `[...document.querySelectorAll('[cmdk-item]')].find(e=>e.textContent.includes('Màu giao diện'))`;
  if (!(await until(`!!${item}`))) throw new Error('Không mở được bảng lệnh');
  await br.evalJs(`${item}.click()`);
  if (!(await until(`!!${q('appearance-dialog')}`))) throw new Error('Không mở được hộp thoại');
  await br.sleep(600);
};
const shot = async (name: string) => { if (SHOTS) await br.shot(join(SHOTS, name)); };
const toOptions = () => br.evalJs(`${q('appearance-dark-options')}.scrollIntoView({block:'end'})`);

try {
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  const status = await br.login(user, PW);
  if (status !== 200) throw new Error(`Đăng nhập trên trình duyệt lỗi ${status}`);
  await br.go(`${BASE}/`, 4000);
  await openDialog();
  await mode('Sáng');
  await type('#appearance-primary', '#7e22ce');
  await type('#appearance-surface', '#7e22ce');
  await type('#appearance-tint', '0');
  await type('#appearance-name', 'Tím xvps');
  await br.sleep(200);
  await click('appearance-apply');
  const lightBefore = await rootVars();
  ok('chế độ sáng: có khung xem thử riêng cho chế độ tối', (await previewVar('appearance-preview-dark', '--background')).startsWith('oklch(0.205 0 '), await previewVar('appearance-preview-dark', '--background'));

  await type('#appearance-dark-depth', '3');
  await click('dark-button-solid');
  ok('khung xem thử tối phản ánh ngay: nền gần đen', (await previewVar('appearance-preview-dark', '--background')).startsWith('oklch(0.145 '));
  ok('khung xem thử tối phản ánh ngay: nút giữ màu đậm, chữ trắng', (await previewVar('appearance-preview-dark', '--primary-foreground')).startsWith('oklch(1 '));
  ok('cảnh báo link khó đọc trên nền tối hiện ra', await br.evalJs(`${q('appearance-dialog')}.querySelector('[role="status"].text-warning')?.textContent.includes('Tự làm sáng') ?? false`));
  await toOptions();
  await shot('sang-hop-thoai.png');
  await click('appearance-update');
  ok('chế độ sáng không đổi sau khi lưu thông số tối', (await rootVars()) === lightBefore);
  const s1 = await saved();
  ok('server lưu darkDepth 3 + solid', s1?.customs?.[0]?.seeds?.darkDepth === 3 && s1.customs[0].seeds.darkButton === 'solid', s1);

  await mode('Tối');
  ok('chế độ tối áp nền / thẻ gần đen', (await rootVar('--background')).startsWith('oklch(0.145 ') && (await rootVar('--card')).startsWith('oklch(0.205 '));
  ok('chế độ tối: không còn khung xem thử phụ', await br.evalJs(`!${q('appearance-preview-dark')}`));
  await toOptions();
  await shot('toi-hop-thoai.png');
  await saved();

  await br.send('Page.reload');
  await br.sleep(150);
  ok('tải lại trang áp nền tối ngay từ đầu (theme-init)', await until(`document.documentElement.style.getPropertyValue('--background').startsWith('oklch(0.145 ')`, 1500));

  await br.go(`${BASE}/projects/${project}`, 5000);
  ok('bảng dự án hiện việc', await until(`document.body.textContent.includes('Rà soát viền thẻ')`));
  await shot('toi-bang-du-an.png');
  await br.evalJs(`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Danh sách').click()`);
  await br.sleep(1500);
  await shot('toi-bang-danh-sach.png');
  await br.evalJs(`[...document.querySelectorAll('p,span,h3,h4,div')].find(e=>e.childElementCount===0&&e.textContent.includes('Kiểm tra menu')).click()`);
  await until(`!!document.querySelector('[role="dialog"]')`);
  await br.sleep(1500);
  await shot('toi-chi-tiet-viec.png');

  await br.go(`${BASE}/projects`, 4000);
  const trigger = await br.evalJs(`(()=>{const b=[...document.querySelectorAll('header button[aria-haspopup="menu"]')].at(-1);if(!b)return null;const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  if (trigger)
    for (const t of ['mousePressed', 'mouseReleased'])
      await br.send('Input.dispatchMouseEvent', { type: t, x: trigger.x, y: trigger.y, button: 'left', clickCount: 1 });
  ok('mở được menu ở header', await until(`!!document.querySelector('[role="menu"]')`, 4000));
  await br.sleep(500);
  await shot('toi-danh-sach-menu.png');
  ok('không lỗi JS', !br.errors.some((e) => /TypeError|ReferenceError|Maximum update/.test(e)), br.errors.slice(0, 3));
} finally {
  br.close();
  await Bun.sleep(1000);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
