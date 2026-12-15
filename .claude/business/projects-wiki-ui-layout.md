# Sổ tay dự án — bố cục + kéo rộng cột trang (TEST-217, TEST-293)

> Về [projects-wiki-ui.md](projects-wiki-ui.md) (code, hành vi tab Sổ tay) · [projects-wiki.md](projects-wiki.md) · [AGENTS.md](../../AGENTS.md).

## Bố cục (`components/project-wiki`)

- Container `@4xl/content`: 3 cột: cây trang · nội dung `minmax(0,1fr)` · mục lục (14 / 16 rem). Nội dung **chiếm hết** phần còn lại
  (đã bỏ `max-w-[88rem]`, chữ tràn sát mép theo yêu cầu chủ dự án 2026-11-24). Cây + mục lục dính khi cuộn (`top-20`, cuộn riêng). Mục lục ở trái → 2 cột
  (mục lục nằm trong cột trang, dưới cây). Trang không có mục lục → 2 cột.
- Hẹp → 1 cột: cây thu gọn sau nút "Trang (N) ▾", mục lục là khối `<details>` "Mục lục (N)" ngay trên trang (`wiki-toc-narrow`); đang tìm thì kết quả luôn hiện.
  375 px không cuộn ngang.

## Kéo rộng / thu hẹp cột trang (TEST-293)

- Cột 1 của lưới là `var(--wiki-aside-w, 16rem)` (`@6xl/content`: `var(--wiki-aside-w, 18rem)`) — chưa kéo thì giữ mặc định 16 / 18 rem; đã chọn độ rộng
  thì `wiki-layout` đặt `style="--wiki-aside-w: <px>"` cho cả 2 biến thể (có / không mục lục phải). Vùng thả mục lục trái / phải giữ nguyên.
- Tay nắm `components/wiki-aside-resizer` (`data-testid="wiki-aside-resizer"`): thanh dọc mảnh giữa khe lưới, mép phải cột trang (cột bọc `aside` là
  `relative` + dính khi cuộn); chỉ hiện từ `@4xl/content`. Con trỏ `col-resize`, sáng màu khi rê / focus / đang kéo (`data-dragging`).
- Logic `hooks/useResizableWidth.ts`: pointer events + `setPointerCapture` (chuột + cảm ứng, như `features/office/hooks/use-floating-panel.ts`); đang kéo
  tắt chọn chữ + con trỏ `col-resize` toàn trang. Kẹp **min 14 rem**, **max = min(32 rem, 40% bề rộng vùng sổ tay)** (đo `ResizeObserver`; vùng hẹp lại → độ rộng
  tự kẹp lại). **Nhấp đúp** → về mặc định (xoá giá trị đã lưu).
- A11y: `role="separator"` `aria-orientation="vertical"` + `aria-valuenow/min/max` (px), focus được; ← / → ±16 px (Shift ×4), Home / End = min / max.
- Lưu `localStorage` `officehub.projects.wiki-aside-width` (px; theo trình duyệt, **dùng chung mọi dự án**) — chỉ là tuỳ chọn hiển thị, không có API / BE.
  Khác vị trí mục lục (lưu server theo tài khoản + dự án — `tree.prefs`).
- E2E: `scripts/dev/wiki-aside-resize-ui-e2e.ts` ([e2e/projects-5.md](../architecture/e2e/projects-5.md)).
