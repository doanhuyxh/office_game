import { Download, X } from 'lucide-react';
import { Button } from '@/components/common/button';
import type { IBulkDownload } from '../../hooks/useBulkDownload';

export function BulkDownloadBar({ selected, state, onDownload, onDeselect, onDismiss }: {
  selected: number;
  state: IBulkDownload | null;
  onDownload: () => void;
  onDeselect: () => void;
  onDismiss: () => void;
}) {
  if (!selected && !state) return null;
  return (
    <div className="grid min-w-0 gap-2 rounded-lg border bg-card p-2 text-sm" data-testid="bulk-download">
      {selected > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="me-auto font-medium">Đã chọn {selected}</span>
          <Button size="sm" loading={state?.running} onClick={onDownload} data-testid="bulk-download-start"><Download /> Tải xuống</Button>
          <Button size="sm" variant="outline" onClick={onDeselect}>Bỏ chọn</Button>
        </div>
      )}
      {state && (
        <div className="flex min-w-0 items-start gap-2" role="status" data-testid="bulk-download-status">
          <div className="min-w-0 flex-1">
            <p className="truncate text-muted-foreground">
              {state.running ? `Đang tải ${state.done + 1}/${state.total}: ${state.current}`
                : `Đã gửi ${state.total - state.failed.length}/${state.total} file cho trình duyệt tải`}
            </p>
            {state.failed.length > 0 && (
              <ul className="relative max-h-32 overflow-y-auto text-destructive">
                {state.failed.map((f) => <li key={f.id} className="wrap-break-word">{f.name}: {f.reason}</li>)}
              </ul>
            )}
          </div>
          {!state.running && <Button size="icon-sm" variant="ghost" aria-label="Đóng kết quả tải" onClick={onDismiss}><X /></Button>}
        </div>
      )}
    </div>
  );
}
