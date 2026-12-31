# Front-end: theme (chế độ, bảng màu, tự chỉnh)

> Về [frontend-layout.md](frontend-layout.md) · [frontend.md](frontend.md). Chỉ là tuỳ chọn hiển thị: lưu localStorage của trình duyệt (áp trước khi React tải) và đồng bộ theo tài khoản khi đã đăng nhập (TEST-317).

## Hai lựa chọn độc lập

- **Chế độ** sáng / tối / theo hệ thống → class `dark` trên `<html>`, key `officehub:theme`. Các class `dark:` dùng chế độ này.
- **Bảng màu** → key `officehub:palette` (id trong `PALETTE_PRESETS` của `utils/theme-palette.ts` hoặc `custom:<id>` của một bộ màu riêng).
  `default` = giữ nguyên biến `:root` / `.dark` trong `global.css` (bảng TEST-264), không gắn gì thêm.

## Cách áp màu

- Mỗi bảng màu = vài **màu gốc** (`PaletteSeeds`): màu chủ đạo (hex), màu ám nền (chỉ lấy hue), mức ám 0..5, bo góc (rem),
  và 2 thông số chỉ cho chế độ tối (TEST-355): `darkDepth` 0..3, `darkButton` `auto` / `solid`.
- `derivePalette(seeds)` sinh biến CSS cho cả sáng lẫn tối: các biến xám giữ đúng độ sáng của `global.css` (giữ tương phản chữ) và thêm
  ám màu; `--primary` / `--primary-foreground` (trắng hoặc gần đen theo tương phản) / `--ring` / `--radius`; kèm `--<x>-rgb` cho Safari
  cũ không có `color-mix` (như `scripts/legacy-color-fallback.ts`). Không đổi `--destructive`, màu trạng thái, chart, overlay.
- `darkDepth` (`DARK_DEPTH_LABELS`: Như hiện nay → Gần đen) hạ đều từng lớp nền / viền tối về `DEEPEST_DARK` (nền 0.145, thẻ 0.205).
  `darkButton: solid` = `--primary` tối giữ màu đã chọn (chữ trắng / gần đen theo tương phản); `--ring` vẫn làm sáng. Link dùng chung
  `--primary` nên màu đậm trên nền tối dễ dưới 3:1 → cảnh báo. Mặc định `0` / `auto` cho biến y hệt trước đó
  (`scripts/dev/palette-regression.ts`).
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
  bản nháp; mục "Chế độ tối" thêm 2 điều khiển, đang ở chế độ sáng thì có khung xem thử tối riêng), cảnh báo khi chữ trên nút < 4,5:1 hoặc link trên nền < 3:1 (lấy giá trị thấp nhất giữa sáng / tối).
- Chọn bảng áp ngay. **Thư viện bộ màu cá nhân** (TEST-354): ≤ 10 bộ `{ id, name, seeds }` ở `officehub:palette-customs`, hiện sau bảng hệ
  thống. "Lưu thành bộ mới" / "Cập nhật bộ này" / "Đổi tên" / "Xoá" (`confirmDialog`; xoá bộ đang dùng → Mặc định); nháp chỉ áp khi lưu
  hoặc cập nhật. Đủ 10 → khoá nút thêm. Key cũ `officehub:palette-custom` (một bộ) được đọc thành bộ `legacy`, xoá ở lần ghi đầu.
  Mọi thao tác đọc lại danh sách từ localStorage trước khi sửa (không đè bộ tab khác vừa thêm).
- Trang công khai (`/s/…` sổ tay chia sẻ, link tải lên) chỉ có nút sáng / tối, vẫn theo bảng màu đã lưu trên trình duyệt.

## Xuất / nhập file

- File `.json`: `{ "officehubTheme": 2, "name": "…", "seeds": { "primary": "#rrggbb", "surface": "#rrggbb", "tint": 0-5, "radius": 0-1.25,
  "darkDepth": 0-3, "darkButton": "auto" } }`. File phiên bản 1 (thiếu 2 thông số tối) vẫn nhập được, lấy mặc định.
- Nhập (`parseThemeFile`): ≤ 16 KB, đúng JSON, `officehubTheme` là số không lớn hơn phiên bản hiện có; hex `#rrggbb`, số được kẹp vào khoảng
  và làm tròn theo bước; khoá lạ bỏ qua; tên ≤ 60 ký tự, bỏ ký tự điều khiển. **Không bao giờ nhận CSS thô** (tránh `url()` / ẩn giao diện).
  Nhập thành công → thêm thành bộ mới và áp ngay (đủ 10 → báo lỗi).

## Đồng bộ theo tài khoản

`GET` / `PUT /api/me/preferences`, kiểm dữ liệu ở BE, `ThemeAccountSync`, vị trí toast: [frontend-theme-sync.md](frontend-theme-sync.md).
