import type { IPageQuery, IProblemDetails } from '@/types/api';
import { isGatewayDown, maintenance } from '@/services/maintenance';

export class ApiError extends Error {
  constructor(
    public status: number,
    public problem: IProblemDetails = {},
  ) {
    super(problem.detail ?? problem.title ?? `HTTP ${status}`);
  }

  get messages(): string {
    const errs = Object.values(this.problem.errors ?? {}).flat();
    return errs.length ? errs.join(' ') : this.message;
  }
}

export async function http<T>(url: string, init: RequestInit = {}): Promise<T> {
  const isForm = init.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      credentials: 'include',
      headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), ...init.headers },
    });
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) maintenance.networkError();
    throw err;
  }
  if (isGatewayDown(res)) maintenance.gatewayDown();
  else maintenance.ok();
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => ({})));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const httpPost = <T>(url: string, body?: unknown) =>
  http<T>(url, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

export const httpUpload = <T>(url: string, file: File) => {
  const form = new FormData();
  form.append('file', file);
  return http<T>(url, { method: 'POST', body: form });
};

function dispositionName(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star) { try { return decodeURIComponent(star[1].trim().replace(/^"|"$/g, '')); } catch { } }
  const plain = /filename\s*=\s*("?)([^";]+)\1/i.exec(header);
  return plain ? plain[2].trim() : null;
}

export async function httpDownload(url: string, fallbackName: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: 'include' });
  } catch (err) {
    maintenance.networkError();
    throw err;
  }
  if (isGatewayDown(res)) maintenance.gatewayDown();
  else maintenance.ok();
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => ({})));
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = dispositionName(res.headers.get('Content-Disposition')) ?? fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export async function httpStream(url: string, signal?: AbortSignal): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: 'include', signal });
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) maintenance.networkError();
    throw err;
  }
  if (isGatewayDown(res)) maintenance.gatewayDown();
  else maintenance.ok();
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => ({})));
  return res;
}

export const pageQs = (q: IPageQuery) => `page=${q.page}&pageSize=${q.pageSize}`;
