// E2E giao diện bảng màu "Thạch anh tím" (TEST-353) — Chrome headless: chọn ở hộp thoại "Màu giao diện" → lưu lên server,
// trình duyệt mới (localStorage trống) đăng nhập lại vẫn giữ, sáng / tối: tương phản nút chính + link ≥ 4,5:1, có vòng focus khi Tab.
// TẠO TÀI KHOẢN THẬT → CHỈ chạy trên DB tạm (admin seed của DB tạm CHƯA bật 2FA):
//   docker run -d --name e2e-pal-pg -e POSTGRES_DB=e2e -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -p 127.0.0.1:15453:5432 postgres:18-alpine
//   cd backend && ConnectionStrings__Default='Host=127.0.0.1;Port=15453;Database=e2e;Username=e2e;Password=e2e' Smtp__Host=127.0.0.1 Smtp__Port=1 \
//     Telegram__ApiUrl=http://127.0.0.1:9 Firebase__CredentialsPath= Sentry__Dsn= Seq__Url= \
//     Seed__AdminEmail=adminpal@officehub.test Seed__AdminPassword=AdminPal123 \
//     ASPNETCORE_URLS=http://localhost:5293 dotnet run --project src/OfficeHub.Api --no-launch-profile
//   cd frontend && VITE_API_TARGET=http://localhost:5293 bunx vite --port 5294 --strictPort
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5293 BASE_URL=http://localhost:5294 ADMIN_LOGIN=adminpal@officehub.test \
//     ADMIN_PASSWORD=AdminPal123 [SHOTS_DIR=<thư mục>] bun scripts/dev/appearance-palette-ui-e2e.ts
//   docker rm -f e2e-pal-pg
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5293';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN ?? 'adminpal@officehub.test';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'AdminPal123';
const SHOTS = process.env.SHOTS_DIR;
const PW = 'E2e-Pal-2026';
const RUN = Date.now().toString(36).slice(-4).toUpperCase();

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 300) : ''}`);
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
const user = `e2e.pal.${RUN.toLowerCase()}`;
const emp = (await admin('/api/org/employees', { code: `NVL${RUN}`, fullName: 'Người Thử Bảng Màu', email: `${user}@e2e-pal.vn`,
  phone: null, dateOfBirth: null, departmentId: null, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null })).body?.employee;
if (!emp) throw new Error('Không tạo được nhân viên thử');
const acc = (await admin(`/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
const own = client();
await own('/api/auth/login', { login: user, password: acc.tempPassword });
await own('/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });

type Br = Awaited<ReturnType<typeof launch>>;
const profiles: string[] = [];
const browsers: Br[] = [];
async function open() {
  const profile = mkdtempSync(join(tmpdir(), 'e2e-pal-'));
  profiles.push(profile);
  const br = await launch(0, profile);
  browsers.push(br);
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  const status = await br.login(user, PW);
  if (status !== 200) throw new Error(`Đăng nhập trên trình duyệt lỗi ${status}`);
  await br.go(`${BASE}/`, 4000);
  return br;
}
const until = async (br: Br, expr: string, ms = 15000) => {
  for (let t = 0; t < ms; t += 250) {
    if (await br.evalJs(expr)) return true;
    await br.sleep(250);
  }
  return false;
};
const saved = (br: Br) => br.evalJs(`fetch('/api/me/preferences').then(r=>r.json()).then(j=>j.theme)`);
const openDialog = async (br: Br) => {
  await br.evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`);
  const item = `[...document.querySelectorAll('[cmdk-item]')].find(e=>e.textContent.includes('Màu giao diện'))`;
  if (!(await until(br, `!!${item}`))) throw new Error('Không mở được bảng lệnh');
  await br.evalJs(`${item}.click()`);
  if (!(await until(br, `!!document.querySelector('[data-testid="appearance-dialog"]')`))) throw new Error('Không mở được hộp thoại');
  await br.sleep(800);
};

const MEASURE = `(()=>{
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgb = (c) => { cx.clearRect(0,0,1,1); cx.fillStyle = c; cx.fillRect(0,0,1,1); return [...cx.getImageData(0,0,1,1).data].slice(0,3); };
  const lum = (c) => rgb(c).map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[0.2126,0.7152,0.0722][i],0);
  const ratio = (a,b) => { const [x,y] = [lum(a),lum(b)].sort((m,n)=>n-m); return Math.round((x+0.05)/(y+0.05)*100)/100; };
  const root = getComputedStyle(document.documentElement);
  const v = (n) => root.getPropertyValue(n).trim();
  const btn = getComputedStyle(document.querySelector('[data-testid="appearance-apply"]'));
  const preview = document.querySelector('[data-testid="appearance-preview"]');
  const link = preview.querySelector('.underline');
  return {
    dark: document.documentElement.classList.contains('dark'),
    primary: rgb(v('--primary')),
    button: ratio(btn.backgroundColor, btn.color),
    link: ratio(getComputedStyle(link).color, getComputedStyle(link.closest('.bg-card')).backgroundColor),
    linkOnPage: ratio(v('--primary'), v('--background')),
    ring: ratio(v('--ring'), v('--background')),
  };
})()`;

try {
  const a = await open();
  await openDialog(a);
  const tiles = await a.evalJs(`[...document.querySelectorAll('[data-testid^="palette-"]')].map(e=>e.dataset.testid.slice(8))`);
  const at = tiles.indexOf('amethyst');
  ok('hộp thoại có ô "amethyst" ngay trước "graphite"', at >= 0 && tiles[at + 1] === 'graphite', tiles);
  ok('ô ghi "Thạch anh tím"', await a.evalJs(`document.querySelector('[data-testid="palette-amethyst"]').textContent.includes('Thạch anh tím')`));
  await a.evalJs(`document.querySelector('[data-testid="palette-amethyst"]').click()`);
  ok('chọn được (aria-pressed)', await until(a, `document.querySelector('[data-testid="palette-amethyst"]').getAttribute('aria-pressed')==='true'`));
  await a.sleep(2500);
  const s1 = await saved(a);
  ok('chọn trên giao diện → server lưu palette "amethyst"', s1?.palette === 'amethyst', s1);

  const b = await open();
  ok('trình duyệt mới đăng nhập lại → áp đúng bảng màu', await until(b, `localStorage.getItem('officehub:palette')==='amethyst'`));

  for (const mode of ['light', 'dark'] as const) {
    await b.evalJs(`fetch('/api/me/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({theme:{mode:'${mode}',palette:'amethyst',custom:null}})}).then(r=>r.status)`);
    await b.go(`${BASE}/`, 4000);
    await openDialog(b);
    const m = await b.evalJs(MEASURE);
    const label = mode === 'light' ? 'sáng' : 'tối';
    ok(`${label}: đúng chế độ`, m.dark === (mode === 'dark'), m.dark);
    ok(`${label}: màu chính là tím`, m.primary[2] > m.primary[0] && m.primary[0] > m.primary[1], m.primary);
    ok(`${label}: nút chính ≥ 4,5`, m.button >= 4.5, m.button);
    ok(`${label}: link trên thẻ ≥ 4,5`, m.link >= 4.5, m.link);
    ok(`${label}: link trên nền trang ≥ 4,5`, m.linkOnPage >= 4.5, m.linkOnPage);
    ok(`${label}: vòng focus trên nền ≥ 3`, m.ring >= 3, m.ring);
    for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await b.sleep(500);
    const focus = await b.evalJs(`(()=>{const e=document.activeElement,s=getComputedStyle(e);return {visible:e.matches(':focus-visible'),shadow:s.boxShadow,outline:s.outlineStyle}})()`);
    ok(`${label}: Tab → phần tử đang focus có vòng`, focus.visible && (focus.shadow !== 'none' || focus.outline !== 'none'), focus.visible);
    if (SHOTS) await b.shot(join(SHOTS, `${mode}-hop-thoai.png`));
  }
} finally {
  for (const br of browsers) br.close();
  await Bun.sleep(1000);
  for (const p of profiles) try { rmSync(p, { recursive: true, force: true }); } catch {}
}
console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
