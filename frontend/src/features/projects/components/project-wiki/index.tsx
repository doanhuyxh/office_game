import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, FilePlus, Search, Share2, X } from 'lucide-react';
import { Button } from '@/components/common/button';
import { Input } from '@/components/common/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/common/tooltip';
import { Spinner } from '@/components/feedback/Spinner';
import { useDebounce } from '@/hooks/useDebounce';
import { cn } from '@/utils/cn';
import { errorMessage } from '@/utils/errors';
import { wikiKeys } from '../../api/wiki.api';
import { useResizableWidth } from '../../hooks/useResizableWidth';
import { useWikiPage, useWikiPrefs, useWikiSearch, useWikiTree } from '../../hooks/useWiki';
import type { IProjectDetail } from '../../types/project.types';
import type { IWikiPage, WikiTocSide } from '../../types/wiki.types';
import { markdownHeadings } from '../../utils/headings';
import { buildWikiTree, flattenWikiTree, type IWikiNode } from '../../utils/wiki-tree';
import { WikiAsideResizer } from '../wiki-aside-resizer';
import { WikiPageEditor } from '../wiki-page-editor';
import { WikiPageTree } from '../wiki-page-tree';
import { WIKI_HEADING_PREFIX, WikiPageView } from '../wiki-page-view';
import { WikiShareDialog } from '../wiki-share-dialog';
import { WIKI_TOC_DRAG_TYPE, WikiTocPanel } from '../wiki-toc-panel';
import { WorkGuideToc } from '../work-guide-toc';

type Mode = { kind: 'view' } | { kind: 'edit'; id: string } | { kind: 'new'; parentId: string | null };

/**
 * Tab "Sổ tay" của dự án (TEST-217, API TEST-215): trái = ô tìm (debounce) + cây trang + "Trang mới"; phải = trang đang chọn
 * (xem / sửa / tạo). Trang đang mở trên URL `?tab=wiki&page=<id>` (gửi link được); không có → trang gốc đầu tiên.
 * Từ `@4xl/content`: cây trang (trái) | nội dung (chiếm hết phần còn lại) | mục lục (phải, mặc định). Mục lục kéo thả được sang cột trái (dưới cây trang) —
 * vị trí + thu gọn lưu ở server theo tài khoản + dự án (`tree.prefs`, `useWikiPrefs`). Chỉ hiện ở chế độ xem trang có ≥ 2 tiêu đề `##`.
 * Hẹp → 1 cột: cây thu gọn phía trên, mục lục là khối "Mục lục (N)" dưới đó. Nút theo cờ API (`canEdit`, `canManage`) — FE không tự suy quyền.
 * Nút "Chia sẻ" cạnh "Trang mới" (canManage, TEST-230) → hộp thoại quản lý mọi link chia sẻ của dự án (toàn bộ sổ tay / chọn trang).
 * Hàng "Trang (N)": hai nút chỉ có icon + tooltip + aria-label (TEST-231) để vừa cột 16rem; cột trang không cuộn ngang (tiêu đề dài cắt `truncate`).
 * Từ `@4xl/content` cột trang kéo rộng / thu hẹp được (TEST-293, `WikiAsideResizer` + `useResizableWidth`): 14–32 rem và ≤ 40% vùng sổ tay, nhớ ở
 * localStorage (mọi dự án); cột 1 của lưới là `var(--wiki-aside-w, <mặc định>)` — chưa kéo thì giữ 16 / 18 rem.
 * Từ `@4xl/content` `aside` là flex cột (TEST-294): đầu cố định (ô tìm + hàng "Trang (N)" + nút) `shrink-0`, chỉ thân (cây / kết quả tìm + mục lục trái)
 * cuộn (`wiki-aside-body`); thân đã cuộn → viền dưới phần đầu. Trang đang chọn tự cuộn vào tầm nhìn trong thân. Hẹp giữ như cũ.
 */
const ASIDE_WIDTH_KEY = 'officehub.projects.wiki-aside-width';

