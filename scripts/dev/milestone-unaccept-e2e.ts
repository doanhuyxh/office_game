// E2E TEST-278: huỷ nghiệm thu mốc — POST /api/projects/milestones/{mid}/unaccept { reason }. Quyền (thành viên 403), thiếu / dài lý do 400, mốc chưa
// nghiệm thu 409; huỷ → mốc Chưa nghiệm thu, lý do nối ghi chú, hạn đợt thu trả lại như cũ, kế toán nhận chuông, nhật ký hệ thống có bản ghi; nghiệm thu lại được;
// đợt đã có tiền thu → 409 không đổi gì (huỷ dòng thu ở sổ → huỷ được); kế toán đã sửa hạn → giữ hạn đó; mốc không gắn đợt; dự án đóng 409.
// Có BASE_URL → Chrome: nút "Huỷ nghiệm thu" → hộp lý do → mốc về Chưa nghiệm thu (ảnh ở SHOT_DIR). TẠO DỮ LIỆU THẬT + SỬA DB BẰNG SQL → CHỈ DB tạm (không cần S3):
//   docker run -d --name e2e278-pg -e POSTGRES_USER=e2e -e POSTGRES_PASSWORD=e2e -e POSTGRES_DB=e2e -p 15478:5432 postgres:17-alpine
//   Api (từ backend/): như đầu scripts/dev/wiki-share-e2e.ts, cổng 5278 + 'ConnectionStrings__Default=Host=127.0.0.1;Port=15478;Database=e2e;Username=e2e;Password=e2e'
//   (UI) Vite: cd frontend && VITE_API_TARGET=http://localhost:5278 bun run dev --port 5178
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5278 PG_CONTAINER=e2e278-pg ADMIN_LOGIN=… ADMIN_PASSWORD=… [BASE_URL=http://localhost:5178 SHOT_DIR=/tmp] bun scripts/dev/milestone-unaccept-e2e.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5278';
const PG = process.env.PG_CONTAINER ?? 'e2e278-pg'; // container Postgres tạm — sửa tay hạn đợt thu bằng SQL (chưa có API sửa hạn đợt)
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

const sql = (q: string) => {
  const r = Bun.spawnSync(['docker', 'exec', PG, 'psql', '-U', 'e2e', '-d', 'e2e', '-v', 'ON_ERROR_STOP=1', '-c', q]);
  if (r.exitCode !== 0) throw new Error(`psql lỗi: ${r.stderr.toString()}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PW = 'E2e-Local-2026';
const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
if (!admin) throw new Error('Không đăng nhập được admin seed');
const stamp = Date.now().toString(36).slice(-5);
const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const addDays = (d: number) => new Date(Date.parse(today) + d * 86400000).toISOString().slice(0, 10);
const vn = (d: string) => d.split('-').reverse().join('/');
const VIEW = 1, RECORD = 2, APPROVE = 4, ADMIN = 8;

// ---------- Chuẩn bị: giám đốc (quỹ), kế toán (Ghi sổ), quản lý dự án, thành viên; HĐ 5 đợt, dự án cho khách ----------
const mkPos = async (name: string, level: number, fin: number) => (await json(admin, 'POST', '/api/org/positions', { name: `${name} ${stamp}`, level, financePermissions: fin })).body;
const pDir = await mkPos('HGĐ', 1, VIEW | APPROVE | ADMIN), pAcc = await mkPos('HKT', 3, VIEW | RECORD), pPlain = await mkPos('HNV', 7, 0);
const dept = (await json(admin, 'POST', '/api/org/departments', { name: `Huỷ NT ${stamp}`, code: `HN${stamp}` })).body;
let seq = 1;
const mkEmp = async (name: string, posId: string, user: string, roles: string[]) => {
  const e = (await json(admin, 'POST', '/api/org/employees', { code: `HN${seq++}${stamp}`.slice(0, 20), fullName: name, email: `${user}@e2e.test`, phone: null,
    dateOfBirth: null, departmentId: dept, positionId: posId.id ?? posId, managerId: null, status: 'Active', joinedAt: '2026-01-05', note: null, jobTitle: null })).body.employee;
  const acc = (await json(admin, 'POST', `/api/org/employees/${e.id}/account`, { mode: 'password', roles, userName: user })).body;
  const c = await login(user, acc.tempPassword);
  await json(c, 'POST', '/api/auth/change-password', { currentPassword: acc.tempPassword, newPassword: PW });
  return { e, user, cookie: await login(user, PW) };
};
const D = await mkEmp('Giám Đốc HN', pDir, `e2e.hn.dir.${stamp}`, ['employee']);
const A = await mkEmp('Kế Toán HN', pAcc, `e2e.hn.acc.${stamp}`, ['employee']);
const PM = await mkEmp('Quản Lý HN', pPlain, `e2e.hn.pm.${stamp}`, ['employee', 'manager']);
const Mem = await mkEmp('Thành Viên HN', pPlain, `e2e.hn.mem.${stamp}`, ['employee']);
ok('4 nhân viên đăng nhập', [D, A, PM, Mem].every((x) => !!x.cookie));
const cash = (await json(D.cookie, 'POST', '/api/finance/accounts', { name: `Quỹ HN ${stamp}`, kind: 'Cash', openingBalance: 0, openingDate: '2026-01-01' })).body;
const cust = (await json(PM.cookie, 'POST', '/api/sales/customers', { attribution: { channel: 'Other' }, name: `Khách HN ${stamp}` })).body;
const kcode = `HD-HN-${stamp}`;
const due = addDays(60);
const kc = await json(PM.cookie, 'POST', '/api/sales/contracts', { code: kcode, customerId: cust, title: 'Web bán hàng', valueBeforeTax: 100_000_000, vatRate: 0, signedOn: today,
  billing: 'Milestone', installments: [1, 2, 3, 4, 5].map((n) => ({ title: `Đợt ${n}`, dueOn: due, amount: 20_000_000 })) });
ok('Hợp đồng bán 5 đợt', kc.status === 201, kc);
const K = kc.body;
const base = { code: `HN-${stamp}`, name: `Huỷ NT ${stamp}`, kind: 'Client', salesContractIds: [K], startOn: addDays(-10), memberIds: [Mem.e.id], sequential: false };
const pr = await json(PM.cookie, 'POST', '/api/projects', base);
ok('Dự án cho khách gắn HĐ', pr.status === 201, pr);
const P = pr.body as string;
const insts = (await json(PM.cookie, 'GET', `/api/projects/sales-contracts/${K}/installments`)).body as any[];
const inst = (n: number) => insts.find((i) => i.title === `Đợt ${n}`).id as string;
const mkMs = async (title: string, installmentId: string | null, note?: string) => (await json(PM.cookie, 'POST', `/api/projects/${P}/milestones`, { title, installmentId, note })).body as string;
const accept = (mid: string) => json(PM.cookie, 'POST', `/api/projects/milestones/${mid}/accept`, { acceptedOn: today });
const unaccept = (mid: string, reason: unknown, who = PM.cookie) => json(who, 'POST', `/api/projects/milestones/${mid}/unaccept`, { reason });
const ms = async (mid: string): Promise<any> => {
  let r = await json(PM.cookie, 'GET', `/api/projects/${P}`);
  if (r.status === 401) { PM.cookie = await login(PM.user, PW); r = await json(PM.cookie, 'GET', `/api/projects/${P}`); }
  return (r.body.milestones as any[]).find((m) => m.id === mid);
};
const instDue = async (id: string) => ((await json(A.cookie, 'GET', `/api/sales/contracts/${K}`)).body.installments as any[]).find((i) => i.id === id);
const accNotes = async () => ((await json(A.cookie, 'GET', '/api/notifications?take=50')).body?.items ?? []) as any[];

// ---------- Mốc 1: huỷ nghiệm thu → trả hạn cũ, báo kế toán, nhật ký ----------
const m1 = await mkMs('Bàn giao thiết kế', inst(1), 'Kế hoạch');
ok('Nghiệm thu mốc 1 → hạn Đợt 1 kéo về hôm nay', (await accept(m1)).status === 204 && (await instDue(inst(1))).dueOn === today);
ok('Thành viên huỷ → 403', (await unaccept(m1, 'Bấm nhầm', Mem.cookie)).status === 403);
const noReason = await unaccept(m1, '  ');
ok('Thiếu lý do → 400 (errors.reason)', noReason.status === 400 && !!noReason.body?.errors?.reason, noReason.body);
ok('Lý do 501 ký tự → 400', (await unaccept(m1, 'x'.repeat(501))).status === 400);
ok('Body thiếu reason → 400', (await json(PM.cookie, 'POST', `/api/projects/milestones/${m1}/unaccept`, {})).status === 400);
ok('Mốc vẫn Đã nghiệm thu sau các lần lỗi', (await ms(m1)).status === 'Accepted');
const u1 = await unaccept(m1, 'Bấm nhầm ngày');
const a1 = await ms(m1);
ok('Huỷ → 204, mốc Chưa nghiệm thu, xoá ngày / người nghiệm thu', u1.status === 204 && a1.status === 'Open' && a1.acceptedOn === null && a1.acceptedByName === null, { u1, a1 });
ok('Lý do nối vào ghi chú', a1.note === `Kế hoạch\n(Huỷ nghiệm thu ${vn(today)}: Bấm nhầm ngày)`, a1.note);
ok('Hạn Đợt 1 trả lại như cũ', (await instDue(inst(1))).dueOn === due, await instDue(inst(1)));
ok('Kế toán nhận chuông "Đã huỷ nghiệm thu" kèm lý do', (await accNotes()).some((n) => n.category === 'receivable_due'
  && n.title === `Đã huỷ nghiệm thu: Bàn giao thiết kế — HĐ ${kcode}` && n.body?.includes('Lý do: Bấm nhầm ngày') && n.body?.includes(vn(due))), (await accNotes()).slice(0, 3));
ok('Huỷ lần hai → 409 "Mốc chưa nghiệm thu"', (await unaccept(m1, 'x')).body?.detail === 'Mốc chưa nghiệm thu');
await sleep(2500); // nhật ký ghi nền theo lô
const changes = ((await json(admin, 'GET', `/api/audit/changes?entityId=${m1}&page=1&pageSize=20`)).body?.items ?? []) as any[];
const unRec = changes.find((c) => c.entity === 'Milestone' && c.changes?.some((f: any) => f.field === 'Status' && f.old === 'Accepted' && f.new === 'Open'));
ok('Nhật ký hệ thống: Milestone Accepted → Open + lý do, người huỷ', !!unRec && unRec.userName === 'Quản Lý HN'
  && unRec.changes.some((f: any) => f.field === 'UnacceptReason' && f.new === 'Bấm nhầm ngày'), changes);
ok('Nhật ký có cả lần nghiệm thu (Open → Accepted)', changes.some((c) => c.changes?.some((f: any) => f.field === 'Status' && f.new === 'Accepted')), changes.length);
ok('Nghiệm thu lại được → hạn kéo về hôm nay', (await accept(m1)).status === 204 && (await ms(m1)).status === 'Accepted' && (await instDue(inst(1))).dueOn === today);
ok('Huỷ lần nữa → hạn lại trả về cũ', (await unaccept(m1, 'Lại nhầm')).status === 204 && (await instDue(inst(1))).dueOn === due);

// ---------- Mốc 2: đợt đã có tiền thu → 409, không đổi; huỷ dòng thu ở sổ → huỷ được ----------
const m2 = await mkMs('Bàn giao MVP', inst(2));
await accept(m2);
const col = await json(A.cookie, 'POST', `/api/sales/installments/${inst(2)}/collect`, { amount: 5_000_000, date: today, accountId: cash, invoiceNumber: `HN-${stamp}` });
ok('Kế toán thu 5M Đợt 2', col.status === 201, col);
const b2 = await unaccept(m2, 'Bấm nhầm');
ok('Đợt đã có tiền thu → 409 "Đợt thu đã có tiền thu, liên hệ kế toán"', b2.status === 409 && b2.body?.detail === 'Đợt thu đã có tiền thu, liên hệ kế toán', b2);
const a2 = await ms(m2);
ok('Bị chặn: mốc vẫn Đã nghiệm thu, ghi chú + hạn không đổi', a2.status === 'Accepted' && a2.acceptedOn === today && a2.note === null && (await instDue(inst(2))).dueOn === today, a2);
const entry = ((await json(A.cookie, 'GET', `/api/finance/entries?page=1&search=${encodeURIComponent(`HN-${stamp}`)}`)).body.items as any[])[0];
ok('Kế toán huỷ dòng thu ở sổ', (await json(A.cookie, 'POST', `/api/finance/entries/${entry?.id}/void`, { reason: 'Nhầm' })).status === 204);
ok('Lần thu không còn hiệu lực → huỷ nghiệm thu được, hạn trả lại', (await unaccept(m2, 'Bấm nhầm')).status === 204 && (await instDue(inst(2))).dueOn === due);

// ---------- Mốc 3: kế toán sửa tay hạn sau nghiệm thu → giữ hạn đó ----------
const m3 = await mkMs('Bàn giao bản thử', inst(3));
await accept(m3);
const edited = addDays(10);
sql(`UPDATE sales.installments SET "DueOn" = '${edited}' WHERE "Id" = '${inst(3)}'`);
ok('Kế toán đã sửa hạn → huỷ vẫn được, giữ hạn đã sửa', (await unaccept(m3, 'Bấm nhầm')).status === 204 && (await instDue(inst(3))).dueOn === edited, await instDue(inst(3)));

// ---------- Mốc 4: hạn đợt đã sớm hơn ngày nghiệm thu (không bị kéo) → không đổi hạn ----------
sql(`UPDATE sales.installments SET "DueOn" = '${addDays(-5)}' WHERE "Id" = '${inst(4)}'`);
const m4 = await mkMs('Đợt quá hạn', inst(4));
await accept(m4);
ok('Hạn cũ sớm hơn ngày nghiệm thu: nghiệm thu không kéo, huỷ không đổi hạn', (await unaccept(m4, 'Bấm nhầm')).status === 204 && (await instDue(inst(4))).dueOn === addDays(-5));

// ---------- Mốc không gắn đợt thu ----------
const m5 = await mkMs('Nội bộ', null);
await accept(m5);
ok('Mốc không gắn đợt thu → huỷ 204', (await unaccept(m5, 'Bấm nhầm')).status === 204 && (await ms(m5)).status === 'Open');

// ---------- Chrome: nút Huỷ nghiệm thu → hộp lý do ----------
if (process.env.BASE_URL) {
  const { launch } = await import('./cdp');
  const shotDir = process.env.SHOT_DIR ?? tmpdir();
  const m6 = await mkMs('Bàn giao giao diện', inst(5), 'Khách ký biên bản');
  await accept(m6);
  // Chuẩn bị trước khi Chrome đăng nhập PM (phiên API của script sẽ hết hạn): mốc 2 nghiệm thu lại + đợt 2 có tiền thu
  await accept(m2);
  await json(A.cookie, 'POST', `/api/sales/installments/${inst(2)}/collect`, { amount: 1_000_000, date: today, accountId: cash });
  const b = await launch(9278, `${tmpdir()}/e2e278-chrome-${stamp}`, 1280, 860);
  try {
    ok('Chrome đăng nhập PM', (await b.login(PM.user, PW)) === 200);
    const msUi = async (mid: string): Promise<any> => (await b.evalJs(`fetch('/api/projects/${P}').then(r => r.json())`) as any).milestones.find((m: any) => m.id === mid);
    await b.go(`${process.env.BASE_URL}/projects/${P}?tab=milestones`, 3500);
    ok('Mốc đã nghiệm thu có nút "Huỷ nghiệm thu"', await b.evalJs(`(() => { const row = [...document.querySelectorAll('[data-testid=milestone-row]')].find(r => r.textContent.includes('Bàn giao giao diện'));
      const btn = row && [...row.querySelectorAll('button')].find(x => x.textContent.includes('Huỷ nghiệm thu')); btn?.click(); return !!btn; })()`));
    await b.sleep(1000);
    const desc = await b.evalJs(`document.querySelector('[data-testid=confirm-dialog]')?.textContent ?? ''`) as string;
    ok('Hộp thoại nói rõ trả hạn + báo kế toán', desc.includes('Huỷ nghiệm thu "Bàn giao giao diện"?') && desc.includes('trả lại hạn cũ') && desc.includes('kế toán được báo'), desc);
    ok('Chưa nhập lý do → nút đồng ý bị khoá', await b.evalJs(`document.querySelector('[data-testid=confirm-dialog-ok]').disabled`));
    await b.evalJs(`(() => { const t = document.getElementById('confirm-dialog-input'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'Khách chưa ký thật');
      t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await b.sleep(300);
    await b.shot(`${shotDir}/test-278-hop-ly-do.png`);
    await b.evalJs(`document.querySelector('[data-testid=confirm-dialog-ok]').click()`);
    await b.sleep(2000);
    const a6 = await msUi(m6);
    ok('UI huỷ → Chưa nghiệm thu + lý do trong ghi chú', a6.status === 'Open' && a6.note?.includes('Khách chưa ký thật'), a6);
    const row = await b.evalJs(`(() => { const r = [...document.querySelectorAll('[data-testid=milestone-row]')].find(r => r.textContent.includes('Bàn giao giao diện'));
      return { text: r?.textContent ?? '', btns: [...(r?.querySelectorAll('button') ?? [])].map(x => x.textContent.trim()) }; })()`) as { text: string; btns: string[] };
    ok('Dòng mốc hiện "Chưa nghiệm thu", nút Nghiệm thu thay cho Huỷ nghiệm thu', row.text.includes('Chưa nghiệm thu') && row.btns.some((x) => x === 'Nghiệm thu')
      && !row.btns.some((x) => x.includes('Huỷ nghiệm thu')), row);
    await b.shot(`${shotDir}/test-278-da-huy.png`);
    // Đợt đã có tiền thu → toast thông điệp server, hộp vẫn mở
    await b.go(`${process.env.BASE_URL}/projects/${P}?tab=milestones`, 3500);
    await b.evalJs(`(() => { const row = [...document.querySelectorAll('[data-testid=milestone-row]')].find(r => r.textContent.includes('Bàn giao MVP'));
      [...row.querySelectorAll('button')].find(x => x.textContent.includes('Huỷ nghiệm thu')).click(); })()`);
    await b.sleep(800);
    await b.evalJs(`(() => { const t = document.getElementById('confirm-dialog-input'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'Thử');
      t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await b.sleep(200);
    await b.evalJs(`document.querySelector('[data-testid=confirm-dialog-ok]').click()`);
    await b.sleep(1500);
    const toastTxt = await b.evalJs(`document.querySelector('[data-sonner-toaster]')?.textContent ?? ''`) as string;
    ok('Đợt đã có tiền thu → toast thông điệp server, hộp vẫn mở', toastTxt.includes('Đợt thu đã có tiền thu, liên hệ kế toán')
      && !!(await b.evalJs(`!!document.querySelector('[data-testid=confirm-dialog]')`)), toastTxt);
    await b.shot(`${shotDir}/test-278-bi-chan.png`);
    const jsErr = b.errors.filter((e) => !/negotiation|start the connection|502|409/.test(e));
    ok('Không lỗi JS', jsErr.length === 0, jsErr);
  } finally { b.close(); }
  PM.cookie = await login(PM.user, PW);
}

// ---------- Dự án đóng → 409 ----------
const m9 = await mkMs('Trước khi đóng', null);
await accept(m9);
const close = await json(PM.cookie, 'PUT', `/api/projects/${P}`, { ...base, status: 'Closed' });
ok('Đóng dự án', close.status === 204, close);
const c9 = await unaccept(m9, 'Bấm nhầm');
ok('Dự án đóng → 409, mốc vẫn Đã nghiệm thu', c9.status === 409 && c9.body?.detail === 'Dự án đã đóng' && (await ms(m9)).status === 'Accepted', c9);

console.log(`\n${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
