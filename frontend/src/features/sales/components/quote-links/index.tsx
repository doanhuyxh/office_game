import { FileSpreadsheet, FileText, Link2, Presentation } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { IQuoteLink, QuoteLinkKind } from '../../types/sales.types';

const KIND: Record<QuoteLinkKind, { icon: LucideIcon; label: string; className: string }> = {
  doc: { icon: FileText, label: 'Google Docs', className: 'text-info' },
  sheet: { icon: FileSpreadsheet, label: 'Google Sheets', className: 'text-success' },
  slide: { icon: Presentation, label: 'Google Slides', className: 'text-warning' },
  other: { icon: Link2, label: 'Link', className: 'text-muted-foreground' },
};

/** Icon theo loại link báo giá (Docs / Sheets / Slides / link khác). */
export function QuoteLinkIcon({ kind, className = 'size-4' }: { kind: QuoteLinkKind; className?: string }) {
  const k = KIND[kind] ?? KIND.other;
  const Icon = k.icon;
  return <Icon className={`${className} ${k.className}`} aria-label={k.label} />;
}

/** Link tài liệu báo giá thành nút mở tab mới; tên trống → hiện loại (Google Docs / Sheets…). */
export function QuoteLinks({ links }: { links: IQuoteLink[] }) {
  if (links.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2" data-testid="quote-links">
      {links.map((l, i) => (
        <a key={`${i}-${l.url}`} href={l.url} target="_blank" rel="noopener noreferrer" title={l.url}
          className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1.5 text-sm hover:bg-muted">
          <QuoteLinkIcon kind={l.kind} />
          <span className="truncate">{l.title || (KIND[l.kind] ?? KIND.other).label}</span>
        </a>
      ))}
    </div>
  );
}
