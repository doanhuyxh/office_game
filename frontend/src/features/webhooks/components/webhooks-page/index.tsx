import { useMemo, useState } from 'react';
import { Ban, KeyRound, Search, Webhook } from 'lucide-react';
import { Badge } from '@/components/common/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/common/card';
import { Input } from '@/components/common/input';
import { Skeleton } from '@/components/common/skeleton';
import { PageHeader } from '@/components/layout/PageHeader';
import { errorMessage } from '@/utils/errors';
import { useWebhookCatalog } from '../../hooks/use-webhooks';
import type { IWebhook } from '../../types/webhooks.types';

const METHOD_VARIANT: Record<string, 'default' | 'secondary' | 'outline'> = { GET: 'secondary', POST: 'default' };

function WebhookCard({ w }: { w: IWebhook }) {
  return (
    <Card className="gap-3" data-testid="webhook">
      <CardHeader className="gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">{w.title}</CardTitle>
          <Badge variant="outline">{w.host}</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={METHOD_VARIANT[w.method] ?? 'outline'} className="font-mono">{w.method}</Badge>
          <code className="font-mono text-xs break-all text-primary">{w.path}</code>
        </div>
        <CardDescription className="text-xs">{w.description}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-xs">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted-foreground">Bên gọi</dt>
          <dd>{w.caller}</dd>
          <dt className="text-muted-foreground">Phạm vi</dt>
          <dd>{w.exposure}</dd>
          <dt className="text-muted-foreground">Xác thực</dt>
          <dd className="grid gap-1">
            <span>{w.auth}</span>
            {(w.authHeader || w.authSettings.length > 0) && (
              <span className="flex flex-wrap items-center gap-1.5">
                <KeyRound className="size-3.5 text-muted-foreground" />
                {w.authHeader && <code className="font-mono">{w.authHeader}</code>}
                {w.authSettings.map((s) => <code key={s} className="rounded-xs bg-muted px-1 font-mono">{s}</code>)}
              </span>
            )}
          </dd>
          <dt className="text-muted-foreground">Trả về</dt>
          <dd>{w.response}</dd>
          {w.limits && (
            <>
              <dt className="text-muted-foreground">Giới hạn</dt>
              <dd>{w.limits}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Mã nguồn</dt>
          <dd className="grid gap-0.5">{w.sources.map((s) => <code key={s} className="font-mono break-all">{s}</code>)}</dd>
        </dl>
        <div className="grid gap-1.5">
          <span className="font-medium text-muted-foreground">Tham số</span>
          {w.params.length === 0 ? (
            <span className="text-muted-foreground/80">Không có</span>
          ) : (
            <ul className="grid gap-1.5">
              {w.params.map((p) => (
                <li key={`${p.in}:${p.name}`} className="grid gap-0.5 rounded-md border bg-muted/30 px-2 py-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <code className="font-mono font-medium">{p.name}</code>
                    <Badge variant="outline" className="px-1.5 py-0 text-[10px]">{p.in}</Badge>
                    <span className="text-muted-foreground">{p.type}</span>
                    <Badge variant={p.required ? 'default' : 'outline'} className="px-1.5 py-0 text-[10px]">
                      {p.required ? 'bắt buộc' : 'tuỳ chọn'}
                    </Badge>
                  </div>
                  <span className="text-muted-foreground">{p.description}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Danh mục endpoint nhận dữ liệu từ bên ngoài (webhook, endpoint nội bộ giữa các host, link công khai) — chỉ quản trị viên (TEST-326).
 * Dữ liệu do BE trả (`GET /api/system/webhooks`, catalog tĩnh `WebhookCatalog`, test kiến trúc giữ khớp code). Không hiện giá trị khoá.
 */
export function WebhooksPage() {
  const { data, isLoading, error } = useWebhookCatalog();
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const kw = q.trim().toLowerCase();
    const items = (data?.items ?? []).filter(
      (w) => !kw || `${w.title} ${w.path} ${w.description} ${w.caller} ${w.host}`.toLowerCase().includes(kw),
    );
    const map = new Map<string, IWebhook[]>();
    for (const w of items) map.set(w.group, [...(map.get(w.group) ?? []), w]);
    return [...map.entries()];
  }, [data, q]);
  const shown = groups.reduce((n, [, ws]) => n + ws.length, 0);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Webhook nhận dữ liệu" />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><Webhook className="size-4 text-muted-foreground" /> Điểm nhận dữ liệu từ bên ngoài</CardTitle>
          <CardDescription>
            Các endpoint không đi qua phiên đăng nhập của nhân viên: webhook / callback, endpoint nội bộ giữa Api · Realtime · Mcp, link công khai.
            Khoá xác thực chỉ ghi tên biến `.env`, không hiện giá trị.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="text-sm">
            <span className="text-muted-foreground">Số endpoint: </span>
            <span className="font-medium">{data?.items.length ?? '…'}</span>
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Không tính là webhook</span>
            <ul className="grid gap-1 text-xs text-muted-foreground">
              {(data?.excluded ?? []).map((x) => (
                <li key={x.path} className="flex gap-1.5">
                  <Ban className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  <span><code className="font-mono">{x.path}</code> — {x.reason}</span>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      <div className="relative max-w-sm">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" placeholder="Tìm theo đường dẫn, tên, bên gọi…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="webhook-search" />
      </div>

      {isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-48" />)}
        </div>
      ) : error ? (
        <p className="py-10 text-center text-sm text-destructive">{errorMessage(error)}</p>
      ) : shown === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Không có endpoint nào khớp "{q}".</p>
      ) : (
        groups.map(([name, ws]) => (
          <section key={name} className="grid gap-3">
            <h2 className="text-sm font-semibold">{name} <span className="text-muted-foreground">({ws.length})</span></h2>
            <div className="grid gap-4 lg:grid-cols-2">
              {ws.map((w) => <WebhookCard key={w.id} w={w} />)}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
