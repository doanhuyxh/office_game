# Front-end (React 19 + Vite + TS, bun)

> Nguồn sự thật là code; feature tham chiếu `frontend/src/features/employees`. Về [AGENTS.md](../../AGENTS.md) · quy ước chung/BE: [conventions.md](conventions.md). Thành phần giao diện (form, bảng, modal, màu): [frontend-ui.md](frontend-ui.md) · bố cục sidebar/header, theme, PWA, mobile: [frontend-layout.md](frontend-layout.md) · trang lỗi / bảo trì: [frontend-errors.md](frontend-errors.md).

## Cây thư mục `frontend/src`

```text
assets/styles/global.css      # Tailwind v4 + biến màu theme shadcn
components/common/            # shadcn (tên file thường: button.tsx, dialog.tsx…) + FormField, SelectField, SettingsFormFooter (chân khối cấu hình: ghi chú trái, nút phụ + Lưu canh phải)
components/feedback/          # Spinner, ComingSoon, NotFoundPage, Forbidden, error-page / maintenance-page / app-error-boundary → frontend-errors.md
context/                      # theme-provider (sáng/tối), search-provider (Ctrl/⌘+K)
components/layout/            # MainLayout, AppSidebar, Header (⌘K, chuông thông báo, theme, tài khoản), PageHeader, navigation.ts
config/                       # env.ts, paths.ts (PATHS), roles.ts (ROLE), theme.ts
features/<x>/                 # mỗi màn hình / nghiệp vụ một feature
hooks/                        # hook dùng chung (useDebounce, useElementWidth cho biểu đồ SVG, use-mobile của sidebar shadcn)
routes/                       # router.tsx, guards.ts
services/api-client.ts        # http(), httpPost(), ApiError
types/                        # api.ts (ProblemDetails), generated/ (Orval)
utils/                        # cn.ts, date.ts, errors.ts
```

## Cấu trúc một feature (mẫu: `features/employees`)

```text
features/employees/
├── api/org.api.ts          # hàm gọi API + query key (orgKeys)
├── hooks/useOrg.ts         # useQuery / useMutation; mutation invalidate theo key gốc
├── types/employee.types.ts # interface I* khớp DTO back-end
├── utils/labels.ts         # nhãn tiếng Việt, hằng số riêng feature
├── components/             # MỖI component MỘT thư mục kebab-case:
│   ├── employees-page/
│   │   └── index.tsx       #   export function EmployeesPage (tên export PascalCase giữ nguyên)
│   └── org-chart/
│       ├── index.tsx
│       └── org-chart.css   #   file kèm riêng (css, component con chỉ dùng nội bộ) để chung thư mục
├── page.ts                 # chỉ export (các) trang — CHỈ routes/router.tsx import (lazy)
└── index.ts                # public API (barrel): hook / component nhỏ / type — KHÔNG export trang
```

- **Component trong feature: mỗi component một thư mục kebab-case** chứa `index.tsx` (chủ dự án chốt 2026-11-07; áp cho mọi feature, đã chuyển hết). Tên thư mục = tên component chuyển kebab (`AiAccessPage` → `ai-access-page`, `OAuthConsentPage` → `oauth-consent-page`). Import theo thư mục: `import { AssetSheet } from '../asset-sheet'` (trong `components/`), `'../components/asset-sheet'` (từ `hooks/`, barrel `index.ts`). **Không** tạo file component phẳng `components/Ten.tsx`. Thư mục dùng chung `src/components/common` (shadcn) giữ nguyên kiểu file như cũ.

