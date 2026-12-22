import type { ReactNode } from 'react';
import { Button } from '@/components/common/button';

export function SettingsFormFooter({ note, noteTestId, saveDisabled, saving, saveLabel = 'Lưu', children }: {
  note?: ReactNode;
  noteTestId?: string;
  saveDisabled?: boolean;
  saving?: boolean;
  saveLabel?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2" data-testid="settings-form-footer">
      {note && <span className="me-auto basis-full text-xs text-muted-foreground sm:min-w-48 sm:flex-1 sm:basis-0" data-testid={noteTestId}>{note}</span>}
      {children}
      <Button type="submit" disabled={saveDisabled} loading={saving} loadingText="Đang lưu…" data-testid="settings-form-save">{saveLabel}</Button>
    </div>
  );
}
