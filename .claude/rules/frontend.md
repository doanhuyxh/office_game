---
paths:
  - "frontend/**"
---

# Luật front-end (React 19 + Vite 8 + TanStack + Tailwind 4, bun)

Chi tiết: [.claude/architecture/frontend.md](../architecture/frontend.md) (cây thư mục, feature mẫu `features/employees`) · giao diện: [.claude/architecture/frontend-ui.md](../architecture/frontend-ui.md) · layout / theme: [.claude/architecture/frontend-layout.md](../architecture/frontend-layout.md) · nút `loading`: [.claude/architecture/frontend-buttons.md](../architecture/frontend-buttons.md).

Bản mới khác dữ liệu huấn luyện (TypeScript 7 bỏ `baseUrl`, Vite 8 Rolldown, Tailwind 4): không chắc thì đọc `frontend/node_modules/<gói>/`; TanStack Router: `frontend/node_modules/@tanstack/react-router/skills/*/SKILL.md`.

## Lệnh

- `cd frontend && bun run build` — bắt buộc pass (gồm kiểm nút `loading`, `tsc -b`, `vite build`). Không có lint / test tự động.
- Chỉ dùng **bun** (không npm / yarn / pnpm). Thêm gói → hỏi trước; component shadcn → `bun run ui:add` (không chạy CLI shadcn trực tiếp).

## Cấu trúc

- Feature: `api/` · `hooks/` · `types/` (interface `I*` khớp DTO BE) · `utils/` · `components/<ten-kebab>/index.tsx` (mỗi component một thư mục) · `page.ts` · `index.ts`.
- Ngoài feature chỉ import `@/features/<x>`; chỉ `routes/router.tsx` import `@/features/<x>/page`; trang không export qua `index.ts`.
- Màn hình mới: feature + `page.ts` → `page(...)` trong `routes/router.tsx` → `PATHS` ở `config/paths.ts` → menu `components/layout/navigation.ts`.
- Dùng helper sẵn có trước (`components/common`, `utils`, `hooks`).

## Quy tắc

- Gọi API chỉ qua `services/api-client.ts` (`http` / `httpPost` / `httpUpload`); không lưu token. FE không quyết định nghiệp vụ / quyền — guard / menu không phải lớp bảo mật.
- Ngày giờ qua `utils/date.ts` (giờ VN); gửi thời điểm bằng `toApiInstant`.
- Lỗi: `fieldErrors(err)` cho form, `errorMessage(err)` + `toast` (sonner).
- Dữ liệu server: TanStack Query; Zustand chỉ cho văn phòng 3D.
- Màu theo token theme (`bg-muted`, `text-muted-foreground`, `text-destructive`…), không đặt màu cứng; kiểm cả sáng / tối.
- Cấm `window.confirm / prompt / alert` → `confirmDialog` / `promptDialog`.
- Modal: header + footer cố định, nội dung cuộn trong `DialogBody` / `SheetBody`; form bọc cả footer → `className="contents"`; không `overflow-y-auto` trên `DialogContent` / `SheetContent`; modal tự chia vùng cuộn (`modal-scroll-ok`) → mỗi vùng `overflow-y-auto` thêm `relative` (input ẩn của Checkbox kéo dài khung) (build kiểm).
- Nút gửi dữ liệu: `loading={mutation.isPending}`, không `disabled={isPending}` trơn (build kiểm).
- Hộp thoại / Sheet / menu / tab đang đóng không tải dữ liệu: hook danh mục nhận `enabled` (`useEmployees({}, open)`), miễn trừ có lý do bằng `// fetch-when-open-ok: …` (build kiểm). Cùng một API dùng chung một query key; không tải cả danh sách để lấy một phần tử / để đếm; danh mục ít đổi đặt `staleTime` ở hook, không đặt mặc định chung cho `QueryClient` ([architecture-cache.md](../architecture/architecture-cache.md)).
- Không hiện tiêu đề / mô tả trang; nút hành động đặt trên hàng tab qua `PageToolbar`.
- Bảng danh sách phân trang ở BE (`usePageState` + `use…Page` + `TablePagination`); bảng nhiều cột có nút "Cột".
- Đổi DTO ở BE → sửa interface `I*` tương ứng trong cùng lượt.

## Class Tailwind 4 (viết dạng chuẩn, tránh cảnh báo "can be written as")

- Khoảng cách / kích thước dùng thang spacing (1 bước = 4px, nhận số lẻ `.25`), không `[…px]`: `5px` → `1.25`, `6px` → `1.5`,
  `18px` → `4.5` (vd `size-4.5`, `gap-1.5`). Chỉ dùng `[…]` khi không đổi được sang thang (px lẻ, `calc()`, `%`, `vh`).
- Số âm đặt dấu `-` trước tiện ích: `-bottom-1.25`, `-mt-2`, không `bottom-[-5px]` / `mt-[-8px]`. Giữ nguyên tiền tố biến thể:
  `group-data-[orientation=horizontal]/tabs:after:-bottom-1.25`.
- Rộng = cao → `size-*`, không `w-4 h-4`. Viết tên v4: `shrink-0` / `grow` (không `flex-shrink-0`), `bg-linear-*` (không `bg-gradient-*`),
  `outline-hidden`, `shadow-xs`, `rounded-xs`; `!important` đặt cuối (`text-destructive!`, không `!text-destructive`).
- Thuộc tính data / aria dạng boolean: `data-disabled:` / `aria-invalid:` thay `data-[disabled]:`; có giá trị thì giữ `data-[state=open]:`.
- Sửa / thêm class → không để cảnh báo `suggestCanonicalClasses` của Tailwind IntelliSense trong file đã đụng.
- **Comment (luật 11)**: không viết comment (kể cả JSDoc, `{/* */}` trong JSX). Chỉ giữ một dòng nêu bẫy / ràng buộc không hiển nhiên của thư viện, nền tảng ngoài (ghi rõ tên) hoặc URL tham chiếu ngoài; chỉ thị `@ts-expect-error`, `modal-scroll-ok:` vẫn dùng được (không dùng `eslint-disable` — dự án không có ESLint). Lý do nghiệp vụ → `.claude/business/`, bẫy đã gặp → `pitfalls.md`, lý do thay đổi → commit. `bun scripts/check-comments.ts` phải pass.
