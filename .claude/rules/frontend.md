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
- Nút gửi dữ liệu: `loading={mutation.isPending}`, không `disabled={isPending}` trơn (build kiểm).
- Không hiện tiêu đề / mô tả trang; nút hành động đặt trên hàng tab qua `PageToolbar`.
- Bảng danh sách phân trang ở BE (`usePageState` + `use…Page` + `TablePagination`); bảng nhiều cột có nút "Cột".
- Đổi DTO ở BE → sửa interface `I*` tương ứng trong cùng lượt.
