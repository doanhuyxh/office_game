// E2E giao diện thư viện bộ màu cá nhân (TEST-354) — Chrome headless: bộ cũ trong localStorage hiện thành bộ đầu, tạo 3 bộ,
// chuyển qua lại, đổi tên, xoá bộ đang dùng (về Mặc định), tải lại trang, đủ 10 bộ thì khoá nút, sáng / tối, 375px.
// TẠO TÀI KHOẢN THẬT → CHỈ chạy trên DB tạm (admin seed của DB tạm CHƯA bật 2FA):
//   docker run -d --name e2e-lib-pg -e POSTGRES_DB=e2e -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -p 127.0.0.1:15461:5432 postgres:18-alpine
//   cd backend && ConnectionStrings__Default='Host=127.0.0.1;Port=15461;Database=e2e;Username=e2e;Password=e2e' Smtp__Host=127.0.0.1 Smtp__Port=1 \
//     Telegram__ApiUrl=http://127.0.0.1:9 Firebase__CredentialsPath= Sentry__Dsn= Seq__Url= \
//     Seed__AdminEmail=adminlib@officehub.test Seed__AdminPassword=AdminLib123 \
//     ASPNETCORE_URLS=http://localhost:5361 dotnet run --project src/OfficeHub.Api --no-launch-profile
//   cd frontend && VITE_API_TARGET=http://localhost:5361 bunx vite --port 5362 --strictPort
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5361 BASE_URL=http://localhost:5362 ADMIN_LOGIN=adminlib@officehub.test \
//     ADMIN_PASSWORD=AdminLib123 [SHOTS_DIR=<thư mục>] bun scripts/dev/appearance-library-ui-e2e.ts
//   docker rm -f e2e-lib-pg
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASE, launch } from './cdp';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5361';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN ?? 'adminlib@officehub.test';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'AdminLib123';
const SHOTS = process.env.SHOTS_DIR;
const PW = 'E2e-Lib-2026';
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
const user = `e2e.lib.${RUN.toLowerCase()}`;
const emp = (await admin('/api/org/employees', { code: `NVT${RUN}`, fullName: 'Người Thử Bộ Màu', email: `${user}@e2e-lib.vn`,
  phone: null, dateOfBirth: null, departmentId: null, positionId: null, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null })).body?.employee;
if (!emp) throw new Error('Không tạo được nhân viên thử');
const acc = (await admin(`/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
const own = client();
await own('/api/auth/login', { login: user, password: acc.tempPassword });
await own('/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });

const profile = mkdtempSync(join(tmpdir(), 'e2e-lib-'));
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
const confirmOk = async () => {
  await click('confirm-dialog-ok');
  await br.sleep(400);
};
const saved = async () => {
  await br.sleep(2200);
  return br.evalJs(`fetch('/api/me/preferences').then(r=>r.json()).then(j=>j.theme)`);
};
const ownNames = () => br.evalJs(`[...document.querySelectorAll('[data-testid^="palette-custom:"]')].map(e=>e.querySelector('.truncate').textContent)`);
const pressed = () => br.evalJs(`document.querySelector('[data-testid^="palette-"][aria-pressed="true"]')?.dataset.testid.slice(8)`);
const primary = () => br.evalJs(`document.documentElement.style.getPropertyValue('--primary')`);
const openDialog = async () => {
  await br.evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`);
  const item = `[...document.querySelectorAll('[cmdk-item]')].find(e=>e.textContent.includes('Màu giao diện'))`;
  if (!(await until(`!!${item}`))) throw new Error('Không mở được bảng lệnh');
  await br.evalJs(`${item}.click()`);
  if (!(await until(`!!${q('appearance-dialog')}`))) throw new Error('Không mở được hộp thoại');
  await br.sleep(600);
};
const createSet = async (name: string, hex: string) => {
  await type('#appearance-primary', hex);
  await type('#appearance-name', name);
  await br.sleep(200);
  await click('appearance-apply');
};
const shot = async (name: string) => { if (SHOTS) await br.shot(join(SHOTS, name)); };
const toBottomOfGrid = () => br.evalJs(`${q('appearance-custom-count')}.scrollIntoView({block:'center'})`);

