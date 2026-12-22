import { markdownHeadingId } from '@/components/common/markdown';
import { cn } from '@/utils/cn';
import type { IMarkdownHeading } from '../../utils/headings';

export function WorkGuideToc({ headings, prefix, extra = [], className, activeId }: {
  headings: IMarkdownHeading[]; prefix: string; extra?: { id: string; text: string; color?: string }[]; className?: string;
  activeId?: string;
}) {
  if (headings.length === 0 && extra.length === 0) return null;
  const go = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(history.state, '', `#${el.id}`);
  };
  return (
    <nav aria-label="Mục lục" className={cn('grid gap-0.5', className)} data-testid="work-guide-toc">
      {headings.map((h) => (
        <a key={h.line} href={`#${markdownHeadingId(prefix, h.line)}`} title={h.text} aria-current={activeId === markdownHeadingId(prefix, h.line) ? 'location' : undefined}
          className={cn('truncate rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground',
            activeId === markdownHeadingId(prefix, h.line) && 'bg-muted font-medium text-foreground')}
          onClick={(e) => { e.preventDefault(); go(markdownHeadingId(prefix, h.line)); }}>{h.text}</a>
      ))}
      {extra.map((x) => (
        <a key={x.id} href={`#${x.id}`} title={x.text}
          className="flex items-center gap-1.5 truncate rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={(e) => { e.preventDefault(); go(x.id); }}>
          {x.color && <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: x.color }} />}<span className="truncate">{x.text}</span></a>
      ))}
    </nav>
  );
}
