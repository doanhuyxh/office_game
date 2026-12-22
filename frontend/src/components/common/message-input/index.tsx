import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { SendHorizontal } from 'lucide-react';
import { Button } from '@/components/common/button';
import { Textarea } from '@/components/common/textarea';
import { cn } from '@/utils/cn';

const MAX_HEIGHT = 160;

export const MessageInput = forwardRef<HTMLTextAreaElement, {
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  canSubmit?: boolean;
  pending?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  sendLabel?: string;
  maxLength?: number;
  autoFocus?: boolean;
  onPaste?: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSelect?: () => void;
  leading?: ReactNode;
  overlay?: ReactNode;
  inputTestId?: string;
  sendTestId?: string;
  className?: string;
}>(function MessageInput({ value, onChange, onSubmit, canSubmit, pending = false, placeholder, ariaLabel, sendLabel = 'Gửi', maxLength, autoFocus,
  onPaste, onKeyDown: onKeyDownFirst, onSelect, leading, overlay, inputTestId, sendTestId, className }, ref) {
  const area = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => area.current!, []);
  // Safari chưa hỗ trợ `field-sizing: content` (Textarea tự giãn) → ô kẹt 1 dòng. Tự giãn theo nội dung bằng JS.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el || CSS.supports?.('field-sizing', 'content')) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + el.offsetHeight - el.clientHeight, MAX_HEIGHT)}px`;
  }, [value]);

  const enabled = !pending && (canSubmit ?? value.trim().length > 0);
  const submit = () => {
    if (!enabled) return;
    onSubmit();
    area.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    onKeyDownFirst?.(e);
    if (e.defaultPrevented) return;
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && (!e.shiftKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className={cn('flex items-end gap-2', className)}>
      {leading}
      <div className="relative min-w-0 flex-1">
        <Textarea
          ref={area}
          value={value}
          maxLength={maxLength}
          rows={1}
          autoFocus={autoFocus}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className="max-h-40 min-h-10 resize-none py-2"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onSelect={onSelect}
          data-testid={inputTestId}
        />
        {overlay}
      </div>
      <Button type="button" size="icon" className="shrink-0" aria-label={sendLabel} loading={pending} disabled={!enabled} onClick={submit} data-testid={sendTestId}>
        <SendHorizontal />
      </Button>
    </div>
  );
});
