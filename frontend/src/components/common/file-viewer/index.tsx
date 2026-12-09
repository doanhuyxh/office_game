import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronLeft, ChevronRight, Code, Download, ExternalLink, Eye, FileQuestion, RotateCw, ShieldCheck, X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Button } from '@/components/common/button';
import { modalOverlayClassName } from '@/components/common/modal-overlay';
import { httpStream } from '@/services/api-client';
import { cn } from '@/utils/cn';
import { errorMessage } from '@/utils/errors';

/** Cách xem trước do back-end quyết định theo đuôi tệp (`previewKind` trong DTO). `none` = chỉ tải về. */
export type FilePreviewKind = 'image' | 'pdf' | 'docx' | 'html' | 'text' | 'none';

/** Một tệp trong trình xem. `contentUrl(raw)` = endpoint nội dung cùng domain (cookie); `raw` = mã gốc HTML. */
export interface FileViewerItem {
  id: string;
  fileName: string;
  previewKind: FilePreviewKind;
  contentUrl: (raw?: boolean) => string;
  /** Link tải về (presigned, `attachment`). */
  downloadUrl: string;
  /** Dòng phụ dưới tên: dung lượng · người tải · giờ · ngữ cảnh (mốc…). */
  meta?: string;
}

/** Nhãn + màu ô loại tệp (đỏ PDF · xanh Word · cam HTML · xám khác) — dùng chung cho chip ngoài danh sách. */
export function fileKindBadge(kind: FilePreviewKind, fileName: string): { label: string; className: string } {
  const ext = fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.') + 1).toUpperCase().slice(0, 4) : 'TỆP';
  switch (kind) {
    case 'pdf': return { label: 'PDF', className: 'bg-destructive text-destructive-foreground' };
    case 'docx': return { label: 'DOC', className: 'bg-info text-info-foreground' };
    case 'html': return { label: 'HTML', className: 'bg-warning text-warning-foreground' };
    default: return { label: ext, className: 'bg-muted-foreground/70 text-background' };
  }
}

/** Ô vuông nhỏ ghi loại tệp. */
export function FileKindIcon({ kind, fileName, className }: { kind: FilePreviewKind; fileName: string; className?: string }) {
  const b = fileKindBadge(kind, fileName);
  return (
    <span className={cn('inline-flex h-7 w-9 shrink-0 items-center justify-center rounded-sm text-[10px] font-bold tracking-wide', b.className, className)} aria-hidden>
      {b.label}
    </span>
  );
}

/**
 * Trình xem tệp dùng chung (TEST-284) — PDF (`<iframe>` trình xem của trình duyệt), Word .docx (docx-preview, bản gần đúng),
 * HTML (bản đã làm sạch ở server, hiện trong `<iframe sandbox srcdoc>` không script + CSP chặn mọi tài nguyên ngoài; nút Mã nguồn = chữ thuần),
 * chữ thuần (`<pre>`). Ảnh vẫn dùng `ImageViewer`. Nhiều tệp → ‹ › / ← → "Tệp i / n". Đóng: Esc, ✕.
 */
