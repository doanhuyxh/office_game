// E2E TEST-290: "Thiết bị · IP" ở Kết nối AI — grant OAuth lưu IP + UA lúc bấm "Cho phép" (không phải của /token), lần dùng cuối cập nhật
// qua Mcp (UA gốc, không còn phần bọc "OfficeHub.Mcp (…)"), nhật ký AI có nhãn thiết bị + UA cho cả tool MCP lẫn gọi API trực tiếp,
// dòng cũ (không có dữ liệu) trả null / FE hiện "—". IP giả lập bằng X-Forwarded-For (Api / Mcp tin loopback như sau nginx).
// CHỈ DB tạm (ghi SQL vào DB để giả dòng cũ). Cần Api + Mcp (+ Vite nếu chụp ảnh), lệnh dựng ở e2e/setup.md:
//   E2E_LOCAL_DB=1 API_URL=http://localhost:5290 MCP_URL=http://localhost:5291 PG_CONTAINER=oh-t290-pg PG_USER=e2e PG_DB=officehub_e2e \
//   ADMIN_LOGIN=… ADMIN_PASSWORD=… [BASE_URL=http://localhost:5192 SHOTS_DIR=…] bun scripts/dev/ai-device-e2e.ts
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { totp } from './totp';

if (process.env.E2E_LOCAL_DB !== '1') throw new Error('Chỉ chạy với DB tạm: đặt E2E_LOCAL_DB=1');
const API = process.env.API_URL ?? 'http://localhost:5290';
const MCP = process.env.MCP_URL ?? 'http://localhost:5291';
const PG = process.env.PG_CONTAINER ?? (() => { throw new Error('Thiếu PG_CONTAINER (container Postgres tạm)'); })();
const SHOTS = process.env.SHOTS_DIR;
const REDIRECT = 'http://127.0.0.1:8976/callback';
const UA = {
  browser: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  token: 'python-httpx/0.27.0',
  claudeCode: 'claude-code/2.1.3 (external, cli)',
  curl: 'curl/8.9.1',
};
const IP = { browser: '203.0.113.10', token: '198.51.100.7', mcp: '192.0.2.44', direct: '192.0.2.55' };

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 500) : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b64url = (b: Buffer) => b.toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const pkce = () => { const verifier = b64url(randomBytes(32)); return { verifier, challenge: b64url(createHash('sha256').update(verifier).digest()) }; };
const pick = (x: Response, n: string) => x.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => c.startsWith(n + '=')).at(-1) ?? '';
const psql = (sql: string) => {
  const r = Bun.spawnSync(['docker', 'exec', PG, 'psql', '-U', process.env.PG_USER ?? 'e2e', '-d', process.env.PG_DB ?? 'officehub_e2e', '-tAc', sql]);
  if (r.exitCode !== 0) throw new Error(`psql: ${r.stderr.toString()}`);
  return r.stdout.toString().trim();
};

// Admin bắt buộc 2FA: lần đầu tự bật, lần sau nhập mã; khoá lưu theo cổng Api (như office-docs-e2e.ts).
const KEYS_FILE = `${tmpdir()}/officehub-e2e-2fa-keys-${new URL(API).port}.json`;
const keys: Record<string, string> = existsSync(KEYS_FILE) ? JSON.parse(readFileSync(KEYS_FILE, 'utf8')) : {};
const loginAdmin = async (login: string, password: string): Promise<string> => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password }) });
  const body = await r.json().catch(() => null) as any;
  if (r.status === 403 && body?.title === '2fa_required') {
    const r2 = await fetch(`${API}/api/auth/login/2fa`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: pick(r, 'officehub.2fa') },
      body: JSON.stringify({ code: totp(keys[login]), isRecoveryCode: false, rememberMe: true }) });
    return pick(r2, 'officehub.auth');
  }
  let cookie = pick(r, 'officehub.auth');
  if (r.ok && body?.mustSetupTwoFactor) {
    const post = async (path: string, b: unknown) => {
      const x = await fetch(API + path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(b) });
      cookie = pick(x, 'officehub.auth') || cookie;
      return (await x.json().catch(() => null)) as any;
    };
    const s2 = await post('/api/auth/2fa/setup', {});
    await post('/api/auth/2fa/enable', { code: totp(s2.sharedKey) });
    keys[login] = s2.sharedKey;
    writeFileSync(KEYS_FILE, JSON.stringify(keys));
  }
  return cookie;
};
const cookie = await loginAdmin(process.env.ADMIN_LOGIN ?? '', process.env.ADMIN_PASSWORD ?? '');
if (!cookie) throw new Error('Không đăng nhập được admin (ADMIN_LOGIN / ADMIN_PASSWORD)');
const me = await (await fetch(`${API}/api/auth/me`, { headers: { cookie } })).json() as any;
const grants = async () => (await (await fetch(`${API}/api/oauth/grants`, { headers: { cookie } })).json()) as any[];
const activity = async () => (await (await fetch(`${API}/api/audit/ai-requests?page=1&pageSize=50`, { headers: { cookie } })).json()).items as any[];