try {
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  const status = await br.login(user, PW);
  if (status !== 200) throw new Error(`Đăng nhập trên trình duyệt lỗi ${status}`);
  await br.evalJs(`localStorage.setItem('officehub:palette','custom');localStorage.setItem('officehub:palette-custom',JSON.stringify({name:'Bộ cũ',seeds:{primary:'#b45309',surface:'#b45309',tint:2,radius:0.625}}))`);
  await br.go(`${BASE}/`, 4000);
  await until(`fetch('/api/me/preferences').then(r=>r.json()).then(j=>!!j.theme)`, 30000);
  const s0 = await saved();
  ok('bản localStorage cũ được đẩy lên thành bộ đầu "custom:legacy"', s0?.palette === 'custom:legacy' && s0.customs?.[0]?.name === 'Bộ cũ', s0);

  await openDialog();
  ok('hộp thoại hiện bộ cũ, đang chọn', (await ownNames()).join() === 'Bộ cũ' && (await pressed()) === 'custom:legacy', await ownNames());
  await createSet('Xanh lá', '#15803d');
  await createSet('Đỏ đô', '#9f1239');
  ok('tạo thêm 2 bộ → 3 bộ, bộ mới nhất đang chọn', (await ownNames()).join() === 'Bộ cũ,Xanh lá,Đỏ đô', await ownNames());
  const s1 = await saved();
  ok('server lưu 3 bộ', s1?.customs?.length === 3 && s1.palette === `custom:${s1.customs[2].id}`, s1);

  const red = await primary();
  await br.evalJs(`document.querySelectorAll('[data-testid^="palette-custom:"]')[1].click()`);
  await br.sleep(500);
  const green = await primary();
  ok('chuyển sang bộ khác → màu chính đổi, ô tên theo bộ', red !== green && (await br.evalJs(`document.querySelector('#appearance-name').value`)) === 'Xanh lá', { red, green });
  ok('nút cập nhật khoá khi chưa đổi gì', await br.evalJs(`${q('appearance-update')}.disabled`));
  await type('#appearance-primary', '#1d4ed8');
  await br.sleep(200);
  await click('appearance-update');
  const s2 = await saved();
  ok('cập nhật bộ đang chọn → server lưu màu mới, vẫn 3 bộ', s2?.customs?.length === 3 && s2.customs[1].seeds.primary === '#1d4ed8', s2);

  await click('appearance-rename');
  await type('#confirm-dialog-input', 'Xanh biển');
  await br.sleep(200);
  await confirmOk();
  const s3 = await saved();
  ok('đổi tên → lưới và server nhận tên mới', (await ownNames())[1] === 'Xanh biển' && s3?.customs?.[1]?.name === 'Xanh biển', s3);

  await toBottomOfGrid();
  await shot('sang-bo-mau.png');
  await click('appearance-delete');
  await confirmOk();
  const s4 = await saved();
  ok('xoá bộ đang dùng → về Mặc định', (await pressed()) === 'default' && (await primary()) === '' && s4?.palette === 'default' && s4.customs.length === 2, s4);
  ok('hộp thoại vẫn mở sau khi xoá', await br.evalJs(`!!${q('appearance-dialog')}`));

  await br.evalJs(`document.querySelectorAll('[data-testid^="palette-custom:"]')[1].click()`);
  await br.sleep(2000);
  const before = await primary();
  await br.send('Page.reload');
  await br.sleep(150);
  const early = await until(`document.documentElement.style.getPropertyValue('--primary')===${JSON.stringify(before)}`, 1500);
  await br.sleep(3500);
  ok('tải lại trang giữ bộ đang chọn ngay từ đầu (theme-init)', !!before && early && (await primary()) === before, before);

  await openDialog();
  for (let i = 3; i <= 10; i++) await createSet(`Bộ số ${i} có tên khá dài để thử cắt chữ`, '#6d28d9');
  ok('đủ 10 bộ → khoá nút thêm, có giải thích', (await ownNames()).length === 10 && await br.evalJs(`${q('appearance-apply')}.disabled && !!${q('appearance-full')}`));
  const s5 = await saved();
  ok('server lưu đủ 10 bộ', s5?.customs?.length === 10, s5?.customs?.length);

  for (const [mode, label] of [['dark', 'Tối'], ['light', 'Sáng']] as const) {
    await br.evalJs(`[...${q('appearance-dialog')}.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(label)}).click()`);
    await br.sleep(600);
    ok(`chế độ ${mode} áp được với bộ riêng`, (await br.evalJs(`document.documentElement.classList.contains('dark')`)) === (mode === 'dark') && !!(await primary()));
    if (mode === 'dark') { await toBottomOfGrid(); await shot('toi-10-bo.png'); }
  }

  await br.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await br.sleep(800);
  await toBottomOfGrid();
  const fit = await br.evalJs(`(()=>{const d=${q('appearance-dialog')};const r=d.getBoundingClientRect();
    const out=[...d.querySelectorAll('button')].filter(b=>{const x=b.getBoundingClientRect();return x.width&&(x.right>r.right+1||x.left<r.left-1)}).map(b=>b.textContent);
    return {width:r.width,out,inner:d.scrollWidth-d.clientWidth}})()`);
  ok('375px: hộp thoại và nút không tràn ngang', fit.width <= 375 && fit.inner <= 0 && fit.out.length === 0, fit);
  await shot('375-hop-thoai.png');
  ok('không lỗi JS', !br.errors.some((e) => /TypeError|ReferenceError|Maximum update/.test(e)), br.errors.slice(0, 3));
} finally {
  br.close();
  await Bun.sleep(1000);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
