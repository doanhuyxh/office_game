import { Maximize2 } from 'lucide-react';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/common/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/common/dialog';
import { useElementWidth } from '@/hooks/useElementWidth';
import { cn } from '@/utils/cn';
import { toSafeDocument } from './safe-document';

type View = 'screen' | 'code';
type Device = 'desktop' | 'mobile';

const SIZES: Record<Device, { width: number; height: number }> = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 760 } };
const VIEWS: [View, string][] = [['screen', 'Màn hình'], ['code', 'Mã HTML']];
const DEVICES: [Device, string][] = [['desktop', 'Máy tính'], ['mobile', 'Điện thoại']];

// Chrome: iframe sandbox="" không chạy script, phím bấm trong khung không tới trang cha, nên Esc mất tác dụng nếu khung giữ focus sau khi bấm chuột / chạm
function useKeepFocusInDialog(ref: RefObject<HTMLIFrameElement | null>, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    const reclaim = () => {
      const frame = ref.current;
      if (frame && document.activeElement === frame && frame.matches(':hover')) frame.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
    };
    let tabbing = false;
    const onKey = (e: KeyboardEvent) => { tabbing = e.type === 'keydown' && e.key === 'Tab'; };
    const onBlur = () => {
      timer = window.setTimeout(() => {
        if (!tabbing) reclaim();
        tabbing = false;
      });
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pointerup', reclaim);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointerup', reclaim);
    };
  }, [ref, enabled]);
}

function Stage({ srcDoc, device, fill }: { srcDoc: string; device: Device; fill?: boolean }) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const frame = useRef<HTMLIFrameElement>(null);
  useKeepFocusInDialog(frame, !!fill);
  const base = SIZES[device];
  const scale = Math.min(1, width / base.width);
  const frameWidth = device === 'mobile' ? base.width : Math.max(base.width, width);
  return (
    <div ref={ref} className={cn('relative w-full overflow-hidden', fill && 'h-full')} style={fill ? undefined : { height: Math.round(base.height * scale) }}>
      <iframe ref={frame} sandbox="" srcDoc={srcDoc} title="Xem trước HTML" referrerPolicy="no-referrer" loading="lazy" data-testid="html-preview-frame"
        className="absolute top-0 origin-top-left border-0 bg-white"
        style={{ width: frameWidth, height: `${100 / scale}%`, left: Math.max(0, (width - frameWidth * scale) / 2), transform: `scale(${scale})` }} />
    </div>
  );
}

function Toggle<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1">
      {options.map(([key, label]) => (
        <Button key={key} type="button" size="sm" variant={value === key ? 'secondary' : 'ghost'} aria-pressed={value === key} onClick={() => onChange(key)}>{label}</Button>
      ))}
    </div>
  );
}

export function HtmlPreview({ html }: { html: string }) {
  const [view, setView] = useState<View>('screen');
  const [device, setDevice] = useState<Device>('desktop');
  const srcDoc = useMemo(() => toSafeDocument(html), [html]);
  const devices = <Toggle value={device} options={DEVICES} onChange={setDevice} />;
  return (
    <div className="my-2 overflow-hidden rounded-md border text-sm" data-testid="html-preview" onDoubleClick={(e) => e.stopPropagation()}>
      <Dialog>
        <div className="flex flex-wrap items-center justify-between gap-1 border-b bg-muted/50 p-1">
          <Toggle value={view} options={VIEWS} onChange={setView} />
          {view === 'screen' && (
            <div className="flex items-center gap-1">
              {devices}
              <DialogTrigger asChild>
                <Button type="button" size="icon-sm" variant="ghost" aria-label="Phóng to toàn màn hình" title="Phóng to toàn màn hình" data-testid="html-preview-zoom"><Maximize2 /></Button>
              </DialogTrigger>
            </div>
          )}
        </div>
        {view === 'screen'
          ? <div className="bg-muted"><Stage srcDoc={srcDoc} device={device} /></div>
          : <pre className="max-h-96 overflow-auto bg-muted p-3 font-mono text-xs whitespace-pre-wrap" tabIndex={0}><code>{html}</code></pre>}
        <DialogContent className="h-[calc(100dvh-2rem)] gap-3 overflow-hidden p-3 sm:max-w-[calc(100%-2rem)]" aria-describedby={undefined} data-testid="html-preview-dialog">
          <DialogHeader className="flex-row flex-wrap items-center gap-3 pr-8">
            <DialogTitle className="text-base">Xem trước</DialogTitle>
            {devices}
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-hidden rounded-md border bg-muted"><Stage srcDoc={srcDoc} device={device} fill /></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