// 1) Kết nối: DCR → bấm "Cho phép" từ trình duyệt (UA Chrome / macOS, IP 203.0.113.10) → /token từ "máy chủ" khác (httpx, IP khác)
const reg = await (await fetch(`${API}/api/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ client_name: 'Claude Code (officehub)', redirect_uris: [REDIRECT] }) })).json() as any;
const connect = async (browser: { ua: string; ip: string }) => {
  const p = pkce();
  const params = { response_type: 'code', client_id: reg.client_id, redirect_uri: REDIRECT, code_challenge: p.challenge, code_challenge_method: 'S256', state: 's', scope: 'officehub' };
  const allow = await (await fetch(`${API}/api/oauth/authorize`, { method: 'POST',
    headers: { cookie, 'content-type': 'application/json', 'user-agent': browser.ua, 'x-forwarded-for': browser.ip },
    body: JSON.stringify({ ...params, approve: true }) })).json() as any;
  const code = new URL(allow.redirectTo).searchParams.get('code')!;
  const tok = await (await fetch(`${API}/api/oauth/token`, { method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA.token, 'x-forwarded-for': IP.token },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: reg.client_id, code_verifier: p.verifier }) })).json() as any;
  return tok;
};
const tok = await connect({ ua: UA.browser, ip: IP.browser });
ok('đổi mã lấy token', tok.access_token?.startsWith('ohk_'), tok);
let g = (await grants()).find((x) => x.status === 'Active');
ok('grant mới: thiết bị + IP lúc bấm "Cho phép" (không phải của /token)',
  g?.createdDevice === 'Chrome 142 · macOS' && g?.createdIp === IP.browser && g?.createdUserAgent === UA.browser, g);
ok('grant mới: chưa có thiết bị lần dùng cuối', g?.lastIp == null && g?.lastUserAgent == null, g);

// 2) Gọi tool MCP từ "Claude Code" (IP 192.0.2.44) → Mcp chuyển Api kèm X-Forwarded-For + UA bọc "OfficeHub.Mcp (…)"
const mcp = async (method: string, params: unknown) => {
  const res = await fetch(`${MCP}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${tok.access_token}`, 'content-type': 'application/json',
    accept: 'application/json, text/event-stream', 'user-agent': UA.claudeCode, 'x-forwarded-for': IP.mcp },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const t = await res.text();
  const d = t.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? t;
  try { return { status: res.status, body: JSON.parse(d) }; } catch { return { status: res.status, body: t }; }
};
const init = await mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } });
ok('MCP initialize', init.status === 200, init.body);
const call = await mcp('tools/call', { name: 'list_projects', arguments: {} });
ok('tool list_projects chạy', call.status === 200 && !call.body?.result?.isError, call.body);

// 3) Gọi API trực tiếp bằng token (curl, IP 192.0.2.55)
const direct = await fetch(`${API}/api/projects`, { headers: { authorization: `Bearer ${tok.access_token}`, 'user-agent': UA.curl, 'x-forwarded-for': IP.direct } });
ok('gọi API trực tiếp bằng token', direct.status === 200, direct.status);

await sleep(2000); // AiAuditWriter ghi nền
const rows = await activity();
const toolRow = rows.find((r) => r.tool === 'list_projects');
ok('nhật ký: tool MCP → thiết bị "Claude Code 2.1", IP client thật', toolRow?.device === 'Claude Code 2.1' && toolRow?.ip === IP.mcp, toolRow);
ok('nhật ký: UA đã bóc phần bọc OfficeHub.Mcp', toolRow?.userAgent === UA.claudeCode, toolRow?.userAgent);
const gateRow = rows.find((r) => r.path === '/api/auth/me' && r.ip === IP.mcp && r.userAgent !== 'OfficeHub.Mcp/internal');
ok('nhật ký: lệnh Mcp kiểm tra token (BearerGate) cũng có thiết bị', gateRow?.device === 'Claude Code 2.1' && gateRow?.userAgent === UA.claudeCode, gateRow);
const directRow = rows.find((r) => r.path === '/api/projects' && !r.tool);
ok('nhật ký: gọi API trực tiếp → "curl" + IP', directRow?.device === 'curl' && directRow?.ip === IP.direct && directRow?.userAgent === UA.curl, directRow);
const internal = rows.filter((r) => r.userAgent === 'OfficeHub.Mcp/internal');
ok('nhật ký: lệnh Mcp tự gọi (báo hiện diện bot) ghi nhãn nội bộ, IP client', internal.every((r) => r.device === 'OfficeHub MCP (nội bộ)' && r.ip === IP.mcp), internal);
ok('nhật ký: không dòng nào còn UA "OfficeHub.Mcp ("', rows.every((r) => !r.userAgent?.startsWith('OfficeHub.Mcp (')), rows.map((r) => r.userAgent));

g = (await grants()).find((x) => x.id === g.id);
ok('grant: thiết bị lần dùng cuối = Claude Code qua Mcp (lệnh đầu tiên trong 5 phút)',
  g?.lastDevice === 'Claude Code 2.1' && g?.lastIp === IP.mcp && g?.lastUserAgent === UA.claudeCode, g);
ok('grant: thiết bị lúc tạo giữ nguyên', g?.createdIp === IP.browser && g?.createdDevice === 'Chrome 142 · macOS', g);

// 4) Grant / dòng nhật ký cũ (trước TEST-290): không có dữ liệu → null
const tok2 = await connect({ ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36', ip: '203.0.113.20' });
const g2 = (await grants()).find((x) => x.status === 'Active' && x.id !== g.id);
ok('grant thứ hai (Windows) có thiết bị riêng', g2?.createdDevice === 'Chrome 142 · Windows' && g2?.createdIp === '203.0.113.20' && !!tok2.access_token, g2);
psql(`UPDATE identity.oauth_grants SET "CreatedIp" = NULL, "CreatedUserAgent" = NULL, "LastIp" = NULL, "LastUserAgent" = NULL, "CreatedAt" = "CreatedAt" - interval '30 days' WHERE "Id" = '${g2.id}'`);
psql(`INSERT INTO audit.ai_requests ("Id","OccurredAt","UserId","TokenId","ClientName","ViaOAuth","Tool","Method","Path","Status","DurationMs","Ip","RequestSummary","UserAgent")
  VALUES (gen_random_uuid(), now() - interval '1 day', '${me.id}', gen_random_uuid(), 'Claude Code (officehub)', true, 'list_my_tasks', 'GET', '/api/projects/my-tasks', 200, 12, NULL, NULL, NULL)`);
const old = (await grants()).find((x) => x.id === g2.id);
ok('grant cũ: các trường thiết bị null', old && old.createdDevice == null && old.createdIp == null && old.lastDevice == null, old);
const oldRow = (await activity()).find((r) => r.path === '/api/projects/my-tasks');
ok('dòng nhật ký cũ: device / userAgent / ip null', oldRow && oldRow.device == null && oldRow.userAgent == null && oldRow.ip == null, oldRow);

// 5) Quyền không đổi: token AI không đọc được grant / nhật ký
ok('token AI không đọc được nhật ký (403)', (await fetch(`${API}/api/audit/ai-requests`, { headers: { authorization: `Bearer ${tok.access_token}` } })).status === 403);

// 6) Ảnh giao diện (tuỳ chọn): bảng "Ứng dụng đã kết nối" + "Hoạt động gần đây", tooltip UA đầy đủ
if (SHOTS) {
  const { BASE, launch } = await import('./cdp');
  const br = await launch(9390, `${tmpdir()}/oh-t290-chrome`, 1440, 1100);
  const [name, value] = [cookie.slice(0, cookie.indexOf('=')), cookie.slice(cookie.indexOf('=') + 1)];
  await br.send('Network.enable');
  await br.send('Network.setCookie', { name, value, url: BASE, httpOnly: true });
  await br.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await br.go(`${BASE}/ai-access`, 5000);
  const cells = await br.evalJs(`[...document.querySelectorAll('[data-testid=device-cell]')].map((e) => e.innerText)`) as string[];
  ok('UI: có ô "Thiết bị · IP" ở cả hai bảng', cells.some((c) => c.includes('Chrome 142 · macOS') && c.includes(IP.browser))
    && cells.some((c) => c.includes('Claude Code 2.1') && c.includes(IP.mcp)) && cells.some((c) => c.includes('curl')), cells);
  const dashes = await br.evalJs(`[...document.querySelectorAll('td')].filter((td) => td.innerText.trim() === '—').length`) as number;
  ok('UI: grant / dòng cũ hiện "—"', dashes >= 2, dashes);
  await br.evalJs(`document.querySelector('table').scrollIntoView({ block: 'start' }); window.scrollBy(0, -140)`);
  await br.sleep(400);
  // Rê chuột vào ô thiết bị của grant mới → tooltip UA đầy đủ + lần dùng cuối
  const pt = await br.evalJs(`(() => { const e = [...document.querySelectorAll('[data-testid=device-cell]')].find((x) => x.innerText.includes('${IP.browser}'));
    const r = e.getBoundingClientRect(); return { x: r.x + 20, y: r.y + 8 }; })()`) as { x: number; y: number };
  for (let i = 0; i < 3; i++) await br.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x + i, y: pt.y });
  await br.sleep(800);
  const tip = await br.evalJs(`document.querySelector('[data-slot=tooltip-content]')?.innerText ?? ''`) as string;
  ok('UI: tooltip có UA đầy đủ + thiết bị lần dùng cuối', tip.includes(UA.browser) && tip.includes('Lần dùng cuối') && tip.includes('Claude Code 2.1'), tip);
  await br.shot(`${SHOTS}/1-ung-dung-da-ket-noi.png`);
  await br.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
  await br.evalJs(`[...document.querySelectorAll('table')].at(-1).scrollIntoView({ block: 'start' }); window.scrollBy(0, -120)`);
  await br.sleep(600);
  await br.shot(`${SHOTS}/2-hoat-dong-gan-day.png`);
  br.close();
}

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