export function FileViewerDialog({ files, index, onIndex }: { files: FileViewerItem[]; index: number | null; onIndex: (i: number | null) => void }) {
  const cur = index !== null ? files[index] ?? null : null;
  const many = files.length > 1;
  const contentRef = useRef<HTMLDivElement>(null);
  const go = (d: number) => { if (index !== null && many) onIndex((index + d + files.length) % files.length); };
  const onKeyDown = (e: KeyboardEvent) => {
    // Phím trong khung xem (cuộn chữ) không chuyển tệp; chỉ khi tiêu điểm ở khung ngoài / thanh trên
    if (e.target instanceof HTMLElement && e.target.closest('[data-file-viewer-body]')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  };
  const iconBtn = 'size-9 shrink-0';

  return (
    <DialogPrimitive.Root open={cur !== null} onOpenChange={(o) => !o && onIndex(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay data-slot="file-viewer-overlay" className={modalOverlayClassName} />
        <DialogPrimitive.Content
          ref={contentRef}
          tabIndex={-1}
          onOpenAutoFocus={(e) => { e.preventDefault(); contentRef.current?.focus(); }}
          onKeyDown={onKeyDown}
          className="fixed inset-2 z-50 flex flex-col overflow-hidden rounded-lg border bg-background shadow-lg outline-none sm:inset-6 lg:inset-x-[8vw]"
          data-testid="file-viewer"
        >
          <DialogPrimitive.Title className="sr-only">{cur?.fileName ?? 'Tệp'}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Xem trước tệp. Mũi tên trái / phải để chuyển tệp, Esc để đóng.</DialogPrimitive.Description>
          {cur && (
            <>
              <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
                <FileKindIcon kind={cur.previewKind} fileName={cur.fileName} />
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="truncate text-sm font-medium" title={cur.fileName} data-testid="file-viewer-filename">{cur.fileName}</div>
                  {cur.meta && <div className="truncate text-xs text-muted-foreground">{cur.meta}</div>}
                </div>
                {many && index !== null && (
                  <div className="flex shrink-0 items-center">
                    <Button variant="ghost" size="icon" className={iconBtn} onClick={() => go(-1)} aria-label="Tệp trước" title="Tệp trước (←)" data-testid="file-viewer-prev"><ChevronLeft /></Button>
                    <span className="px-1 text-xs text-muted-foreground tabular-nums" data-testid="file-viewer-counter">Tệp {index + 1} / {files.length}</span>
                    <Button variant="ghost" size="icon" className={iconBtn} onClick={() => go(1)} aria-label="Tệp sau" title="Tệp sau (→)" data-testid="file-viewer-next"><ChevronRight /></Button>
                  </div>
                )}
                {cur.previewKind === 'pdf' && (
                  <Button asChild variant="ghost" size="icon" className={iconBtn}>
                    <a href={cur.contentUrl()} target="_blank" rel="noopener noreferrer" aria-label="Mở tab mới" title="Mở tab mới" data-testid="file-viewer-open"><ExternalLink /></a>
                  </Button>
                )}
                <Button asChild variant="ghost" size="icon" className={iconBtn}>
                  <a href={cur.downloadUrl} download={cur.fileName} target="_blank" rel="noopener noreferrer" aria-label="Tải về" title="Tải về" data-testid="file-viewer-download"><Download /></a>
                </Button>
                <DialogPrimitive.Close asChild>
                  <Button variant="ghost" size="icon" className={iconBtn} aria-label="Đóng" title="Đóng (Esc)" data-testid="file-viewer-close"><X /></Button>
                </DialogPrimitive.Close>
              </div>
              <div className="relative min-h-0 flex-1 bg-muted/40" data-file-viewer-body>
                <Body key={cur.id} file={cur} />
              </div>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Body({ file }: { file: FileViewerItem }) {
  switch (file.previewKind) {
    case 'pdf': return <PdfBody file={file} />;
    case 'docx': return <DocxBody file={file} />;
    case 'html': return <HtmlBody file={file} />;
    case 'text': return <TextBody file={file} />;
    default: return <Unsupported file={file} />;
  }
}

/** Tải nội dung qua cookie (TanStack Query, không giữ cache lâu — tệp có thể bị xoá / đổi quyền). */
function useContent<T>(file: FileViewerItem, kind: string, read: (r: Response) => Promise<T>, raw = false, enabled = true) {
  return useQuery({
    queryKey: ['file-viewer', file.id, kind, raw],
    queryFn: async ({ signal }) => read(await httpStream(file.contentUrl(raw), signal)),
    enabled,
    retry: false,
    staleTime: 0,
    gcTime: 60_000,
  });
}

/** Khung trang mờ khi đang tải. */
function PageSkeleton() {
  return (
    <div className="absolute inset-0 flex justify-center overflow-hidden p-6" data-testid="file-viewer-loading" aria-label="Đang tải">
      <div className="w-full max-w-3xl animate-pulse space-y-3 rounded-md bg-background p-8 shadow-sm">
        <div className="h-5 w-1/2 rounded-sm bg-muted" />
        {Array.from({ length: 9 }, (_, i) => <div key={i} className={cn('h-3 rounded-sm bg-muted', i % 3 === 2 ? 'w-2/3' : 'w-full')} />)}
      </div>
    </div>
  );
}

function ErrorState({ file, error, onRetry }: { file: FileViewerItem; error: unknown; onRetry: () => void }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm" data-testid="file-viewer-error">
      <AlertTriangle className="size-10 text-destructive" />
      <div className="font-medium">Không xem trước được tệp</div>
      <div className="max-w-md text-muted-foreground">{errorMessage(error)}</div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry}><RotateCw /> Thử lại</Button>
        <Button asChild size="sm"><a href={file.downloadUrl} download={file.fileName} target="_blank" rel="noopener noreferrer"><Download /> Tải về</a></Button>
      </div>
    </div>
  );
}

function Unsupported({ file }: { file: FileViewerItem }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm" data-testid="file-viewer-unsupported">
      <FileQuestion className="size-10 text-muted-foreground" />
      <div className="font-medium">Loại tệp này chưa xem trước được</div>
      <Button asChild size="sm"><a href={file.downloadUrl} download={file.fileName} target="_blank" rel="noopener noreferrer"><Download /> Tải về</a></Button>
    </div>
  );
}

function Notice({ icon, children, actions }: { icon: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b bg-warning/15 px-3 py-1.5 text-xs" data-testid="file-viewer-notice">
      <span className="shrink-0 text-warning">{icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
      {actions}
    </div>
  );
}

function PdfBody({ file }: { file: FileViewerItem }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      {!loaded && <PageSkeleton />}
      <iframe src={file.contentUrl()} title={file.fileName} onLoad={() => setLoaded(true)} className="absolute inset-0 size-full border-0 bg-background"
        data-testid="file-viewer-pdf" />
    </>
  );
}

/** Link trong tài liệu Word: chỉ http(s) / mailto, mở tab mới; còn lại (javascript:…) gỡ href. */
function safeLinks(root: HTMLElement) {
  root.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#')) return;
    if (/^(https?:|mailto:)/i.test(href)) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer nofollow'); }
    else a.removeAttribute('href');
  });
}

function DocxBody({ file }: { file: FileViewerItem }) {
  const q = useContent(file, 'docx', (r) => r.arrayBuffer());
  const ref = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState<'idle' | 'ok' | Error>('idle');
  useEffect(() => {
    const el = ref.current;
    if (!q.data || !el) return;
    let alive = true;
    // Nạp lười: docx-preview (+ jszip) chỉ tải khi mở tệp Word
    import('docx-preview')
      .then(({ renderAsync }) => renderAsync(q.data, el, el, { inWrapper: true, breakPages: true, renderAltChunks: false, renderComments: false, experimental: false }))
      .then(() => { if (alive) { safeLinks(el); setRendered('ok'); } })
      .catch((e: unknown) => { if (alive) setRendered(e instanceof Error ? e : new Error('Tệp Word hỏng hoặc không đọc được')); });
    return () => { alive = false; el.replaceChildren(); };
  }, [q.data]);
  const err = q.error ?? (rendered instanceof Error ? new Error(`Không đọc được tệp Word: ${rendered.message}`) : null);
  return (
    <div className="absolute inset-0 flex flex-col">
      <Notice icon={<AlertTriangle className="size-3.5" />}>Bản xem gần đúng — phông chữ, ngắt trang có thể khác Word. Bản gốc: Tải về.</Notice>
      <div className="relative min-h-0 flex-1 overflow-auto" tabIndex={0}>
        {err ? <ErrorState file={file} error={err} onRetry={() => { setRendered('idle'); void q.refetch(); }} />
          : rendered !== 'ok' && <PageSkeleton />}
        <div ref={ref} className={cn('[&_.docx-wrapper]:bg-transparent!', rendered !== 'ok' && 'invisible')} data-testid="file-viewer-docx" />
      </div>
    </div>
  );
}

/** Tài liệu cho iframe srcdoc: CSP chặn mọi tải ngoài + script (lớp hai, sau khi server đã làm sạch). */
const srcDoc = (body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`
  + `<style>body{font-family:system-ui,sans-serif;margin:24px;color:#111;background:#fff;line-height:1.5;word-wrap:break-word}img{max-width:100%;height:auto}table{border-collapse:collapse}</style>`
  + `</head><body>${body}</body></html>`;

function HtmlBody({ file }: { file: FileViewerItem }) {
  const [source, setSource] = useState(false);
  const clean = useContent(file, 'html', (r) => r.text());
  const raw = useContent(file, 'html', (r) => r.text(), true, source);
  const q = source ? raw : clean;
  return (
    <div className="absolute inset-0 flex flex-col">
      <Notice icon={<ShieldCheck className="size-3.5" />}
        actions={(
          <div className="flex shrink-0 rounded-md border bg-background p-0.5" role="group" aria-label="Chế độ xem">
            <Button variant={source ? 'ghost' : 'secondary'} size="sm" className="h-6 px-2 text-xs" aria-pressed={!source} onClick={() => setSource(false)} data-testid="file-viewer-html-view"><Eye /> Bản xem</Button>
            <Button variant={source ? 'secondary' : 'ghost'} size="sm" className="h-6 px-2 text-xs" aria-pressed={source} onClick={() => setSource(true)} data-testid="file-viewer-html-source"><Code /> Mã nguồn</Button>
          </div>
        )}>
        Chế độ an toàn: đã tắt script, biểu mẫu, link và ảnh / CSS tải từ ngoài.
      </Notice>
      <div className="relative min-h-0 flex-1">
        {q.isPending ? <PageSkeleton />
          : q.isError ? <ErrorState file={file} error={q.error} onRetry={() => void q.refetch()} />
          : source ? <TextPre text={q.data} testId="file-viewer-html-raw" />
          : <iframe sandbox="" srcDoc={srcDoc(q.data)} title={file.fileName} referrerPolicy="no-referrer" className="absolute inset-0 size-full border-0 bg-white" data-testid="file-viewer-html" />}
      </div>
    </div>
  );
}

function TextPre({ text, testId }: { text: string; testId: string }) {
  return (
    <div className="absolute inset-0 overflow-auto" tabIndex={0}>
      <pre className="min-h-full p-4 font-mono text-xs/relaxed whitespace-pre-wrap text-foreground" data-testid={testId}>{text}</pre>
    </div>
  );
}

function TextBody({ file }: { file: FileViewerItem }) {
  const q = useContent(file, 'text', (r) => r.text());
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState file={file} error={q.error} onRetry={() => void q.refetch()} />;
  return <TextPre text={q.data} testId="file-viewer-text" />;
}