- Ngoài feature **chỉ import qua `@/features/<x>`** (barrel). **Ngoại lệ duy nhất**: `routes/router.tsx` import `@/features/<x>/page` (trang không export qua `index.ts`) — nếu barrel export trang mà layout (luôn tải) import hook từ barrel, trang bị gộp vào bundle chính và Vite báo `INEFFECTIVE_DYNAMIC_IMPORT` (TEST-113). Trong feature dùng đường dẫn tương đối. Feature được có thêm thư mục riêng (vd `office/engine`, `office/store`).
- Màn hình mới (feature, route, `PATHS`, menu, `PAGE_ROLES`): skill [new-page](../skills/new-page/SKILL.md). Đầu trang: `<PageHeader title />` (chỉ `<h1 class="sr-only">` — **không hiện tiêu đề / mô tả**, chủ dự án chốt 2026-11-06) + `<PageToolbar actions={…}>` cùng file `components/layout/PageHeader.tsx`: nút hành động **ngang hàng thanh tab** (đặt `<TabsList>` làm children, bên trong `<Tabs>`), căn phải. Trang không có tab: nút vào hàng điều khiển sẵn có của trang (vd Phòng họp: cạnh ô chọn ngày), không có gì thì `<PageToolbar actions />` đứng một mình bên phải. **Không** tạo file route bọc lại component (không có thư mục `app/`).
- Interface đặt tên `I<Tên>`; kiểu union string literal cho enum (khớp tên enum C#).
- Gọi API **luôn** qua `http`/`httpPost`/`httpUpload` (file, multipart field `file`) (`services/api-client.ts`, `credentials: 'include'`). Không lưu token (đăng nhập bằng cookie HttpOnly).
- Lỗi: `fieldErrors(err)` cho form, `errorMessage(err)` cho toast (`utils/errors.ts`). Toast dùng `toast` từ `sonner`.
- Ngày giờ (`utils/date.ts`, múi giờ `Asia/Ho_Chi_Minh`): API trả thời điểm UTC `…Z` → hiển thị bằng `formatDate` / `formatTime` / `formatDateTime` (đổi sang giờ VN); gửi thời điểm lên bằng `toApiInstant(date)` (BE từ chối chuỗi thiếu múi giờ). Ngày / tháng "hôm nay" theo VN: `todayVn()` / `currentMonthVn()` — **không** dùng `toLocaleDateString()` không kèm `timeZone` (lấy theo máy người dùng). Ngày `yyyy-MM-dd`, giờ `HH:mm` gửi nguyên dạng.
- State: TanStack Query cho dữ liệu server; Zustand chỉ cho văn phòng 3D (`features/office/store`). Không dùng Redux.
- Style: Tailwind class; ghép class bằng `cn()` (`utils/cn.ts`). CSS thuần chỉ ở văn phòng 3D (`office-view/office.css`, mọi selector bọc trong `.office-root`).
- **Nút / icon** (TEST-279): nút hành động dùng `Button` (`components/common/button.tsx`). Hover: nút chữ phóng 103 %, nút icon 110 % (ghost / outline đổi màu icon sang `primary`, className có `text-destructive` → giữ đỏ), bấm thu 95 %; `link` / disabled / loading / prefers-reduced-motion không phóng. Dưới `md` nút `icon` / `icon-sm` = `size-10` + icon `size-5` (`icon-xs` = `size-8` + icon `size-4`); className tự đặt `size-*` / `h-*` / `w-*` hoặc icon tự đặt `size-*` → giữ nguyên. `<button>` tự viết có icon (overlay văn phòng 3D, nút trên ảnh / trong ô nhập, cây thư mục) → utility `action-hover` (`global.css`, chỉ phóng; màu hover đặt tại chỗ). E2E: `scripts/dev/action-hover-ui-e2e.ts`.
- Bảng danh sách: **phân trang ở BE** — `usePageState` + hook `use…Page` + `TablePagination` (quy ước: [conventions.md](conventions.md) mục Phân trang). Bảng trong sheet / cột / hộp thoại hẹp: `variant="compact"` — một dòng "21–40 / 129" + `‹ 2 / 7 ›`, không "Mỗi trang", không nút đầu / cuối; bản đầy đủ cũng tự gọn như vậy khi khung chứa < 420 px (container query `@container` trên thanh).
