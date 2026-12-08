---
name: new-page
description: Thêm một màn hình (trang) mới vào front-end OfficeHub — feature + page.ts, route lazy trong router.tsx, PATHS, menu navigation, PAGE_ROLES, PageHeader / PageToolbar, bảng phân trang BE. Dùng khi cần URL / mục menu mới; chỉ thêm component vào trang có sẵn thì không cần.
argument-hint: "[tên feature kebab-case] [đường dẫn] [vai trò được xem] — vd: training /training hr"
---

Trang: $ARGUMENTS

Chi tiết: [frontend.md](../../architecture/frontend.md) · giao diện [frontend-ui.md](../../architecture/frontend-ui.md) · layout [frontend-layout.md](../../architecture/frontend-layout.md). Mẫu: `frontend/src/features/employees`.

## 1. Feature

```text
frontend/src/features/<x>/
├── api/<x>.api.ts        # gọi http / httpPost / httpUpload + query key
├── hooks/use<X>.ts       # useQuery / useMutation
├── types/<x>.types.ts    # interface I* khớp DTO BE
├── utils/                # nhãn tiếng Việt, hằng số
├── components/<x>-page/index.tsx   # MỖI component MỘT thư mục kebab-case
├── page.ts               # export trang — CHỈ routes/router.tsx import
└── index.ts              # barrel: hook / component nhỏ / type — KHÔNG export trang
```

Feature đã có → chỉ thêm `components/<ten>-page/` + export trong `page.ts`.

## 2. Nối route + menu

1. `config/paths.ts`: thêm `PATHS.<x>`.
2. `routes/router.tsx`: `page(PATHS.<x>, () => import('@/features/<x>/page'), '<XPage>')` — lazy, không tạo file route bọc.
3. `components/layout/navigation.ts`: mục menu đúng nhóm + icon `lucide-react`.
4. Chỉ một số vai trò → thêm path vào `PAGE_ROLES` (`config/access.ts`); menu + chặn route tự theo. **Endpoint BE vẫn phải tự kiểm quyền.**
5. Ghi trang vào [routes-pages.md](../../architecture/routes-pages.md).

## 3. Bố cục trang

- `<PageHeader title="…" />` (chỉ `h1` sr-only — **không hiện** tiêu đề / mô tả) + `<PageToolbar actions={…}>` (`components/layout/PageHeader.tsx`): nút hành động ngang hàng thanh tab (`<TabsList>` làm children, trong `<Tabs>`), căn phải.
- Bảng danh sách: phân trang ở BE — `usePageState(tableId, resetKey)` → `use…Page(…, pg.query)` → `<TablePagination state={pg} total={…} unit="…" />`; bảng nhiều cột có nút "Cột".
- Form / modal / xác nhận: `FormField`, `dialog` / `sheet`, `confirmDialog` (cấm `window.confirm`). Nút gửi có `loading`.
- Trạng thái rỗng / đang tải / lỗi đều có; màu token theme, kiểm sáng / tối; mobile 375px dùng được.

## 4. Import

- Ngoài feature chỉ `@/features/<x>`; trong feature đường dẫn tương đối. Không import `@/features/<x>/page` ngoài `router.tsx` (vỡ code-split, Vite báo `INEFFECTIVE_DYNAMIC_IMPORT`).

## 5. Kiểm

- `cd frontend && bun run build` pass (kiểm nút `loading` + `tsc -b` + `vite build`).
- Mở trang bằng trình duyệt: vào từ menu, F5 tại URL, vai trò không được xem → bị chặn, desktop + 375px.
