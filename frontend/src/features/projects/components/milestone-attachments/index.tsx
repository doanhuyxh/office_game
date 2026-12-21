import { useState } from 'react';
import { toast } from 'sonner';
import { Download, Eye, Paperclip, Trash2 } from 'lucide-react';
import { Button } from '@/components/common/button';
import { confirmDialog } from '@/components/common/confirm-dialog';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { FileKindIcon, FileViewerDialog, type FileViewerItem } from '@/components/common/file-viewer';
import { ImageViewer, type ImageViewerItem } from '@/components/common/image-viewer';
import { formatDateTime } from '@/utils/date';
import { errorMessage } from '@/utils/errors';
import { projectApi } from '../../api/project.api';
import { useProjectMutation } from '../../hooks/useProjects';
import type { IMilestone } from '../../types/project.types';
import { MAX_MILESTONE_FILES, formatBytes, uploadAll } from '../../utils/attachments';
import { MilestoneFilePicker } from '../milestone-file-picker';

/**
 * Biên bản / ảnh nghiệm thu dưới một mốc (TEST-277): ảnh = ô thu nhỏ (bấm mở trình xem ảnh); PDF / Word .docx / HTML / chữ thuần = chip có ô màu
 * theo loại, bấm mở `FileViewerDialog` (TEST-284); loại khác (xlsx, pptx, .doc…) = chip tải về như cũ.
 * `canEdit` (quản lý dự án / HR, dự án đang chạy — server kiểm lại): nút thêm tệp (cả sau khi đã nghiệm thu) và xoá từng tệp.
 */
export function MilestoneAttachments({ milestone, canEdit }: { milestone: IMilestone; canEdit: boolean }) {
  const [index, setIndex] = useState<number | null>(null);
  const [fileIndex, setFileIndex] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const atts = milestone.attachments ?? [];
  const add = useProjectMutation(async (list: File[]) =>
    projectApi.attachMilestoneFiles(milestone.id, await uploadAll(list, (f) => projectApi.createMilestoneUpload(milestone.id, f))));
  const remove = useProjectMutation(projectApi.deleteMilestoneAttachment);
  if (atts.length === 0 && !canEdit) return null;
  const images = atts.filter((a) => a.isImage && a.url);
  const others = atts.filter((a) => !(a.isImage && a.url));
  const gallery: ImageViewerItem[] = images.map((a) => ({ id: a.id, url: a.url, fileName: a.fileName, caption: `${milestone.title} · ${a.uploadedByName}` }));
  // Tệp xem trước được (PDF, Word .docx, HTML, chữ thuần) — ‹ › trong trình xem đi giữa các tệp này của mốc
  const viewable: FileViewerItem[] = others.filter((a) => a.previewKind && a.previewKind !== 'none' && a.previewKind !== 'image').map((a) => ({
    id: a.id, fileName: a.fileName, previewKind: a.previewKind, downloadUrl: a.url,
    contentUrl: (raw?: boolean) => projectApi.milestoneAttachmentContentUrl(a.id, raw),
    meta: `${formatBytes(a.size)} · ${a.uploadedByName} · ${formatDateTime(a.uploadedAt)} · Mốc: ${milestone.title}`,
  }));
  const viewIndex = (id: string) => viewable.findIndex((v) => v.id === id);
  const del = (id: string, name: string) => confirmDialog({ title: `Xoá tệp "${name}"?`, confirmText: 'Xoá', destructive: true,
    onConfirm: () => remove.mutateAsync(id).then(() => { toast.success('Đã xoá tệp'); }) });
  const room = MAX_MILESTONE_FILES - atts.length;

  return (
    <div className="grid w-full gap-1.5" data-testid="milestone-attachments">
      {images.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {images.map((a, i) => (
            <div key={a.id} className="group relative">
              <button type="button" className="overflow-hidden rounded-md border bg-background hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-label={`Xem ảnh ${a.fileName}`} title={`${a.fileName} · ${a.uploadedByName}`} onClick={() => setIndex(i)} data-testid="milestone-image">
                <img src={a.url} alt={a.fileName} loading="lazy" className="size-20 object-cover" />
              </button>
              {canEdit && <DeleteButton name={a.fileName} onClick={() => del(a.id, a.fileName)} className="absolute top-1 right-1" />}
            </div>
          ))}
        </div>
      )}
      {(others.length > 0 || canEdit) && (
        <ul className="flex flex-wrap items-center gap-1.5">
          {others.map((a) => {
            const vi = viewIndex(a.id);
            const kind = a.previewKind ?? 'none';
            const chip = 'flex max-w-64 items-center gap-2 rounded-md border bg-background py-1.5 ps-1.5 pe-2.5 text-start hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none';
            const inner = (
              <>
                <FileKindIcon kind={kind} fileName={a.fileName} />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium">{a.fileName}</span>
                  <span className="block text-[11px] text-muted-foreground">{formatBytes(a.size)}</span>
                </span>
                {vi >= 0 ? <Eye className="size-3.5 shrink-0 text-muted-foreground" /> : <Download className="size-3.5 shrink-0 text-muted-foreground" />}
              </>
            );
            return (
              <li key={a.id} className="flex items-center gap-0.5">
                {vi >= 0 ? (
                  <button type="button" className={chip} onClick={() => setFileIndex(vi)} title={`Xem ${a.fileName} · ${a.uploadedByName}`}
                    data-testid="milestone-file" data-preview={kind}>{inner}</button>
                ) : (
                  <a href={a.url} download={a.fileName} target="_blank" rel="noopener noreferrer" title={`Tải ${a.fileName} · ${a.uploadedByName}`} className={chip}
                    data-testid="milestone-file" data-preview={kind}>{inner}</a>
                )}
                {canEdit && <DeleteButton name={a.fileName} onClick={() => del(a.id, a.fileName)} />}
              </li>
            );
          })}
          {canEdit && room > 0 && (
            <li><Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => { add.reset(); setFiles([]); setAdding(true); }} data-testid="milestone-add-files">
              <Paperclip /> {atts.length ? 'Thêm tệp' : 'Đính kèm biên bản / ảnh'}</Button></li>
          )}
        </ul>
      )}
      <ImageViewer images={gallery} index={index} onIndex={setIndex} />
      <FileViewerDialog files={viewable} index={fileIndex} onIndex={setFileIndex} />
      <Dialog open={adding} onOpenChange={(o) => !o && !add.isPending && setAdding(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Đính kèm: {milestone.title}</DialogTitle>
            <DialogDescription>Biên bản đã ký, ảnh chụp, email xác nhận của khách… Còn thêm được {room} tệp (ảnh ≤ 10 MB, tệp khác ≤ 25 MB).</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <MilestoneFilePicker files={files} onChange={setFiles} max={room} disabled={add.isPending} />
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => !add.isPending && setAdding(false)}>Huỷ</Button>
            <Button loading={add.isPending} loadingText="Đang tải lên…" disabled={!files.length} data-testid="milestone-files-save"
              onClick={() => add.mutate(files, { onSuccess: () => { toast.success('Đã đính kèm'); setAdding(false); }, onError: (e) => toast.error(errorMessage(e)) })}>Đính kèm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeleteButton({ name, onClick, className }: { name: string; onClick: () => void; className?: string }) {
  return (
    <Button size="icon" variant="ghost" className={`size-6 bg-background/80 text-muted-foreground hover:text-destructive ${className ?? ''}`} aria-label={`Xoá ${name}`}
      data-testid="milestone-file-delete" onClick={onClick}><Trash2 className="size-3.5" /></Button>
  );
}
