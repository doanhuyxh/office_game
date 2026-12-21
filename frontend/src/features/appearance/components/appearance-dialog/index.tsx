import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowUp, ArrowUpLeft, ArrowUpRight, Bell, Check, Download, Laptop, Moon, RotateCcw, Sun,
  TriangleAlert, Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/common/button';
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
  CUSTOM_PALETTE, DEFAULT_PALETTE, PALETTE_PRESETS, RADIUS_MAX, RADIUS_STEP, THEME_FILE_MAX_BYTES, TINT_MAX,
  checkPalette, derivePalette, findPreset, parseThemeFile, toThemeFile, type PaletteSeeds,
} from '@/utils/theme-palette';

const MODES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Sáng', icon: Sun },
  { value: 'dark', label: 'Tối', icon: Moon },
  { value: 'system', label: 'Theo hệ thống', icon: Laptop },
];

/** Lưới 3×2 theo đúng vị trí trên màn hình: hàng trên / dưới × trái / giữa / phải (TEST-332). */
const TOAST_SPOTS: { value: ToastPosition; label: string; icon: typeof Sun }[] = [
  { value: 'top-left', label: 'Trên trái', icon: ArrowUpLeft },
  { value: 'top-center', label: 'Trên giữa', icon: ArrowUp },
  { value: 'top-right', label: 'Trên phải', icon: ArrowUpRight },
  { value: 'bottom-left', label: 'Dưới trái', icon: ArrowDownLeft },
  { value: 'bottom-center', label: 'Dưới giữa', icon: ArrowDown },
  { value: 'bottom-right', label: 'Dưới phải', icon: ArrowDownRight },
];

/** Ngưỡng WCAG AA: chữ thường trên nút 4,5:1; link / chữ màu chủ đạo trên nền 3:1 (chữ đậm / thành phần giao diện). */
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

/** Khung xem thử dùng biến CSS của bản nháp (biến CSS kế thừa → class token bên trong lấy màu nháp). */
function Preview({ seeds, dark }: { seeds: PaletteSeeds; dark: boolean }) {
  const style = derivePalette(seeds)[dark ? 'dark' : 'light'] as CSSProperties;
  return (
    <div style={style} className="flex overflow-hidden rounded-lg border bg-background text-foreground" data-testid="appearance-preview">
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

/**
 * Hộp thoại "Màu giao diện": chế độ sáng / tối, chọn bảng màu có sẵn, tự chỉnh vài màu gốc (xem thử trước khi áp dụng),
 * xuất / nhập file .json, vị trí thông báo, đóng bảng bên khi nhấn ra ngoài. Lưu localStorage + đồng bộ theo tài khoản (ThemeAccountSync).
 */
export function AppearanceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { theme, setTheme, palette, setPalette, custom, setCustom, seeds } = useTheme();
  const dark = useResolvedDark(theme);
  const [draft, setDraft] = useState<PaletteSeeds>(seeds);
  const [name, setName] = useState(custom?.name ?? 'Giao diện của tôi');
  const fileRef = useRef<HTMLInputElement>(null);
  const [sheetOutside, setSheetOutside] = useSheetCloseOnOutside();
  const [toastPosition, setToastPosition] = useToastPosition();

  // Mở lại hộp thoại → bản nháp bắt đầu từ bảng màu đang dùng.
  const [openedWith, setOpenedWith] = useState(open);
  if (open !== openedWith) {
    setOpenedWith(open);
    if (open) setDraft(seeds);
  }

  const check = useMemo(() => checkPalette(draft), [draft]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(seeds);
  const set = <K extends keyof PaletteSeeds>(k: K, v: PaletteSeeds[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const choosePreset = (id: string) => {
    setPalette(id);
    const s = id === CUSTOM_PALETTE ? custom?.seeds : findPreset(id)?.seeds;
    if (s) setDraft(s);
  };

  const apply = () => {
    setCustom({ name: name.trim().slice(0, 60) || 'Tự chỉnh', seeds: draft });
    toast.success('Đã áp dụng màu tự chỉnh');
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
      setName(imported.name);
      setDraft(imported.seeds);
      setCustom(imported);
      toast.success(`Đã nhập giao diện «${imported.name}»`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Không đọc được file giao diện.');
    }
  };

  const options = [
    ...PALETTE_PRESETS.map((p) => ({ id: p.id, label: p.label, seeds: p.seeds })),
    ...(custom ? [{ id: CUSTOM_PALETTE, label: custom.name, seeds: custom.seeds }] : []),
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
                      'grid gap-1.5 rounded-lg border p-2 text-start text-sm transition-colors hover:bg-accent',
                      active && 'border-primary ring-2 ring-ring',
                    )}
                  >
                    <Swatch seeds={o.seeds} dark={dark} />
                    <span className="flex items-center gap-1 truncate">
                      <span className="truncate">{o.label}</span>
                      {o.id === CUSTOM_PALETTE && <span className="text-xs text-muted-foreground">(tự chỉnh)</span>}
                      {active && <Check className="ms-auto size-4 shrink-0 text-primary" />}
                    </span>
                  </button>
                );
              })}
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
            {(check.button < MIN_BUTTON || check.link < MIN_LINK) && (
              <p className="flex items-start gap-1.5 text-xs text-warning" role="status">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  {check.button < MIN_BUTTON && `Chữ trên nút khó đọc (tương phản ${check.button.toFixed(1)}:1, nên ≥ ${MIN_BUTTON}:1). `}
                  {check.link < MIN_LINK && `Link / chữ màu chủ đạo khó đọc trên nền (${check.link.toFixed(1)}:1, nên ≥ ${MIN_LINK}:1). `}
                  Hãy chọn màu chủ đạo đậm hoặc nhạt hơn.
                </span>
              </p>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="appearance-name">Tên giao diện (dùng khi xuất file)</Label>
              <Input id="appearance-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </div>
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
            <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
              <Upload /> Nhập file
            </Button>
            <Button type="button" variant="outline" onClick={() => download(name, draft)}>
              <Download /> Xuất file
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={palette === DEFAULT_PALETTE && !dirty}
              onClick={() => choosePreset(DEFAULT_PALETTE)}
            >
              <RotateCcw /> Mặc định
            </Button>
          </div>
          <Button type="button" disabled={!dirty && palette === CUSTOM_PALETTE} onClick={apply} data-testid="appearance-apply">
            Áp dụng tự chỉnh
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