export function ProjectWiki({ d }: { d: IProjectDetail }) {
  const p = d.project;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const urlPage = (useSearch({ strict: false }) as { page?: string }).page ?? null;
  const tree = useWikiTree(p.id);
  const nodes = useMemo(() => buildWikiTree(tree.data?.pages ?? []), [tree.data]);
  const flat = useMemo(() => flattenWikiTree(nodes), [nodes]);
  const selectedId = urlPage ?? nodes[0]?.page.id ?? null;
  const page = useWikiPage(p.id, selectedId);
  const [mode, setMode] = useState<Mode>({ kind: 'view' });
  const [q, setQ] = useState('');
  const term = useDebounce(q.trim(), 300);
  const search = useWikiSearch(p.id, term);
  const [treeOpen, setTreeOpen] = useState(false);
  const { save: savePrefs } = useWikiPrefs(p.id);
  const [dragging, setDragging] = useState(false);
  const [hoverSide, setHoverSide] = useState<WikiTocSide | null>(null);
  const [sharing, setSharing] = useState(false);
  const headings = useMemo(() => markdownHeadings(page.data?.content), [page.data?.content]);
  const asideBodyRef = useRef<HTMLDivElement>(null);
  const [asideScrolled, setAsideScrolled] = useState(false);
  const asideWidth = useResizableWidth({ storageKey: ASIDE_WIDTH_KEY, minRem: 14, maxRem: 32, maxFraction: 0.4 });

  // Đổi trang (cây, link, đường dẫn cha) → thoát chế độ sửa / tạo. Chỉ đổi SAU khi URL đã đổi: còn chữ chưa lưu thì editor hỏi trước (useBlocker),
  // bấm "ở lại" → URL không đổi → bản đang soạn còn nguyên.
  useEffect(() => { setMode({ kind: 'view' }); }, [selectedId]);

  // Trang đang chọn nằm ngoài tầm nhìn của thân cây (vd mở link sâu) → cuộn thân tới nó; chỉ cuộn trong thân, không kéo cả trang.
  const treeReady = !!tree.data;
  useEffect(() => {
    const body = asideBodyRef.current;
    const el = body?.querySelector<HTMLElement>('[role="treeitem"][aria-selected="true"] > div');
    if (!body || !el || body.scrollHeight <= body.clientHeight) return;
    const b = body.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.top < b.top) body.scrollTop += r.top - b.top - 8;
    else if (r.bottom > b.bottom) body.scrollTop += r.bottom - b.bottom + 8;
  }, [selectedId, treeReady]);

  const select = (id: string | null) => {
    setTreeOpen(false);
    void navigate({ to: '.', search: ((prev: Record<string, unknown>) => ({ ...prev, tab: 'wiki', page: id ?? undefined })) as never, replace: true });
  };
  const onSaved = (saved: IWikiPage) => {
    qc.setQueryData(wikiKeys.page(p.id, saved.id), saved);
    if (saved.id !== selectedId) select(saved.id);
    else setMode({ kind: 'view' });
  };

  if (tree.isLoading) return <Spinner />;
  if (tree.error || !tree.data) return <p className="text-sm text-destructive">{errorMessage(tree.error, 'Không tải được sổ tay')}</p>;
  const t = tree.data;
  const closedReadOnly = p.status === 'Closed' && !t.canEdit;
  const full = t.pages.length >= t.maxPages;
  const node: IWikiNode | undefined = flat.find((n) => n.page.id === selectedId);
  const siblings = node ? (node.page.parentId ? flat.find((n) => n.page.id === node.page.parentId)?.children ?? [] : nodes) : [];
  const newRoot = () => setMode({ kind: 'new', parentId: null });
  const tocSide = t.prefs.tocSide;
  const tocCollapsed = t.prefs.tocCollapsed;
  const showToc = mode.kind === 'view' && !!page.data && !page.error && headings.length > 1;
  const tocPanel = (testId: string, className?: string) => (
    <WikiTocPanel headings={headings} prefix={WIKI_HEADING_PREFIX} side={tocSide} collapsed={tocCollapsed} testId={testId} className={className}
      onSide={(s) => savePrefs({ tocSide: s })} onCollapsed={(c) => savePrefs({ tocCollapsed: c })} onDragChange={setDragging} />
  );
  const dropOn = (side: WikiTocSide) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(WIKI_TOC_DRAG_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setHoverSide(side); } },
    onDragLeave: () => setHoverSide((h) => (h === side ? null : h)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false); setHoverSide(null); // bảng mục lục đổi cột → bị gỡ khỏi DOM, dragend của nó có thể không bắn
      if (side !== tocSide) savePrefs({ tocSide: side });
    },
  });

  const treePanel = (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      {term ? (search.isLoading ? <Spinner /> : search.error ? <p className="text-xs text-destructive">{errorMessage(search.error)}</p>
        : (search.data?.length ?? 0) === 0 ? <p className="px-2 text-sm text-muted-foreground">Không có trang nào khớp "{term}".</p>
        : <ul className="grid gap-1" data-testid="wiki-search-results">
            {search.data!.map((h) => (
              <li key={h.id}>
                <button type="button" className="grid w-full gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-muted" onClick={() => select(h.id)} data-testid="wiki-search-hit">
                  <span className="truncate text-sm font-medium">{h.title}</span>
                  <span className="line-clamp-2 text-xs text-muted-foreground">{h.snippet}</span>
                </button>
              </li>))}
          </ul>)
        : <WikiPageTree nodes={nodes} selectedId={selectedId} onSelect={select} />}
    </div>
  );

  const aside = (
    <div ref={asideWidth.targetRef} className="relative min-w-0 @4xl/content:sticky @4xl/content:top-20">
    <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-x-hidden rounded-lg border p-3 @4xl/content:flex @4xl/content:max-h-[calc(100dvh-6rem)] @4xl/content:flex-col @4xl/content:gap-0 @4xl/content:overflow-hidden @4xl/content:p-0">
      <div className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 @4xl/content:shrink-0 @4xl/content:border-b @4xl/content:p-3 @4xl/content:transition-shadow',
        asideScrolled ? '@4xl/content:shadow-sm' : 'border-transparent')} data-testid="wiki-aside-head" data-scrolled={asideScrolled || undefined}>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm trong sổ tay…" className="h-8 pr-8 pl-8" aria-label="Tìm trong sổ tay" maxLength={200} data-testid="wiki-search" />
        {q && <button type="button" className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground action-hover hover:text-primary" aria-label="Xoá ô tìm" onClick={() => setQ('')}><X className="size-4" /></button>}
      </div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="text-xs font-medium uppercase tracking-wide text-muted-foreground @4xl/content:pointer-events-none" onClick={() => setTreeOpen((v) => !v)}
          aria-expanded={treeOpen} data-testid="wiki-tree-toggle">
          Trang ({t.pages.length})<span className="@4xl/content:hidden"> {treeOpen ? '▴' : '▾'}</span></button>
        <div className="flex shrink-0 items-center gap-1">
          {t.canManage && <Tooltip>
            <TooltipTrigger asChild>
              <Button size="icon" variant="outline" className="size-7" onClick={() => setSharing(true)} aria-label="Chia sẻ sổ tay cho khách" data-testid="wiki-share-all">
                <Share2 /></Button>
            </TooltipTrigger>
            <TooltipContent data-testid="wiki-share-all-tip">Chia sẻ sổ tay cho khách</TooltipContent>
          </Tooltip>}
          {t.canEdit && <Tooltip>
            {/* Nút disabled không nhận sự kiện chuột → bọc span để tooltip "tối đa N trang" vẫn hiện khi đầy. */}
            <TooltipTrigger asChild>
              <span tabIndex={full ? 0 : -1} className="inline-flex" data-testid="wiki-new-wrap">
                <Button size="icon" variant="outline" className="size-7" disabled={full} onClick={newRoot} data-testid="wiki-new"
                  aria-label={full ? `Trang mới — sổ tay tối đa ${t.maxPages} trang` : 'Trang mới'}>
                  <FilePlus /></Button>
              </span>
            </TooltipTrigger>
            <TooltipContent data-testid="wiki-new-tip">{full ? `Sổ tay tối đa ${t.maxPages} trang` : 'Trang mới'}</TooltipContent>
          </Tooltip>}
        </div>
      </div>
      </div>
      <div ref={asideBodyRef} onScroll={(e) => setAsideScrolled(e.currentTarget.scrollTop > 0)} data-testid="wiki-aside-body"
        className={cn('min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-x-hidden @4xl/content:min-h-0 @4xl/content:overflow-y-auto @4xl/content:p-3',
          treeOpen || term ? 'grid' : 'hidden @4xl/content:grid')}>
        {treePanel}
        {showToc && tocSide === 'left' && <div className="hidden border-t pt-3 @4xl/content:block">{tocPanel('wiki-toc', 'border-0 p-0')}</div>}
      </div>
    </aside>
    <WikiAsideResizer state={asideWidth} />
    </div>
  );

  const main = mode.kind === 'new'
    ? <WikiPageEditor key={`new-${mode.parentId ?? 'root'}`} projectId={p.id} parentId={mode.parentId} maxContent={t.maxContent}
        parentTitle={mode.parentId ? flat.find((n) => n.page.id === mode.parentId)?.page.title : undefined} onSaved={onSaved} onCancel={() => setMode({ kind: 'view' })} />
    : !selectedId ? null
    : page.isLoading ? <Spinner />
    : page.error || !page.data ? <div className="grid justify-items-start gap-2 rounded-lg border border-dashed p-4">
        <p className="text-sm text-muted-foreground">{errorMessage(page.error, 'Trang không còn hoặc đã bị xoá.')}</p>
        {nodes[0] && <Button size="sm" variant="outline" onClick={() => select(null)}>Về trang đầu</Button>}
      </div>
    : mode.kind === 'edit' && mode.id === page.data.id && page.data.canEdit
      ? <WikiPageEditor key={`edit-${page.data.id}`} projectId={p.id} page={page.data} maxContent={t.maxContent} onSaved={onSaved} onCancel={() => setMode({ kind: 'view' })} />
      : <WikiPageView projectId={p.id} page={page.data} node={node} siblings={siblings} tree={nodes} maxDepth={t.maxDepth} canCreate={!full}
          onEdit={() => setMode({ kind: 'edit', id: page.data!.id })} onNewChild={() => setMode({ kind: 'new', parentId: page.data!.id })}
          onSelect={select} onDeleted={(parentId) => select(parentId)} />;

  return (
    <div className="grid gap-3" data-testid="project-wiki">
      {closedReadOnly && <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground" data-testid="wiki-closed">Dự án đã đóng — chỉ đọc.</p>}
      {t.pages.length === 0 && mode.kind !== 'new'
        ? <div className="grid max-w-2xl justify-items-start gap-3 rounded-lg border border-dashed p-6" data-testid="wiki-empty">
            <BookOpen className="size-6 text-muted-foreground" />
            <p className="text-sm font-medium">Sổ tay dự án chưa có trang nào</p>
            <p className="text-sm text-muted-foreground">Sổ tay là nơi ghi kiến thức dùng chung của dự án cho cả người và trợ lý AI: quyết định đã chốt, cách vận hành,
              quy ước, tài liệu kỹ thuật… Mỗi trang viết bằng Markdown, sắp theo cây, có lịch sử phiên bản. Luật làm việc ngắn vẫn ở tab "Hướng dẫn",
              file chính thức vẫn ở kho tài liệu.</p>
            <div className="flex flex-wrap gap-2">
              {t.canEdit && <Button size="sm" onClick={newRoot} data-testid="wiki-create-first"><FilePlus /> Tạo trang đầu tiên</Button>}
              {t.canManage && <Button size="sm" variant="outline" onClick={() => setSharing(true)} data-testid="wiki-share-all"><Share2 /> Chia sẻ</Button>}
            </div>
          </div>
        : <div ref={asideWidth.containerRef} className={cn('relative grid items-start gap-4 @4xl/content:gap-6', showToc && tocSide === 'right'
              ? '@4xl/content:grid-cols-[var(--wiki-aside-w,16rem)_minmax(0,1fr)_14rem] @6xl/content:grid-cols-[var(--wiki-aside-w,18rem)_minmax(0,1fr)_16rem]'
              : '@4xl/content:grid-cols-[var(--wiki-aside-w,16rem)_minmax(0,1fr)] @6xl/content:grid-cols-[var(--wiki-aside-w,18rem)_minmax(0,1fr)]')}
            style={asideWidth.width == null ? undefined : { '--wiki-aside-w': `${asideWidth.width}px` } as React.CSSProperties}
            data-testid="wiki-layout" data-toc-side={showToc ? tocSide : 'none'}>
            {t.pages.length > 0 ? aside : <div className="hidden @4xl/content:block" />}
            <div className="min-w-0">
              {showToc && <details className="mb-3 rounded-lg border px-3 py-2 @4xl/content:hidden" data-testid="wiki-toc-narrow">
                <summary className="cursor-pointer text-xs font-medium uppercase tracking-wide text-muted-foreground">Mục lục ({headings.length})</summary>
                <WorkGuideToc headings={headings} prefix={WIKI_HEADING_PREFIX} className="mt-2 -mx-2" />
              </details>}
              {main}
            </div>
            {showToc && tocSide === 'right' && <div className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] overflow-y-auto @4xl/content:block">{tocPanel('wiki-toc')}</div>}
            {showToc && dragging && (['left', 'right'] as const).map((s) => (
              <div key={s} {...dropOn(s)} data-testid={`wiki-toc-drop-${s}`}
                className={cn('absolute inset-y-0 z-20 hidden w-60 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-4 text-center text-sm @4xl/content:flex',
                  s === 'left' ? 'left-0' : 'right-0', hoverSide === s ? 'border-primary bg-primary/15 text-foreground' : 'border-primary/40 bg-primary/5 text-muted-foreground')}>
                <b>{s === 'left' ? 'Mục lục nằm bên trái' : 'Mục lục nằm bên phải'}</b>
                <span className="text-xs">{s === 'left' ? 'dưới cây trang' : 'cạnh nội dung'} · thả vào đây</span>
              </div>
            ))}
          </div>}
      {t.canManage && <WikiShareDialog projectId={p.id} tree={nodes} pageId={null} open={sharing} onClose={() => setSharing(false)} />}
    </div>
  );
}
