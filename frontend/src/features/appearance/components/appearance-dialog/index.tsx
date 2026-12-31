import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowUp, ArrowUpLeft, ArrowUpRight, Bell, Check, Download, Laptop, Moon, RotateCcw, Sun,
  Pencil, Plus, Save, Trash2, TriangleAlert, Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
import { confirmDialog, promptDialog } from '@/components/common/confirm-dialog';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/common/dialog';
import { Input } from '@/components/common/input';
import { Label } from '@/components/common/label';
import { Switch } from '@/components/common/switch';
import { useSheetCloseOnOutside } from '@/utils/sheet-preference';
import { useToastPosition, type ToastPosition } from '@/utils/toast-preference';
import { useTheme, type Theme } from '@/context/theme-provider';
import { HEX_RE } from '@/utils/color';
import { cn } from '@/utils/cn';
import {
  CUSTOMS_MAX, CUSTOM_PREFIX, DARK_DEPTH_LABELS, DARK_DEPTH_MAX, DEFAULT_PALETTE, PALETTE_NAME_MAX, PALETTE_PRESETS, RADIUS_MAX, RADIUS_STEP, THEME_FILE_MAX_BYTES,
  TINT_MAX, checkPalette, cleanPaletteName, derivePalette, findCustom, findPreset, parseThemeFile, toThemeFile, type DarkButton, type PaletteSeeds,
} from '@/utils/theme-palette';

const MODES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Sáng', icon: Sun },
  { value: 'dark', label: 'Tối', icon: Moon },
  { value: 'system', label: 'Theo hệ thống', icon: Laptop },
];

const TOAST_SPOTS: { value: ToastPosition; label: string; icon: typeof Sun }[] = [
  { value: 'top-left', label: 'Trên trái', icon: ArrowUpLeft },
  { value: 'top-center', label: 'Trên giữa', icon: ArrowUp },
  { value: 'top-right', label: 'Trên phải', icon: ArrowUpRight },
  { value: 'bottom-left', label: 'Dưới trái', icon: ArrowDownLeft },
  { value: 'bottom-center', label: 'Dưới giữa', icon: ArrowDown },
  { value: 'bottom-right', label: 'Dưới phải', icon: ArrowDownRight },
];

const DARK_BUTTON_OPTIONS: { value: DarkButton; label: string }[] = [
  { value: 'auto', label: 'Tự làm sáng' },
  { value: 'solid', label: 'Giữ màu đậm' },
];

const MIN_BUTTON = 4.5;
const MIN_LINK = 3;

