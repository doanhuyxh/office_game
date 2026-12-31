# Front-end: theme (chế độ, bảng màu, tự chỉnh)

> Về [frontend-layout.md](frontend-layout.md) · [frontend.md](frontend.md). Chỉ là tuỳ chọn hiển thị: lưu localStorage của trình duyệt (áp trước khi React tải) và đồng bộ theo tài khoản khi đã đăng nhập (TEST-317).

## Hai lựa chọn độc lập

- **Chế độ** sáng / tối / theo hệ thống → class `dark` trên `<html>`, key `officehub:theme`. Các class `dark:` dùng chế độ này.
- **Bảng màu** → key `officehub:palette` (id trong `PALETTE_PRESETS` của `utils/theme-palette.ts` hoặc `custom:<id>` của một bộ màu riêng).
  `default` = giữ nguyên biến `:root` / `.dark` trong `global.css` (bảng TEST-264), không gắn gì thêm.

## Cách áp màu

- Mỗi bảng màu = vài **màu gốc** (`PaletteSeeds`): màu chủ đạo (hex), màu ám nền (chỉ lấy hue), mức ám 0..5, bo góc (rem).
- `derivePalette(seeds)` sinh biến CSS cho cả sáng lẫn tối: các biến xám giữ đúng độ sáng của `global.css` (giữ tương phản chữ) và thêm
  ám màu; `--primary` / `--primary-foreground` (trắng hoặc gần đen theo tương phản) / `--ring` / `--radius`; kèm `--<x>-rgb` cho Safari
  cũ không có `color-mix` (như `scripts/legacy-color-fallback.ts`). Không đổi `--destructive`, màu trạng thái, chart, overlay.
- `context/theme-provider.tsx` gắn biến **inline** lên `<html>` theo chế độ hiện tại (đè `:root` / `.dark`), gỡ mọi biến `--*` inline cũ
  trước khi gắn; cập nhật `<meta name="theme-color">`.
- Biến đã sinh được lưu ở `officehub:theme-vars` (`{ light, dark, meta }`) để `public/theme-init.js` áp trước khi React tải (không nháy
  màu) — script chỉ nhận khoá `--[a-z0-9-]+` và giá trị dạng oklch / rgb / rem. Đổi key → sửa cả `config/env.ts` (`STORAGE_KEY`) và script.
- Màu tính bằng `utils/color.ts` (hex ↔ OKLCH ↔ sRGB, đưa về gam sRGB, tương phản WCAG). Cảnh 3D (`features/office/engine/palette.ts`) và
  minimap không theo bảng màu.
- Component dùng token theme (`bg-primary`, `text-destructive-foreground`, `text-warning`…), không màu Tailwind cố định. Ngoại lệ có
  chủ đích (chú thích `Màu cứng có chủ đích (TEST-318)` tại chỗ): trình xem ảnh nền tối, nền trắng mã QR / vùng ký / iframe, nền đen
  video + lớp phủ trên ảnh, HUD họp trên cảnh 3D, dấu tích trên ô màu cột, 10 màu model ở Mức dùng AI (theme chỉ có `--chart-1..5`).

## Giao diện

- Hộp thoại **"Màu giao diện"** (`features/appearance`, `AppearanceDialog`): mở từ nút theme ở `Header` (mục cuối) hoặc Ctrl/⌘+K.
  Gồm chế độ, lưới bảng màu (ô màu xem trước theo chế độ hiện tại), phần **Tự chỉnh** (2 ô màu + 2 thanh trượt, khung xem thử dùng biến của
  bản nháp), cảnh báo khi chữ trên nút < 4,5:1 hoặc link trên nền < 3:1 (lấy giá trị thấp nhất giữa sáng / tối).
- Chọn bảng áp ngay. **Thư viện bộ màu cá nhân** (TEST-354): ≤ 10 bộ `{ id, name, seeds }` ở `officehub:palette-customs`, hiện sau bảng hệ
  thống. "Lưu thành bộ mới" / "Cập nhật bộ này" / "Đổi tên" / "Xoá" (`confirmDialog`; xoá bộ đang dùng → Mặc định); nháp chỉ áp khi lưu
  hoặc cập nhật. Đủ 10 → khoá nút thêm. Key cũ `officehub:palette-custom` (một bộ) được đọc thành bộ `legacy`, xoá ở lần ghi đầu.
  Mọi thao tác đọc lại danh sách từ localStorage trước khi sửa (không đè bộ tab khác vừa thêm).
- Trang công khai (`/s/…` sổ tay chia sẻ, link tải lên) chỉ có nút sáng / tối, vẫn theo bảng màu đã lưu trên trình duyệt.

## Xuất / nhập file

