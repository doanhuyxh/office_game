import { memo, useState, type ReactNode } from 'react';
import { Markdown } from '@/components/common/markdown';
import type { BotWatchEventDto } from '../../types/office.types';

export const BOT_EVENT_LABEL: Record<string, string> = {
  session_start: '▶ Bắt đầu phiên', session_end: '■ Kết thúc phiên', command: '$ Lệnh', file_edit: '✎ Sửa file', file_write: '＋ Ghi file',
  file_read: '👁 Đọc file', search: '🔍 Tìm', thinking: '💭 Suy nghĩ', say: '💬 Agent nói', tool: '🔧 Tool',
};
export const BOT_EVENT_FOLD_LINES = 12;

export const formatCost = (usd: number) => `$${usd.toFixed(2)}`;

function Fold({ text, keep = 'head', className, line }: { text: string; keep?: 'head' | 'tail'; className: string; line?: (l: string, i: number) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const lines = text.split('\n');
  const long = lines.length > BOT_EVENT_FOLD_LINES;
  const shown = !long || open ? lines : keep === 'head' ? lines.slice(0, BOT_EVENT_FOLD_LINES) : lines.slice(-BOT_EVENT_FOLD_LINES);
  const toggle = long && (
    <button type="button" className="bot-act-more" onClick={() => setOpen((o) => !o)} data-testid="office-bot-fold">
      {open ? 'Thu gọn' : `${keep === 'tail' ? '▲' : '▼'} Xem cả ${lines.length} dòng`}
    </button>
  );
  return (
    <>
      {keep === 'tail' && toggle}
      <pre className={className} data-folded={long && !open ? '' : undefined}>
        {line ? shown.map(line) : shown.join('\n')}
      </pre>
      {keep === 'head' && toggle}
    </>
  );
}

function diffLine(l: string, i: number) {
  const cls = l.startsWith('@@') ? 'hunk' : l.startsWith('+') && !l.startsWith('+++') ? 'add' : l.startsWith('-') && !l.startsWith('---') ? 'del' : undefined;
  return <span key={i} className={cls}>{l || ' '}{'\n'}</span>;
}

export function diffStat(diff: string | null | undefined) {
  let added = 0, removed = 0;
  for (const l of diff ? diff.split('\n') : []) {
    if (l.startsWith('+') && !l.startsWith('+++')) added++;
    else if (l.startsWith('-') && !l.startsWith('---')) removed++;
  }
  return { added, removed };
}

export const BotDiff = ({ text }: { text: string }) => <Fold text={text} className="bot-act-diff" line={diffLine} />;

type Props = {
  e: BotWatchEventDto;
  live: boolean;
};

export const BotActivityEvent = memo(function BotActivityEvent({ e, live }: Props) {
  const failed = e.ok === false;
  const attrs = { 'data-id': e.id, 'data-kind': e.kind };
  const err = failed && <em className="bot-act-err">lỗi</em>;

  switch (e.kind) {
    case 'session_start':
    case 'session_end': {
      const end = e.kind === 'session_end';
      const parts = end
        ? [e.title, e.turns != null ? `${e.turns} lượt` : null, e.costUsd != null ? formatCost(e.costUsd) : null]
        : [e.task ?? e.title, e.model];
      return (
        <div className={`bot-watch-line bot-act-sep${failed ? ' err' : ''}`} {...attrs}>
          <span>{BOT_EVENT_LABEL[e.kind]}{parts.filter(Boolean).map((p, i) => <span key={i}> · {p}</span>)}{failed && <> · {err}</>}</span>
        </div>
      );
    }
    case 'command': {
      const running = live && e.ok == null && e.output == null;
      const status = <>{running && <span className="bot-act-spin" role="status" aria-label="Đang chạy" data-testid="office-bot-running" />}{err}</>;
      return (
        <div className={`bot-watch-line bot-act-term${failed ? ' err' : ''}`} {...attrs}>
          {e.title && <div className="bot-act-term-title">{e.title}{status}</div>}
          <pre className="bot-act-cmd"><span className="prompt">$ </span>{e.text ?? ''}{!e.title && status}</pre>
          {e.output && <Fold text={e.output} keep="tail" className="bot-act-out" />}
        </div>
      );
    }
    case 'file_edit':
    case 'file_write':
      return (
        <div className={`bot-watch-line bot-act-file${failed ? ' err' : ''}`} {...attrs}>
          <div className="bot-act-row"><span>{e.kind === 'file_edit' ? '✎' : '＋'}</span><code>{e.path ?? e.title ?? ''}</code>{err}</div>
          {e.diff && <BotDiff text={e.diff} />}
        </div>
      );
    case 'thinking':
      return (
        <div className="bot-watch-line bot-act-think" {...attrs}>
          <small>💭 Suy nghĩ</small>
          <Fold text={e.text ?? e.title ?? ''} className="bot-act-think-text" />
        </div>
      );
    case 'say':
      return (
        <div className="bot-watch-line bot-act-say" {...attrs}>
          <Markdown text={e.text ?? e.title ?? ''} noImages />
        </div>
      );
    default: {
      const icon = e.kind === 'file_read' ? '👁' : e.kind === 'search' ? '🔍' : '🔧';
      const main = e.kind === 'tool' ? e.title : e.kind === 'search' ? e.text ?? e.title : null;
      const sub = e.kind === 'tool' ? e.text : null;
      return (
        <div className={`bot-watch-line bot-act-row${failed ? ' err' : ''}`} {...attrs} title={BOT_EVENT_LABEL[e.kind] ?? e.kind}>
          <span>{icon}</span>
          {main && <span className="main">{main}</span>}
          {e.path && <code>{e.path}</code>}
          {!main && !e.path && e.title && <span className="main">{e.title}</span>}
          {sub && <small>{sub}</small>}
          {err}
        </div>
      );
    }
  }
});
