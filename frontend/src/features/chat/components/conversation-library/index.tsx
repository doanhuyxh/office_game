import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download, FileText, Link2 } from 'lucide-react';
import { Button } from '@/components/common/button';
import { ImageViewer, type ImageViewerItem } from '@/components/common/image-viewer';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/common/tabs';
import { Spinner } from '@/components/feedback/Spinner';
import { formatDate, formatDateTime } from '@/utils/date';
import { useConversationLibrary } from '../../hooks/useConversationLibrary';
import type { ILibraryItem, LibraryKind } from '../../types/chat.types';
import { downloadAttachment } from '../../utils/attachments';
import { formatBytes } from '../../utils/labels';

const TABS: { kind: LibraryKind; label: string; empty: string }[] = [
  { kind: 'media', label: 'Ảnh', empty: 'Chưa có ảnh nào trong hội thoại.' },
  { kind: 'files', label: 'Tệp', empty: 'Chưa có tệp nào trong hội thoại.' },
  { kind: 'links', label: 'Link', empty: 'Chưa có link nào trong hội thoại.' },
];

/**
 * Kho Ảnh · Tệp · Link của hội thoại (ngăn cài đặt — TEST-285). Tab chưa mở thì chưa tải (Radix bỏ nội dung tab ẩn).
 * Ảnh: lưới, bấm mở trình xem dùng chung (chuyển qua ảnh của kho); Tệp: tải về; Link: mở tab mới. Cuộn tới cuối → tải trang cũ hơn.
 */
export function ConversationLibrary({ conversationId }: { conversationId: string }) {
  const [tab, setTab] = useState<LibraryKind>('media');
  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as LibraryKind)} data-testid="chat-library">
      <TabsList className="w-full">
        {TABS.map((t) => <TabsTrigger key={t.kind} value={t.kind} data-testid={`chat-library-tab-${t.kind}`}>{t.label}</TabsTrigger>)}
      </TabsList>
      {TABS.map((t) => (
        <TabsContent key={t.kind} value={t.kind}>
          <LibraryList conversationId={conversationId} kind={t.kind} empty={t.empty} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

function LibraryList({ conversationId, kind, empty }: { conversationId: string; kind: LibraryKind; empty: string }) {
  const { data, isLoading, isError, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } = useConversationLibrary(conversationId, kind);
  const items = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && !isFetchingNextPage) void fetchNextPage(); }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  let body: ReactNode;
  if (isLoading) body = <Spinner />;
  else if (isError) {
    body = (
      <div className="flex flex-col items-center gap-2 py-6 text-sm text-muted-foreground">
        Không tải được.
        <Button size="sm" variant="outline" onClick={() => void refetch()}>Thử lại</Button>
      </div>
    );
  } else if (items.length === 0 && !hasNextPage) body = <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  else body = kind === 'media' ? <MediaGrid items={items} /> : kind === 'files' ? <FileRows items={items} /> : <LinkRows items={items} />;

  return (
    <div data-testid={`chat-library-${kind}`}>
      {body}
      <div ref={sentinel} />
      {isFetchingNextPage && <Spinner />}
    </div>
  );
}

const byLine = (it: ILibraryItem) => `${it.senderName} · ${formatDate(it.createdAt)}`;

function MediaGrid({ items }: { items: ILibraryItem[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const gallery = useMemo<ImageViewerItem[]>(() => items.filter((it) => it.attachment).map((it) => ({
    id: it.attachment!.id, url: it.attachment!.url, fileName: it.attachment!.fileName, caption: `${it.senderName} · ${formatDateTime(it.createdAt)}`,
  })), [items]);
  const index = open ? gallery.findIndex((g) => g.id === open) : -1;
  return (
    <>
      <div className="grid grid-cols-3 gap-1">
        {gallery.map((g) => (
          <button key={g.id} type="button" className="group relative aspect-square overflow-hidden rounded-md bg-muted" onClick={() => setOpen(g.id)}
            title={`${g.fileName} — ${g.caption}`} data-testid="chat-library-image">
            <img src={g.url} alt={g.fileName} loading="lazy" className="size-full object-cover transition-transform group-hover:scale-105" />
          </button>
        ))}
      </div>
      <ImageViewer images={gallery} index={index >= 0 ? index : null} onIndex={(i) => setOpen(i === null ? null : gallery[i]?.id ?? null)}
        onDownload={(img) => downloadAttachment(img.id)} />
    </>
  );
}

function FileRows({ items }: { items: ILibraryItem[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const download = async (id: string) => {
    setBusy(id);
    try { await downloadAttachment(id); } finally { setBusy(null); }
  };
  return (
    <div className="grid gap-1">
      {items.filter((it) => it.attachment).map((it) => {
        const a = it.attachment!;
        return (
          <div key={a.id} className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-accent" data-testid="chat-library-file">
            <FileText className="size-8 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium" title={a.fileName}>{a.fileName}</span>
              <span className="block truncate text-xs text-muted-foreground">{formatBytes(a.size)} · {byLine(it)}</span>
            </span>
            <Button size="icon" variant="ghost" className="size-8 shrink-0" aria-label={`Tải ${a.fileName}`} loading={busy === a.id} onClick={() => void download(a.id)}>
              <Download />
            </Button>
          </div>
        );
      })}
    </div>
  );
}

function LinkRows({ items }: { items: ILibraryItem[] }) {
  return (
    <div className="grid gap-1">
      {items.filter((it) => it.url).map((it, i) => (
        <a key={`${it.messageId}-${i}`} href={it.url!} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-accent" data-testid="chat-library-link">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted"><Link2 className="size-4 text-muted-foreground" /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{it.host}</span>
            <span className="block truncate text-xs text-primary" title={it.url!}>{it.url}</span>
            <span className="block truncate text-xs text-muted-foreground">{byLine(it)}</span>
          </span>
        </a>
      ))}
    </div>
  );
}
