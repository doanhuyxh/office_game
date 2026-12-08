# Front-end: bố cục, theme, PWA

> Về [frontend.md](frontend.md) · [AGENTS.md](../../AGENTS.md).

## Bố cục (`MainLayout`)

Theo mẫu [shadcn-admin](https://github.com/satnaing/shadcn-admin) (MIT), chỉ lấy bố cục, không copy feature:

- `SidebarProvider` + `AppSidebar` (`variant="inset"`, `collapsible="icon"`, Ctrl/⌘+B; trạng thái lưu cookie `sidebar_state`). Đầu sidebar: logo; giữa: nhóm menu từ `navigation.ts` (lọc vai trò bằng `useNavigation`); badge số đơn chờ trên "Phê duyệt"; chân: menu tài khoản (văn phòng 3D, đổi mật khẩu, đăng xuất).
- `Header` dính đầu trang: nút thu sidebar, ô tìm nhanh (Ctrl/⌘+K mở `CommandMenu`: nhảy màn hình + đổi theme), chuông `NotificationBell` (`@/features/notifications`), nút `ChatButton` (`@/features/chat`, badge tin chưa đọc), nút theme, avatar.
- **Khoá cuộn khi mở lớp phủ** (TEST-173, `global.css`): trang cuộn ở `<html>` (`overflow-x-hidden`), không phải `<body>`, nên khoá `body[data-scroll-locked]` của Radix bị gỡ (`overflow` + `margin-right`, giữ header dính, không co lệch). Modal mở (overlay có `data-slot` đuôi `-overlay` + `data-state=open`: Dialog, AlertDialog, Sheet, ImageViewer) → `html:has(…)` đặt `overflow: hidden`, máy có chuột bù chỗ thanh cuộn bằng `padding-right: var(--removed-body-scroll-bar-size)` → không giật ngang. Menu / select / popover không khoá trang. Overlay modal mới **phải có** `data-slot="<tên>-overlay"`.
- **Màn rất lớn (2K, 4K)** (TEST-91): **giữ nguyên cỡ chữ** (chủ dự án chốt 2026-11-07), chỉ mở rộng vùng hiển thị. `<main>` **luôn rộng hết** vùng nội dung (không `max-w` / `mx-auto`, không trần); lề ngang theo container query `@container/content` (đặt ở `SidebarInset`, đã trừ sidebar mở / thu): `px-4` → `@3xl/content:px-6` → `@7xl/content:px-8`, `Header` cùng lề. Mỗi trang mở đầu bằng `PageHeader` (tiêu đề ẩn) và, nếu có nút hành động, `PageToolbar`. Ba nhóm trang:
  1. **Bảng / danh sách / kanban / lịch / báo cáo**: rộng hết khung, không bọc `max-w-*` ở cấp trang; cột chữ dài giãn, cột số / ngày / trạng thái vừa nội dung.
  2. **Lưới thẻ / thẻ thống kê**: thêm bậc cột theo vùng nội dung (`@7xl/content:grid-cols-4 @min-[112rem]/content:grid-cols-6`…), không dùng `xl:` / `2xl:` theo cửa sổ cho bậc màn rộng. Hàng thẻ thống kê số lượng cố định → mỗi thẻ tối đa ~28rem (`@min-[112rem]/content:grid-cols-[repeat(4,minmax(0,28rem))]`), phần dư bên phải để trống.
  3. **Trang đọc / nhập liệu một cột**: không kéo dòng chữ hết màn; vùng ≥ 96rem → xếp 2 – 3 cột từ khối đã có (Bảng tin: cột bài ~42rem + cột bài ghim dính, cả khối canh giữa, không có bài ghim → một cột `max-w-2xl` giữa (TEST-105); Hồ sơ: thẻ lưới 2 → 3 cột; Hướng dẫn dự án: markdown 48rem + quy trình bên phải); không có khối để xếp cạnh → canh trái theo lề khung (trừ trang một bài viết: canh giữa như Bảng tin).
  Tin nhắn: bong bóng tối đa 48rem; danh sách hội thoại `w-80` → `w-96` khi vùng ≥ 112rem. Không đụng hộp thoại (`sm:max-w-*`), trang đăng nhập, `/office`, bố cục điện thoại / máy tính bảng.
- Theme sáng / tối / theo hệ thống: `context/theme-provider.tsx`, lưu localStorage `officehub:theme`; script nhỏ trong `index.html` áp class `dark` trước khi React tải (đổi key thì sửa cả hai chỗ). Font Be Vietnam Pro (Google Fonts, Inter dự phòng — TEST-262; giữ cỡ chữ Tailwind mặc định). Giao diện tối: nền sidebar gần như nền nội dung và bóng không thấy, nên phân vùng bằng viền `--border` (TEST-107): khối nội dung inset (từ md) `dark:border` — cạnh trái là viền phải sidebar, mở / thu đều thấy — và `Header` `dark:border-b`; giao diện sáng giữ bóng, không viền.
- **Không có menu chuột phải của trình duyệt** (TEST-174): `hooks/useBlockContextMenu` gọi một lần trong `App.tsx` chặn `contextmenu` trên `document` cho mọi trang (cả đăng nhập, trang lỗi, PWA); `global.css` tắt `-webkit-touch-callout` (iOS nhấn giữ). Ngoại lệ: ô nhập chữ / textarea / contenteditable giữ menu gốc. Không gắn `onContextMenu` rải từng trang; chỉ là giao diện, không chặn phím tắt / chọn chữ. Canvas 3D vẫn tự chặn trong `OfficeScene`.
- Màn đăng nhập / đặt mật khẩu: `features/auth/components/AuthShell` (logo + thẻ giữa trang).
- Văn phòng 3D (`/office`) toàn màn hình, không nằm trong `MainLayout`.

## Trang cài đặt nhiều mục (Hệ thống → Cấu hình)

TEST-234: tab Cấu hình của `/system` = menu mục dọc bên trái (tiêu đề nhóm, icon, mục đang mở tô `bg-accent`) + nội dung mục bên phải; vùng nội dung < 48rem (`@3xl/content`, điện thoại) → menu thành `Select` có nhóm ở đầu nội dung, không cuộn ngang. Mục lưu trên URL `?tab=config&section=smtp` (`useTabParam(…, { param: 'section' })`; mục mặc định `s3` không ghi, `section` lạ → mặc định); đổi tab ngang xoá `section` (`reset` ở `useTabParam` của trang). **Chỉ render mục đang mở** → API của mục chỉ tải khi mở.

- **Thêm cấu hình mới** = thêm một dòng `{ id, group, label, icon, render }` vào `CONFIG_SECTIONS` (`features/system/utils/config-sections.tsx`) + component của nó; nhóm mới thêm vào `CONFIG_GROUPS`. Không sửa layout (`config-tab`, `config-nav`).
- Khung của module khác (vd `AgentLimitsCard`) giữ ở feature gốc, import qua `@/features/<x>`. Cấu hình lưu trong DB (`/api/system/settings`) bọc `DbSettingsSection group=…` (một query `useSystemSettings()` chung, có ghi chú "ưu tiên hơn .env") và đặt `settingsGroup` để tab Kênh thông báo dẫn sang đúng mục.
- Khung xem / báo cáo đi kèm một cấu hình đặt cùng mục, không mở tab ngang riêng (TEST-235: `SmtpStatusCard` trên form SMTP, `StorageCard` dưới form S3). Bỏ một tab ngang đã có link ngoài → thêm vào `LEGACY_TABS` của `system-page` (chuyển hướng replace sang mục tương ứng). Thanh công cụ: tab Cấu hình không có nút chung (mỗi khung có nút Kiểm tra riêng).

## PWA (cài như ứng dụng, không push)

`public/manifest.webmanifest`, icon `public/icons/*` (sinh bằng `bun scripts/dev/make-icons.ts`), `public/sw.js` (tăng `VERSION` khi đổi chiến lược cache), `public/offline.html`. `src/pwa.ts`: `registerPwa()` chỉ đăng ký ở bản build, `reg.update()` mỗi giờ (không nhắc "có bản mới" — TEST-263), `usePwaInstall()` → mục "Cài ứng dụng" trong menu người dùng (iOS: hướng dẫn Chia sẻ → Thêm vào MH chính). Service worker **không bao giờ** cache `/api`, `/rt`, `/mcp`, `/livekit`, `/oauth`, `/.well-known`, `/health`; điều hướng khi mất mạng → `offline.html`; `/assets/*` cache-first (tên có hash).

**Bản mới sau deploy**: không nhắc người dùng (toast "Có phiên bản OfficeHub mới" + hỏi `/version.json` của TEST-227 đã bỏ ở TEST-263 theo yêu cầu chủ dự án). Plugin `scripts/build-version.ts` vẫn nối mã build (`VITE_APP_COMMIT` 12 ký tự hoặc `local` + giờ build base36) vào `VERSION` của `dist/sw.js` → mỗi deploy SW mới cài nền, kích hoạt khi đóng hết tab và dọn cache `/assets` cũ (`public/sw.js` giữ `'v2'`). Tab mở lâu lên bản mới khi người dùng tải lại, hoặc tự tải lại khi lỗi tải chunk ([frontend-errors.md](frontend-errors.md)).

Mobile: gốc trang `grid grid-cols-1`, cột lưới dùng `minmax(0,1fr)`, bảng bọc `overflow-x-auto`, `TabsList` cuộn ngang.
