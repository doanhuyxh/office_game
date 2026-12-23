import { BASE, launch } from './cdp';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5297';
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const SHOTS = process.env.SHOTS_DIR;
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 600) : ''}`);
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
      return { status: x.status, body: await x.json().catch(() => null) as any };
    };
    const s = await post('/api/auth/2fa/setup', {});
    await post('/api/auth/2fa/enable', { code: totp(s.body?.sharedKey ?? '') });
    keys[user] = s.body.sharedKey;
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

const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
const pos = (await json(admin, 'POST', '/api/org/positions', { name: `NV MS ${stamp}`, level: 7, financePermissions: 0 })).body;
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Cuộn ${stamp}`, code: `MS${stamp}` })).body;
const mkEmp = async (code: string, name: string, user: string, roles: string[]) => {
  const e = (await json(admin, 'POST', '/api/org/employees', { code, fullName: name, email: `${user}@e2e.test`, phone: null, dateOfBirth: null,
    departmentId: dept, positionId: pos, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
  const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { e, cookie: await login(user, PW), user };
};
const PM = await mkEmp(`SM${stamp}`, 'Quản Lý Cuộn', `e2e.ms.pm.${stamp}`, ['employee', 'manager']);
const Dev = await mkEmp(`SD${stamp}`, 'Dev Cuộn', `e2e.ms.dev.${stamp}`, ['employee']);
const P = (await json(PM.cookie, 'POST', '/api/projects', { code: `ms-${stamp}`, name: 'Cuộn hộp thoại', kind: 'Internal', startOn: today,
  departmentIds: [dept], leadDepartmentId: dept, memberIds: [Dev.e.id], sequential: false })).body as string;
let made = 0;
for (let i = 1; i <= 20; i++) if ((await json(PM.cookie, 'POST', `/api/projects/${P}/tasks`, { title: `Việc nền số ${i}`, assigneeEmployeeId: Dev.e.id })).status < 300) made++;
const desc = Array.from({ length: 30 }, (_, i) => `## Mục ${i + 1}\n\nĐoạn mô tả dài số ${i + 1} để cột trái phải cuộn.`).join('\n\n');
const T = (await json(PM.cookie, 'POST', `/api/projects/${P}/tasks`, { title: 'Việc đích nhiều bình luận', description: desc, assigneeEmployeeId: Dev.e.id })).body as string;
const commentIds: string[] = [];
for (let i = 1; i <= 25; i++) {
  const r = await json(i % 2 ? Dev.cookie : PM.cookie, 'POST', `/api/projects/tasks/${T}/comments`, { content: `Bình luận số ${i}\n\nNội dung thử cuộn hộp thoại việc.` });
  const id = typeof r.body === 'string' ? r.body : r.body?.id;
  if (id) commentIds.push(id);
}
ok('dựng dữ liệu: 21 việc, 25 bình luận', made === 20 && !!T && commentIds.length === 25, { made, T, comments: commentIds.length });

type Br = Awaited<ReturnType<typeof launch>>;
const until = async (br: Br, js: string, ms = 10000) => { for (let i = 0; i < ms / 250; i++) { try { if (await br.evalJs(js)) return true; } catch { } await br.sleep(250); } return false; };
const MEASURE = `(() => {
  const dc = document.querySelector('[data-slot="dialog-content"]');
  const r = dc.getBoundingClientRect();
  const h = dc.querySelector('[data-slot="dialog-header"]')?.getBoundingClientRect();
  const f = dc.querySelector('[data-slot="dialog-footer"]')?.getBoundingClientRect();
  return { sh: dc.scrollHeight, ch: dc.clientHeight, st: dc.scrollTop, headerTop: h ? Math.round(h.top - r.top) : null,
    footerGap: f ? Math.round(r.bottom - f.bottom) : null, hiddenInputs: dc.querySelectorAll('input[aria-hidden="true"]').length,
    inputs: [...dc.querySelectorAll('input[aria-hidden="true"]')].map(i => Math.round(i.getBoundingClientRect().bottom - r.top)),
    cols: [...dc.querySelectorAll('form > div:nth-child(2), form > div:nth-child(2) > div')].map(el => [el.scrollHeight, el.clientHeight, getComputedStyle(el).position, getComputedStyle(el).overflowY]) };
})()`;
type M = { sh: number; ch: number; st: number; headerTop: number | null; footerGap: number | null; hiddenInputs: number };
const fixed = (m: M) => m.sh <= m.ch && m.st === 0 && m.headerTop !== null && m.headerTop <= 1 && m.footerGap !== null && m.footerGap <= 2;
const SCROLL_COLS = `[...document.querySelectorAll('[data-slot="dialog-content"] form > div:nth-child(2), [data-slot="dialog-content"] form > div:nth-child(2) > div')].filter(el => /(auto|scroll)/.test(getComputedStyle(el).overflowY))`;
const AREAS = `[...document.querySelectorAll('[data-slot="dialog-content"] form > div:nth-child(2), [data-slot="dialog-content"] form > div:nth-child(2) > div')]`;
const scrollColsToEnd = `(() => ${SCROLL_COLS}.map(el => { el.scrollTop = el.scrollHeight; return el.scrollTop > 0 && Math.abs(el.scrollTop + el.clientHeight - el.scrollHeight) <= 2; }))()`;

const VIEWS: [string, number, number, boolean][] = [['máy tính 1440×900', 1440, 900, false], ['màn hình thấp 1280×600', 1280, 600, false], ['điện thoại 390×844', 390, 844, true]];
const br = await launch(9437, `${tmpdir()}/officehub-ms-${Date.now()}`, 1440, 900);
try {
  ok('quản lý đăng nhập web', (await br.login(PM.user, PW)) === 200);
  for (const [label, w, h, mobile] of VIEWS) {
    await br.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await br.go(`${BASE}/projects/${P}?task=${T}`, 2500);
    ok(`${label}: hộp thoại việc mở, có ô "Hiện cả việc đã xong" (input ẩn Checkbox)`,
      await until(br, `!!document.querySelector('[data-slot="dialog-content"] [data-testid="dependency-picker"]') && document.querySelectorAll('[data-slot="dialog-content"] input[aria-hidden="true"]').length > 0`));
    await br.sleep(800);
    const m = await br.evalJs(MEASURE) as M;
    ok(`${label}: mở trực tiếp → DialogContent không cuộn (scrollHeight = clientHeight), tiêu đề + footer sát mép`, fixed(m), m);
    if (!mobile) {
      const stripped = await br.evalJs(`(() => { const els = ${AREAS}.filter(el => el.classList.contains('relative')); els.forEach(el => el.classList.remove('relative')); return els.length; })()`) as number;
      await br.sleep(300);
      const before = await br.evalJs(MEASURE) as M;
      ok(`${label}: bỏ relative ở ${stripped} vùng cuộn (bản cũ) → DialogContent dài hơn khung (tái hiện lỗi)`, stripped === 3 && before.sh > before.ch, before);
      if (SHOTS && w === 1440) {
        await br.evalJs(`document.querySelector('[data-slot="dialog-content"]').scrollTop = 1e6`);
        await br.sleep(300);
        await br.shot(`${SHOTS}/t337-1-before.png`);
      }
      await br.go(`${BASE}/projects/${P}?task=${T}`, 2500);
      await until(br, `document.querySelectorAll('[data-slot="dialog-content"] input[aria-hidden="true"]').length > 0`);
      await br.sleep(800);
    }
    const ends = await br.evalJs(scrollColsToEnd) as boolean[];
    await br.sleep(300);
    const after = await br.evalJs(MEASURE) as M;
    ok(`${label}: từng vùng cuộn (${ends.length}) cuộn tới cuối, khung ngoài vẫn đứng yên`, ends.length > 0 && ends.every(Boolean) && fixed(after), { ends, after });
    if (SHOTS && w === 1440) await br.shot(`${SHOTS}/t337-2-after-columns-end.png`);
    if (SHOTS && mobile) await br.shot(`${SHOTS}/t337-4-mobile.png`);

    const C = commentIds[0];
    await br.go(`${BASE}/projects/${P}?task=${T}&comment=${C}`, 3500);
    await until(br, `!!document.getElementById('task-comment-${C}')`);
    await br.sleep(1500);
    const fromNoti = await br.evalJs(MEASURE) as M;
    const visible = await br.evalJs(`(() => { const c = document.getElementById('task-comment-${C}').getBoundingClientRect(); const d = document.querySelector('[data-slot="dialog-content"]').getBoundingClientRect(); return c.top >= d.top && c.bottom <= d.bottom; })()`) as boolean;
    ok(`${label}: mở từ thông báo bình luận (scrollIntoView) → bình luận hiện, khung ngoài không cuộn`, visible && fixed(fromNoti), { visible, fromNoti });
    if (SHOTS && h === 600) await br.shot(`${SHOTS}/t337-3-low-from-notification.png`);
  }

  await br.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await br.go(`${BASE}/projects/${P}?tab=overview`, 2500);
  await br.evalJs(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Sửa')?.click()`);
  ok('hộp thoại sửa dự án mở', await until(br, `!!document.querySelector('[data-slot="dialog-content"] [data-testid="pj-col-fields"]')`));
  await br.sleep(800);
  const pm = await br.evalJs(MEASURE) as M;
  ok('hộp thoại sửa dự án: DialogContent không cuộn', pm.sh <= pm.ch && pm.st === 0, pm);

  await br.go(`${BASE}/news`, 2500);
  await br.evalJs(`document.querySelector('[data-testid="new-post"]')?.click()`);
  ok('hộp thoại đăng bài mở (có ô tích)', await until(br, `!!document.querySelector('[data-testid="composer-dialog"] [data-testid="send-email"]')`));
  await br.sleep(800);
  const nm = await br.evalJs(`(() => { const d = document.querySelector('[data-testid="composer-dialog"]'); return { sh: d.scrollHeight, ch: d.clientHeight, st: d.scrollTop }; })()`) as { sh: number; ch: number; st: number };
  ok('hộp thoại đăng bài: khung không cuộn', nm.sh <= nm.ch && nm.st === 0, nm);
  const errs = br.errors.filter((e: string) => !/negotiation|Failed to start the connection|WebSocket|\/rt\/|\/hub\//.test(e));
  ok('không lỗi JS', errs.length === 0, errs.map((e: string) => e.slice(0, 2000)));
  if (errs.length) console.log(errs.join("\n----\n").slice(0, 6000));
} finally {
  br.close();
}
console.log(`\n${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
