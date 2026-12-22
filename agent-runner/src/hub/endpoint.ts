import { errText, log } from '../log';

export const hubUrl = (mcpUrl: string, path: string) => `${mcpUrl.replace(/\/+$/, '')}/${path}`;

export type HubOutcome =
  | { status: 'ok'; response: Response }
  | { status: 'invalid' | 'denied' | 'missing'; code: number; detail: string }
  | { status: 'error'; code?: number; detail: string };

export type HubFailure = Exclude<HubOutcome, { status: 'ok' }>;

export const failureKey = (o: HubFailure) => (o.code === undefined ? o.detail : `status=${o.code}`);

export const isTransient = (o: HubFailure) =>
  o.status === 'error' && (o.code === undefined || o.code === 429 || o.code >= 500);

export class HubEndpoint {
  readonly url: string;

  constructor(
    mcpUrl: string,
    path: string,
    private readonly token: string,
  ) {
    this.url = hubUrl(mcpUrl, path);
  }

  post(body: unknown, timeoutMs: number): Promise<HubOutcome> {
    return this.request(this.url, timeoutMs, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  get(query: Record<string, string>, timeoutMs: number): Promise<HubOutcome> {
    const url = `${this.url}?${new URLSearchParams(query)}`;
    return this.request(url, timeoutMs, { headers: { authorization: `Bearer ${this.token}` } });
  }

  private async request(url: string, timeoutMs: number, init: RequestInit): Promise<HubOutcome> {
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      return { status: 'error', detail: errText(e) };
    }
    if (res.ok) return { status: 'ok', response: res };
    const code = res.status;
    const detail = await problemDetail(res);
    if (code === 400 || code === 413) return { status: 'invalid', code, detail };
    if (code === 401 || code === 403) return { status: 'denied', code, detail };
    if (code === 404 || code === 405) return { status: 'missing', code, detail };
    return { status: 'error', code, detail };
  }
}

async function problemDetail(res: Response): Promise<string> {
  let text: string;
  try {
    text = await res.text();
  } catch {
    return '';
  }
  try {
    const detail = JSON.parse(text)?.detail;
    if (typeof detail === 'string') return detail.slice(0, 300);
  } catch {}
  return text.slice(0, 200);
}

export class FailureLog {
  private last?: string;

  constructor(private readonly agent: string) {}

  warn(key: string, message: string, fields: Record<string, unknown> = {}) {
    if (key === this.last) return;
    this.last = key;
    log('warn', message, { agent: this.agent, error: key, ...fields });
  }

  recovered(message: string) {
    if (!this.last) return;
    this.last = undefined;
    log('info', message, { agent: this.agent });
  }

  clear() {
    this.last = undefined;
  }
}
