// Chrome headless qua DevTools Protocol (không cần Playwright, chỉ cần Google Chrome trên macOS). Mỗi phiên một profile riêng → cookie riêng.
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

/** Gốc FE (đổi khi chạy Vite ở cổng khác): BASE_URL=http://localhost:5174 */
export const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
/** Đường dẫn Chrome: `CHROME_PATH` (Windows / Linux), mặc định Chrome trên macOS; Windows có Chrome ở chỗ cài chuẩn thì tự dùng. */
const CHROME = process.env.CHROME_PATH
  ?? (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');

/** `port` = 0: Chrome tự chọn cổng trống (không đụng Chrome còn sót / lượt chạy song song). */
export async function launch(port: number, profile: string, width = 1440, height = 900, extraArgs: string[] = []) {
  const portFile = join(profile, 'DevToolsActivePort');
  if (port === 0) rmSync(portFile, { force: true });
  const chrome = Bun.spawn([CHROME, '--headless=new', `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--hide-scrollbars', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...extraArgs, 'about:blank'],
    { stdout: 'ignore', stderr: 'ignore' });
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let page: any, seen = 'không kết nối được';
  for (let i = 0; i < 100 && !page; i++) {
    try {
      const at = port || Number(readFileSync(portFile, 'utf8').split('\n')[0]);
      const targets: any[] = await (await fetch(`http://127.0.0.1:${at}/json`)).json();
      seen = targets.map((t) => t.type).join(', ') || 'không có target';
      page = targets.find((t) => t.type === 'page');
    } catch {}
    if (!page) await sleep(200);
  }
  if (!page) {
    chrome.kill();
    throw new Error(`Chrome không mở được trang để điều khiển (cổng ${port || 'tự chọn'}, target: ${seen})`);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map<number, (v: any) => void>(); const errors: string[] = [];
  /** Nghe sự kiện CDP (vd `Fetch.requestPaused`) — thêm cho TEST-148 (ảnh trả chậm). */
  const listeners = new Map<string, ((params: any) => void)[]>();
  const on = (method: string, fn: (params: any) => void) => { listeners.set(method, [...(listeners.get(method) ?? []), fn]); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data as string);
    if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); }
    if (m.method) for (const fn of listeners.get(m.method) ?? []) fn(m.params);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a: any) => a.value ?? a.description).join(' '));
  };
  const send = (method: string, params: any = {}) => new Promise<any>((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const evalJs = async (expr: string) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result?.result?.value; };
  const shot = async (path: string) => { const r = await send('Page.captureScreenshot', { format: 'png' }); await Bun.write(path, Buffer.from(r.result.data, 'base64')); };
  const go = async (url: string, wait = 2500) => { await send('Page.navigate', { url }); await sleep(wait); };
  const key = async (k: string, ms: number) => {
    const code = { w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD', e: 'KeyE', q: 'KeyQ', r: 'KeyR', m: 'KeyM' }[k] ?? k;
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, text: k });
    await sleep(ms);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code });
  };
  const login = async (user: string, password: string) => {
    await go(`${BASE}/login`, 1500);
    return evalJs(`fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:${JSON.stringify(user)},password:${JSON.stringify(password)}})}).then(r=>r.status)`);
  };
  return { send, on, evalJs, shot, go, key, login, sleep, errors, close: () => { ws.close(); chrome.kill(); } };
}
