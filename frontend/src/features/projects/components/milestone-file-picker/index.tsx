import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { File as FileIcon, Paperclip, X } from 'lucide-react';
import { Button } from '@/components/common/button';
import { cn } from '@/utils/cn';
import { fileProblem, formatBytes, isImageFile } from '../../utils/attachments';

/**
 * Chọn tệp biên bản / ảnh nghiệm thu (TEST-277): nút "Chọn tệp" hoặc kéo-thả vào khung; xem trước ảnh, bỏ (×) trước khi gửi.
 * Kiểm loại / cỡ ở client chỉ để báo sớm (server kiểm lại). `max` = số tệp còn được thêm vào mốc.
 */
export function MilestoneFilePicker({ files, onChange, max, disabled }: { files: File[]; onChange: (files: File[]) => void; max: number; disabled?: boolean }) {
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const previews = useMemo(() => files.map((f) => (isImageFile(f) ? URL.createObjectURL(f) : null)), [files]);
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews]);

  const add = (list: File[]) => {
    const bad = list.map(fileProblem).filter((x): x is string => !!x);
    if (bad.length) toast.error(bad[0]);
    const ok = list.filter((f) => !fileProblem(f));
    const room = Math.max(0, max - files.length);
    if (ok.length > room) toast.error(`Mỗi mốc tối đa ${max} tệp nữa — đã bỏ bớt`);
    if (ok.length && room) onChange([...files, ...ok.slice(0, room)]);
  };
  const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');
  const full = files.length >= max;

  return (
    <div className={cn('grid gap-2 rounded-lg border border-dashed p-2.5 text-sm', dragging && 'border-primary bg-primary/5')} data-testid="milestone-file-picker"
      onDragEnter={(e) => { if (hasFiles(e)) { e.preventDefault(); depth.current++; setDragging(true); } }}
      onDragOver={(e) => { if (hasFiles(e)) e.preventDefault(); }}
      onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (depth.current === 0) setDragging(false); }}
      onDrop={(e) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current = 0; setDragging(false); if (!disabled) add([...e.dataTransfer.files]); }}>
      <div className="flex flex-wrap items-center gap-2">
        <input ref={picker} type="file" multiple className="hidden" data-testid="milestone-file-input"
          onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ''; add(list); }} />
        <Button type="button" size="sm" variant="outline" disabled={disabled || full} onClick={() => picker.current?.click()}><Paperclip /> Chọn tệp</Button>
        <span className="text-xs text-muted-foreground">{full ? `Đã đủ ${max} tệp` : 'hoặc kéo thả biên bản (PDF), ảnh chụp, email… vào đây'}</span>
      </div>
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="relative flex max-w-56 items-center gap-2 rounded-md border bg-muted/40 py-1.5 ps-2 pe-7">
              {previews[i] ? <img src={previews[i]!} alt="" className="size-8 shrink-0 rounded object-cover" /> : <FileIcon className="size-5 shrink-0 text-muted-foreground" />}
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium">{f.name}</span>
                <span className="block text-[11px] text-muted-foreground">{formatBytes(f.size)}</span>
              </span>
              <button type="button" className="absolute top-1 right-1 rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-50"
                aria-label={`Bỏ ${f.name}`} disabled={disabled} onClick={() => onChange(files.filter((_, j) => j !== i))}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