function useResolvedDark(theme: Theme) {
  return theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function Swatch({ seeds, dark }: { seeds: PaletteSeeds; dark: boolean }) {
  const v = derivePalette(seeds)[dark ? 'dark' : 'light'];
  return (
    <span className="flex h-8 w-full overflow-hidden rounded-md border" style={{ background: v['--background'] }} aria-hidden>
      <span className="w-1/3" style={{ background: v['--sidebar'] }} />
      <span className="flex flex-1 items-center gap-1 px-1.5">
        <span className="h-3 flex-1 rounded-sm" style={{ background: v['--primary'] }} />
        <span className="size-3 rounded-sm" style={{ background: v['--muted'] }} />
      </span>
    </span>
  );
}

function Preview({ seeds, dark, testId = 'appearance-preview' }: { seeds: PaletteSeeds; dark: boolean; testId?: string }) {
  const style = { ...derivePalette(seeds)[dark ? 'dark' : 'light'], '--sidebar-foreground': 'var(--foreground)' } as CSSProperties;
  return (
    <div style={style} className="flex overflow-hidden rounded-lg border bg-background text-foreground" data-testid={testId}>
      <div className="hidden w-28 shrink-0 flex-col gap-1 border-e bg-sidebar p-2 text-xs sm:flex">
        <span className="rounded-md bg-sidebar-accent px-2 py-1 font-medium text-sidebar-accent-foreground">Tổng quan</span>
        <span className="px-2 py-1 text-sidebar-foreground">Chấm công</span>
        <span className="px-2 py-1 text-sidebar-foreground">Dự án</span>
      </div>
      <div className="grid flex-1 gap-2 p-3">
        <div className="rounded-lg border bg-card p-3 text-card-foreground">
          <p className="text-sm font-medium">Thẻ nội dung</p>
          <p className="text-xs text-muted-foreground">Chữ phụ và <span className="font-medium text-primary underline">đường link</span></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground">Nút chính</span>
          <span className="inline-flex h-8 items-center rounded-md border bg-background px-3 text-xs">Nút phụ</span>
          <span className="inline-flex h-8 items-center rounded-md bg-muted px-3 text-xs text-muted-foreground">Ô nền</span>
        </div>
      </div>
    </div>
  );
}

function ColorField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (hex: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 shrink-0 cursor-pointer rounded-md border bg-background p-1"
        />
        <Input
          id={id}
          value={text}
          maxLength={7}
          className="font-mono uppercase"
          onChange={(e) => {
            const v = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`;
            setText(v);
            if (HEX_RE.test(v)) onChange(v.toLowerCase());
          }}
          onBlur={() => setText(value)}
        />
      </div>
    </div>
  );
}

function RangeField({
  id, label, value, min, max, step, display, onChange,
}: { id: string; label: string; value: number; min: number; max: number; step: number; display: string; onChange: (v: number) => void }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-xs text-muted-foreground tabular-nums">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-9 w-full cursor-pointer accent-primary"
      />
    </div>
  );
}

function download(name: string, seeds: PaletteSeeds) {
  const blob = new Blob([toThemeFile(name, seeds)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  a.href = url;
  a.download = `giao-dien-${slug || 'officehub'}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function AppearanceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { theme, setTheme, palette, setPalette, customs, addCustom, updateCustom, removeCustom, seeds } = useTheme();
  const dark = useResolvedDark(theme);
  const selected = findCustom(customs, palette);
  const full = customs.length >= CUSTOMS_MAX;
  const nextName = `Bộ màu ${customs.length + 1}`;
  const [draft, setDraft] = useState<PaletteSeeds>(seeds);
  const [name, setName] = useState(selected?.name ?? nextName);
  const fileRef = useRef<HTMLInputElement>(null);
  const [sheetOutside, setSheetOutside] = useSheetCloseOnOutside();
  const [toastPosition, setToastPosition] = useToastPosition();

  const [shown, setShown] = useState({ open, palette });
  if (open !== shown.open || palette !== shown.palette) {
    setShown({ open, palette });
    if (open) {
      setDraft(seeds);
      setName(selected?.name ?? nextName);
    }
  }

  const check = useMemo(() => checkPalette(draft), [draft]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(seeds);
  const changed = !!selected && (dirty || cleanPaletteName(name) !== selected.name);
  const set = <K extends keyof PaletteSeeds>(k: K, v: PaletteSeeds[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const choosePreset = (id: string) => {
    setPalette(id);
    const custom = findCustom(customs, id);
    const s = custom?.seeds ?? findPreset(id)?.seeds;
    if (s) setDraft(s);
    setName(custom?.name ?? nextName);
  };

  const saveNew = () => {
    if (!addCustom(name, draft)) {
      toast.error(`Đã đủ ${CUSTOMS_MAX} bộ màu.`);
      return;
    }
    setName(cleanPaletteName(name));
    toast.success('Đã lưu thành bộ màu mới');
  };

  const update = () => {
    if (!selected) return;
    updateCustom(selected.id, { name, seeds: draft });
    setName(cleanPaletteName(name));
    toast.success('Đã cập nhật bộ màu');
  };

  const rename = async () => {
    if (!selected) return;
    const next = await promptDialog({ title: 'Đổi tên bộ màu', label: 'Tên bộ màu', initial: selected.name, required: true, confirmText: 'Lưu' });
    if (next == null) return;
    updateCustom(selected.id, { name: next });
    setName(cleanPaletteName(next));
  };

  const remove = async () => {
    if (!selected) return;
    const ok = await confirmDialog({
      title: `Xoá bộ màu «${selected.name}»?`,
      description: 'Giao diện sẽ quay về bảng Mặc định.',
      confirmText: 'Xoá',
      destructive: true,
    });
    if (ok) removeCustom(selected.id);
  };

  const onImport = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    if (file.size > THEME_FILE_MAX_BYTES) {
      toast.error('File quá lớn — file giao diện chỉ vài trăm byte.');
      return;
    }
    try {
      const imported = parseThemeFile(await file.text());
      if (!addCustom(imported.name, imported.seeds)) {
        toast.error(`Đã đủ ${CUSTOMS_MAX} bộ màu — xoá bớt rồi nhập lại.`);
        return;
      }
      setName(imported.name);
      setDraft(imported.seeds);
      toast.success(`Đã nhập giao diện «${imported.name}»`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Không đọc được file giao diện.');
    }
  };

  const options = [
    ...PALETTE_PRESETS.map((p) => ({ id: p.id, label: p.label, seeds: p.seeds, own: false })),
    ...customs.map((c) => ({ id: CUSTOM_PREFIX + c.id, label: c.name, seeds: c.seeds, own: true })),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] sm:max-w-2xl" data-testid="appearance-dialog">
        <DialogHeader>
          <DialogTitle>Màu giao diện</DialogTitle>
          <DialogDescription>Đồng bộ theo tài khoản. Xuất file để gửi đồng nghiệp hoặc giữ một bản riêng.</DialogDescription>
        </DialogHeader>

        <DialogBody className="grid gap-4">
          <section className="grid gap-2">
            <h3 className="text-sm font-medium">Chế độ</h3>
            <div className="grid grid-cols-3 gap-2">
              {MODES.map((m) => (
                <Button
                  key={m.value}
                  type="button"
                  variant={theme === m.value ? 'secondary' : 'outline'}
                  className={cn('min-w-0', theme === m.value && 'ring-2 ring-ring')}
                  aria-pressed={theme === m.value}
                  onClick={() => setTheme(m.value)}
                >
                  <m.icon /> {m.label}
                </Button>
              ))}
            </div>
          </section>

          <section className="grid gap-2">
            <h3 className="text-sm font-medium">Bảng màu</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {options.map((o) => {
                const active = palette === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`palette-${o.id}`}
                    onClick={() => choosePreset(o.id)}
                    className={cn(
                      'grid min-w-0 gap-1.5 rounded-lg border p-2 text-start text-sm transition-colors hover:bg-accent',
                      active && 'border-primary ring-2 ring-ring',
                    )}
                  >
                    <Swatch seeds={o.seeds} dark={dark} />
                    <span className="flex min-w-0 items-center gap-1">
                      <span className="truncate">{o.label}</span>
                      {o.own && <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">(của tôi)</span>}
                      {active && <Check className="ms-auto size-4 shrink-0 text-primary" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground" data-testid="appearance-custom-count">
                Bộ màu của tôi: {customs.length}/{CUSTOMS_MAX}
              </p>
              {selected && (
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => void rename()} data-testid="appearance-rename">
                    <Pencil /> Đổi tên
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => void remove()} data-testid="appearance-delete">
                    <Trash2 /> Xoá
                  </Button>
                </div>
              )}
            </div>
          </section>

          <section className="grid gap-3 rounded-lg border p-3">
            <h3 className="text-sm font-medium">Tự chỉnh</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <ColorField id="appearance-primary" label="Màu chủ đạo" value={draft.primary} onChange={(v) => set('primary', v)} />
              <ColorField id="appearance-surface" label="Màu ám nền" value={draft.surface} onChange={(v) => set('surface', v)} />
              <RangeField
                id="appearance-tint" label="Mức ám nền" value={draft.tint} min={0} max={TINT_MAX} step={1}
                display={draft.tint === 0 ? 'Xám trung tính' : `${draft.tint}/${TINT_MAX}`} onChange={(v) => set('tint', v)}
              />
              <RangeField
                id="appearance-radius" label="Bo góc" value={draft.radius} min={0} max={RADIUS_MAX} step={RADIUS_STEP}
                display={`${Math.round(draft.radius * 16)} px`} onChange={(v) => set('radius', v)}
              />
            </div>
            <Preview seeds={draft} dark={dark} />
            <div className="grid gap-3 border-t pt-3" data-testid="appearance-dark-options">
              <div className="grid gap-0.5">
                <h4 className="text-sm font-medium">Chế độ tối</h4>
                <p className="text-xs text-muted-foreground">Hai tuỳ chọn dưới đây chỉ có tác dụng ở chế độ tối.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <RangeField
                  id="appearance-dark-depth" label="Độ đậm nền tối" value={draft.darkDepth} min={0} max={DARK_DEPTH_MAX} step={1}
                  display={DARK_DEPTH_LABELS[draft.darkDepth]} onChange={(v) => set('darkDepth', v)}
                />
                <div className="grid gap-1.5">
                  <span className="text-sm font-medium">Kiểu nút khi tối</span>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Kiểu nút khi tối">
                    {DARK_BUTTON_OPTIONS.map((b) => (
                      <Button
                        key={b.value}
                        type="button"
                        variant={draft.darkButton === b.value ? 'secondary' : 'outline'}
                        className={cn('min-w-0', draft.darkButton === b.value && 'ring-2 ring-ring')}
                        aria-pressed={draft.darkButton === b.value}
                        onClick={() => set('darkButton', b.value)}
                        data-testid={`dark-button-${b.value}`}
                      >
                        <span className="truncate">{b.label}</span>
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
              {!dark && (
                <div className="grid gap-1.5">
                  <span className="text-xs text-muted-foreground">Xem thử ở chế độ tối</span>
                  <Preview seeds={draft} dark testId="appearance-preview-dark" />
                </div>
              )}
            </div>
            {(check.button < MIN_BUTTON || check.link < MIN_LINK) && (
              <p className="flex items-start gap-1.5 text-xs text-warning" role="status">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  {check.button < MIN_BUTTON && `Chữ trên nút khó đọc (tương phản ${check.button.toFixed(1)}:1, nên ≥ ${MIN_BUTTON}:1). `}
                  {check.link < MIN_LINK && `Link / chữ màu chủ đạo khó đọc trên nền (${check.link.toFixed(1)}:1, nên ≥ ${MIN_LINK}:1). `}
                  Hãy chọn màu chủ đạo đậm hoặc nhạt hơn{draft.darkButton === 'solid' && ', hoặc đổi kiểu nút khi tối sang «Tự làm sáng»'}.
                </span>
              </p>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="appearance-name">Tên bộ màu</Label>
              <Input id="appearance-name" value={name} maxLength={PALETTE_NAME_MAX} onChange={(e) => setName(e.target.value)} />
            </div>
            {full && (
              <p className="text-xs text-muted-foreground" role="status" data-testid="appearance-full">
                Đã đủ {CUSTOMS_MAX} bộ màu — xoá bớt để thêm bộ mới, hoặc cập nhật bộ đang chọn.
              </p>
            )}
          </section>

          <section className="grid gap-2 rounded-lg border p-3" data-testid="appearance-toast-position">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">Vị trí thông báo</h3>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => toast.success('Thông báo mẫu', { description: 'Thông báo sẽ hiện ở vị trí này.' })}
                data-testid="appearance-toast-try"
              >
                <Bell /> Thử
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Vị trí thông báo">
              {TOAST_SPOTS.map((p) => {
                const active = toastPosition === p.value;
                return (
                  <Button
                    key={p.value}
                    type="button"
                    variant={active ? 'secondary' : 'outline'}
                    className={cn('min-w-0', active && 'ring-2 ring-ring')}
                    aria-pressed={active}
                    onClick={() => setToastPosition(p.value)}
                    data-testid={`toast-position-${p.value}`}
                  >
                    <p.icon /> <span className="truncate">{p.label}</span>
                  </Button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              Trên điện thoại thông báo trải ngang màn hình, chỉ phân biệt trên / dưới. Trong văn phòng 3D, vị trí dưới hiện ở cạnh
              trên để không che nút điều khiển.
            </p>
          </section>

          <section className="flex items-start justify-between gap-3 rounded-lg border p-3">
            <div className="grid gap-0.5">
              <Label htmlFor="appearance-sheet-outside">Đóng bảng bên khi nhấn ra ngoài</Label>
              <p className="text-xs text-muted-foreground">
                Bảng chi tiết trượt từ cạnh màn hình (báo giá, khách hàng, thiết bị…) đóng khi nhấn vào vùng tối bên ngoài.
                Tắt = chỉ đóng bằng nút X / phím Esc.
              </p>
            </div>
            <Switch
              id="appearance-sheet-outside"
              className="mt-0.5"
              checked={sheetOutside}
              onCheckedChange={setSheetOutside}
              data-testid="appearance-sheet-outside"
            />
          </section>
        </DialogBody>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onImport(e.target.files?.[0])} />
            <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
              <Upload /> Nhập file
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => download(name, draft)}>
              <Download /> Xuất file
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={palette === DEFAULT_PALETTE && !dirty}
              onClick={() => choosePreset(DEFAULT_PALETTE)}
            >
              <RotateCcw /> Mặc định
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {selected && (
              <Button type="button" size="sm" variant="outline" disabled={!changed} onClick={update} data-testid="appearance-update">
                <Save /> Cập nhật bộ này
              </Button>
            )}
            <Button type="button" size="sm" disabled={full} onClick={saveNew} data-testid="appearance-apply">
              <Plus /> Lưu thành bộ mới
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
