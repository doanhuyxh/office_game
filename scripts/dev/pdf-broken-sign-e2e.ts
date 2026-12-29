// E2E TEST-348 (chỉ API): ký hợp đồng trên PDF gốc hỏng → 409, yêu cầu ký giữ Pending, hợp đồng không đổi file; PDF hợp lệ vẫn ký được.
// CHỈ DB tạm + S3 tạm (RustFS) + Mailpit: dựng Postgres / RustFS / Api như đầu agent-image-exchange-e2e.ts, thêm
//   docker run -d --name e2e348-mail -p 127.0.0.1:11348:1025 -p 127.0.0.1:18348:8025 axllent/mailpit
//   Api: Smtp__Host=127.0.0.1 Smtp__Port=11348 Smtp__UseSsl=false Smtp__Username= Smtp__Password=
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5193 MAILPIT_URL=http://127.0.0.1:18348 ADMIN_LOGIN=… ADMIN_PASSWORD=… bun scripts/dev/pdf-broken-sign-e2e.ts
// Mỗi lượt cần DB tạm mới: khoá 2FA của admin seed chỉ giữ trong bộ nhớ, script không đọc / ghi file khoá.
import { crc32, deflateSync } from 'node:zlib';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5193';
const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:18348';
for (const u of [API, MAILPIT]) if (!['127.0.0.1', 'localhost'].includes(new URL(u).hostname)) throw new Error(`${u} phải là dịch vụ tạm trên máy`);
const ADMIN_LOGIN = process.env.ADMIN_LOGIN!, ADMIN_PASSWORD = process.env.ADMIN_PASSWORD!;
const PW = 'E2e-Local-2026';
const stamp = Date.now().toString(36).slice(-5);
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra, (k, v) => (k === 'cookie' ? undefined : v))?.slice(0, 500) : ''}`);
};
const cookieOf = (r: Response, n: string) => r.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => c.startsWith(n + '=')).at(-1) ?? '';
const call = async (cookie: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(API + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, cookie: cookieOf(r, 'officehub.auth'), body: await r.json().catch(() => null) as any };
};
const login = async (user: string, password: string) => {
  const r = await call('', 'POST', '/api/auth/login', { login: user, password });
  if (r.status !== 200) throw new Error(`Đăng nhập ${user} lỗi ${r.status} (admin đã bật 2FA → dùng DB tạm mới)`);
  let cookie = r.cookie;
  if (r.body?.mustSetupTwoFactor) {
    const setup = await call(cookie, 'POST', '/api/auth/2fa/setup', {});
    cookie = setup.cookie || cookie;
    cookie = (await call(cookie, 'POST', '/api/auth/2fa/enable', { code: totp(setup.body.sharedKey) })).cookie || cookie;
  }
  return cookie;
};

const pdf = (root: string) => {
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>'];
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = out.length;
  return out + `xref\n0 4\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 4${root}>>\nstartxref\n${xref}\n%%EOF\n`;
};
const valid = pdf('/Root 1 0 R');
const broken: [string, string][] = [
  ['nội dung rác', '%PDF-1.4\nrac khong doc duoc\n%%EOF\n'],
  ['bị cắt cụt', valid.slice(0, valid.length / 2)],
  ['chỉ có dòng đầu', '%PDF-1.4\n'],
  ['mất /Root', pdf('')],
];

const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4), crc = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]);
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(60, 0); ihdr.writeUInt32BE(30, 4); ihdr[8] = 8; ihdr[9] = 2;
const raw = Buffer.alloc(30 * 181);
for (let i = 0; i < raw.length; i++) raw[i] = i % 181 === 0 ? 0 : (i * 37) % 251;
const signature = 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');

const otpOf = async (number: string) => {
  for (let i = 0; i < 40; i++) {
    const list = await (await fetch(`${MAILPIT}/api/v1/messages?limit=50`)).json() as any;
    const mail = list.messages?.find((m: any) => m.Subject.includes(number));
    if (mail) return /letter-spacing:6px">(\d{6})</.exec((await (await fetch(`${MAILPIT}/api/v1/message/${mail.ID}`)).json() as any).HTML)?.[1];
    await Bun.sleep(250);
  }
};

const admin = await login(ADMIN_LOGIN, ADMIN_PASSWORD);
const newSigner = async (i: number) => {
  const user = `e2e.ky.${stamp}.${i}`;
  const emp = (await call(admin, 'POST', '/api/org/employees', { code: `K${i}${stamp}`, fullName: 'Người Ký Thử', email: `${user}@officehub-e2e.vn`, status: 'Active', joinedAt: '2026-01-05' })).body.employee;
  const account = (await call(admin, 'POST', `/api/org/employees/${emp.id}/account`, { mode: 'password', roles: ['employee'], userName: user })).body;
  await call(await login(user, account.tempPassword), 'POST', '/api/auth/change-password', { currentPassword: account.tempPassword, newPassword: PW });
  return { emp, cookie: await login(user, PW) };
};

const sign = async (label: string, content: string, n: number) => {
  const number = `E2E348-${stamp}-${n}`;
  const { emp, cookie: signer } = await newSigner(n);
  const contract = (await call(admin, 'POST', '/api/contracts', { employeeId: emp.id, number, type: 'Indefinite', signedDate: null, startDate: '2026-01-05', endDate: null, baseSalary: 1000, note: null })).body;
  const form = new FormData();
  form.append('file', new File([content], `${n}.pdf`, { type: 'application/pdf' }));
  const up = await fetch(`${API}/api/contracts/${contract.id}/file`, { method: 'POST', headers: { cookie: admin }, body: form });
  const request = await call(admin, 'POST', `/api/contracts/${contract.id}/sign-requests`);
  const sent = await call(signer, 'POST', `/api/contracts/sign-requests/${request.body?.id}/otp`);
  const otp = await otpOf(number);
  ok(`${label}: tải file, tạo yêu cầu ký, nhận OTP`, up.ok && request.status === 200 && sent.status === 200 && !!otp, [up.status, request, sent, otp]);
  const result = await call(signer, 'POST', `/api/contracts/sign-requests/${request.body.id}/sign`, { otp, signature, agree: true });
  const after = (await call(signer, 'GET', `/api/contracts/sign-requests?contractId=${contract.id}`)).body[0];
  return { result, after };
};

for (const [i, [label, content]] of broken.entries()) {
  const { result, after } = await sign(label, content, i);
  ok(`${label}: ký → 409 "PDF hỏng"`, result.status === 409 && result.body?.detail === 'Không mở được PDF (file hỏng hoặc có mật khẩu)', result);
  ok(`${label}: yêu cầu vẫn Pending, chưa có bản đã ký`, after.status === 'Pending' && !after.signedSha256 && !after.signedAt, after);
}
const good = await sign('PDF hợp lệ', valid, broken.length);
ok('PDF hợp lệ: ký → 200, Signed', good.result.status === 200 && good.after.status === 'Signed' && good.after.signedSha256?.length === 64, good);

console.log(`\n${pass}/${pass + fail} đạt`);
process.exit(fail ? 1 : 0);