- File `.json`: `{ "officehubTheme": 1, "name": "…", "seeds": { "primary": "#rrggbb", "surface": "#rrggbb", "tint": 0-5, "radius": 0-1.25 } }`.
- Nhập (`parseThemeFile`): ≤ 16 KB, đúng JSON, `officehubTheme` là số không lớn hơn phiên bản hiện có; hex `#rrggbb`, số được kẹp vào khoảng
  và làm tròn theo bước; khoá lạ bỏ qua; tên ≤ 60 ký tự, bỏ ký tự điều khiển. **Không bao giờ nhận CSS thô** (tránh `url()` / ẩn giao diện).
  Nhập thành công → thêm thành bộ mới và áp ngay (đủ 10 → báo lỗi).

## Đồng bộ theo tài khoản (TEST-317, TEST-332)

- BE: `GET` / `PUT /api/me/preferences` (module Identity, `PreferenceEndpoints`) — chỉ của chính mình, token AI bị chặn (không có trong
  allowlist). Body / kết quả `{ theme: { mode, palette, customs: [{ id, name, seeds }] } | null, display: { toastPosition,
  sheetCloseOutside } | null }`. PUT: khoá `theme` / `display` có mặt → ghi đè phần đó (`null` = xoá), vắng → giữ nguyên; cả hai null → xoá
  dòng. Trong `theme`, vắng `customs` → giữ thư viện đã lưu, `[]` → xoá hết. Client cũ / dữ liệu cũ gửi `custom` + `palette: "custom"` →
  thành bộ `legacy` (đầu danh sách) + `custom:legacy`; kết quả không còn trường `custom`. Dữ liệu lưu hỏng → phần đó trả null. Bảng
  `identity.user_preferences` ([database-identity.md](database-identity.md)).
- Kiểm ở BE (`Domain/PreferenceRules.cs`, y như `parseSeeds` / `parseThemeFile`): `mode` ∈ light/dark/system; `palette` ∈ id có sẵn
  (`PreferenceRules.Palettes` — **thêm bảng màu ở `PALETTE_PRESETS` phải sửa cả danh sách này**) hoặc `custom:<id>` có trong danh sách;
  `customs` ≤ 10, `id` `^[a-z0-9]{6,16}$` không trùng; hex `#rrggbb` (lưu chữ thường); `tint` 0..5, `radius` 0..1.25 bước 0.125 (kẹp +
  làm tròn nửa lên); tên ≤ 60, bỏ ký tự điều khiển; thân ≤ 8 KB; khoá lạ bỏ qua. Sai → 400 key `theme.mode` / `theme.palette` /
  `theme.customs` / `theme.custom` / `body`. Không lưu / trả CSS thô.
- `display` (`NormalizeDisplay`): `toastPosition` ∈ `top-left|top-center|top-right|bottom-left|bottom-center|bottom-right`
  (`PreferenceRules.ToastPositions` = `TOAST_POSITIONS` ở `utils/toast-preference.ts`), thiếu → `top-right`; `sheetCloseOutside` bool, thiếu →
  `false`. Sai → 400 `display.toastPosition` / `display.sheetCloseOutside` / `display`.
- FE: `ThemeAccountSync` (`features/appearance`) gắn ở route `protected` (`routes/router.tsx`) — trang công khai và đăng nhập không gọi
  API. Lần đầu: server có → `useTheme().replace` (ghi đè localStorage); chưa có → đẩy bản localStorage lên. Sau đó mỗi lần đổi:
  localStorage ngay + `PUT` sau ~1 giây (so chuỗi JSON chuẩn, `utils/themeSnapshot.ts`). Lỗi → giữ bản local, không toast. Query
  `['preferences']` bị xoá khi đăng xuất (không lọt sang tài khoản khác cùng trình duyệt). Theme và display đồng bộ riêng (`useSyncPart`,
  PUT chỉ khoá vừa đổi); lưu xong ghi kết quả vào cache query và áp nếu server trả khác bản đã gửi. PUT theme chỉ kèm `customs` khi danh
  sách đổi (máy mở lâu đổi chế độ không xoá bộ thêm ở máy khác; thêm / xoá trên máy đó vẫn ghi đè cả danh sách).
- Vị trí toast (TEST-332): `utils/toast-preference.ts` (localStorage `officehub.toast-position`, đồng bộ tab) → `AppToaster` (`App.tsx`)
  truyền `position` cho `<Toaster>`. Ở `/office` vị trí `bottom-*` đổi thành `top-*` (nút chat / chấm công / giọng nói / joystick ở cạnh
  dưới). Hộp thoại "Màu giao diện": lưới 3×2 + nút "Thử".
- "Đồng bộ" là đăng nhập máy khác thì nhận theme đã lưu (máy đang mở không tự đổi cho tới khi tải lại); e2e
  `scripts/dev/preferences-e2e.ts` ([e2e/hr-system-2.md](e2e/hr-system-2.md)), `appearance-library-ui-e2e.ts`.
