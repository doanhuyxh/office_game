import { useCallback, useMemo, useState } from 'react';

export interface ColumnDef {
  id: string;
  label: string;
  required?: boolean;
  defaultHidden?: boolean;
}

export interface ColumnState {
  columns: ColumnDef[];
  show: (id: string) => boolean;
  toggle: (id: string, visible: boolean) => void;
  reset: () => void;
  span: (extra?: number) => number;
  hiddenCount: number;
}

const storageKey = (tableId: string) => `officehub.columns.${tableId}`;

function load(tableId: string): Record<string, boolean> | null {
  try {
    const raw = localStorage.getItem(storageKey(tableId));
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : null;
  } catch {
    return null;
  }
}

export function useColumns(tableId: string, columns: ColumnDef[]): ColumnState {
  const [overrides, setOverrides] = useState<Record<string, boolean>>(() => load(tableId) ?? {});
  const persist = (next: Record<string, boolean>) => {
    setOverrides(next);
    try { localStorage.setItem(storageKey(tableId), JSON.stringify(next)); } catch { }
  };
  const show = useCallback((id: string) => {
    const c = columns.find((x) => x.id === id);
    if (!c) return true;
    if (c.required) return true;
    return overrides[id] ?? !c.defaultHidden;
  }, [columns, overrides]);
  const visibleCount = useMemo(() => columns.filter((c) => show(c.id)).length, [columns, show]);
  return {
    columns,
    show,
    toggle: (id, visible) => persist({ ...overrides, [id]: visible }),
    reset: () => persist({}),
    span: (extra = 0) => visibleCount + extra,
    hiddenCount: columns.length - visibleCount,
  };
}
