import { useState } from 'react';
import { formatTime } from '@/utils/date';
import type { BotWatchEventDto } from '../../types/office.types';
import { BotActSkeleton } from '../bot-act-skeleton';
import { BotDiff, diffStat } from '../bot-activity-event';

export interface BotFileSummary {
  path: string;
  edits: BotWatchEventDto[];
  added: number;
  removed: number;
  created: boolean;
  hidden: boolean;
  lastSeq: number;
  lastAt: string;
}

export function summarizeFiles(events: BotWatchEventDto[]): BotFileSummary[] {
  const byPath = new Map<string, BotFileSummary>();
  for (const e of events) {
    if ((e.kind !== 'file_edit' && e.kind !== 'file_write') || e.ok === false) continue;
    const path = e.path ?? e.title ?? '(không rõ đường dẫn)';
    let f = byPath.get(path);
    if (!f) byPath.set(path, f = { path, edits: [], added: 0, removed: 0, created: false, hidden: false, lastSeq: e.seq, lastAt: e.at });
    const { added, removed } = diffStat(e.diff);
    f.edits.push(e);
    f.added += added;
    f.removed += removed;
    if (e.kind === 'file_write') f.created = true;
    if (!e.diff) f.hidden = true;
    if (e.seq >= f.lastSeq) { f.lastSeq = e.seq; f.lastAt = e.at; }
  }
  return [...byPath.values()].sort((a, b) => b.lastSeq - a.lastSeq);
}

export function BotFileList({ files, connecting = false }: { files: BotFileSummary[]; connecting?: boolean }) {
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [baseline] = useState(() => files[0]?.lastSeq ?? 0);

  return (
    <div className="bot-act-log bot-act-files" data-testid="office-bot-files">
      {connecting && files.length === 0 && <BotActSkeleton />}
      {!connecting && files.length === 0 && <p className="bot-act-empty" data-testid="office-bot-files-empty">Chưa sửa file nào trong phiên này</p>}
      {files.map((f) => {
        const open = openPath === f.path;
        const noDiff = f.edits.every((e) => !e.diff);
        return (
          <div key={f.path} className="bot-file" data-path={f.path}>
            <button key={`${f.lastSeq}:${f.edits.length}:${f.added}:${f.removed}`} type="button" aria-expanded={open}
              className={`bot-file-row${f.lastSeq > baseline ? ' flash' : ''}`} onClick={() => setOpenPath(open ? null : f.path)}>
              <span className="caret" aria-hidden>{open ? '▾' : '▸'}</span>
              <code>{f.path}</code>
              {f.created && <em className="bot-file-new">Mới</em>}
              <span className="bot-file-stat">
                {noDiff ? <small>nội dung ẩn</small> : <><b className="add">+{f.added}</b> <b className="del">-{f.removed}</b></>}
                <small>{f.edits.length} lần · {formatTime(f.lastAt)}</small>
              </span>
            </button>
            {open && (
              <div className="bot-file-diffs">
                {f.edits.map((e) => (
                  <div key={e.id} data-id={e.id}>
                    <small>{formatTime(e.at)} · {e.kind === 'file_write' ? 'Ghi file' : 'Sửa'}</small>
                    {e.diff ? <BotDiff text={e.diff} /> : <small className="bot-file-hidden">Nội dung ẩn (file nhạy cảm)</small>}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {!connecting && <p className="bot-file-note">Chỉ gồm thay đổi từ lúc bạn bắt đầu xem và 200 thao tác gần nhất</p>}
    </div>
  );
}
