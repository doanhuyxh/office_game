# Sổ tay dự án — bố cục + kéo rộng cột trang (TEST-217, TEST-293, TEST-294)

> Về [projects-wiki-ui.md](projects-wiki-ui.md) (code, hành vi tab Sổ tay) · [projects-wiki.md](projects-wiki.md) · [AGENTS.md](../../AGENTS.md).

## Bố cục (`components/project-wiki`)

- Container `@4xl/content`: 3 cột: cây trang · nội dung `minmax(0,1fr)` · mục lục (14 / 16 rem). Nội dung **chiếm hết** phần còn lại
  (đã bỏ `max-w-[88rem]`, chữ tràn sát mép theo yêu cầu chủ dự án 2026-11-24). Cây + mục lục dính khi cuộn (`top-20`, cuộn riêng). Mục lục ở trái → 2 cột
  (mục lục nằm trong cột trang, dưới cây). Trang không có mục lục → 2 cột.
- Cột trang (`aside`, TEST-294) từ `@4xl/content` là flex cột, cao tối đa `100dvh − 6rem`: **phần đầu cố định** (`wiki-aside-head`: ô tìm + hàng
  "Trang (N)" + nút Chia sẻ / Trang mới, `shrink-0`) và **thân cuộn** (`wiki-aside-body`: cây / kết quả tìm + mục lục khi đặt bên trái, `min-h-0
  overflow-y-auto`). Thanh cuộn chỉ ở thân; thân đã cuộn → phần đầu có viền dưới + bóng nhẹ (`data-scrolled`). Đổi trang (link sâu, kết quả tìm) →
  thân tự cuộn tới trang đang chọn (chỉ cuộn thân, không cuộn cả trang). Hẹp: thân ẩn tới khi bấm "Trang (N) ▾", không cuộn riêng.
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
- E2E: `scripts/dev/wiki-aside-resize-ui-e2e.ts`, phần đầu cố định `scripts/dev/wiki-aside-sticky-ui-e2e.ts` ([e2e/projects-5.md](../architecture/e2e/projects-5.md)).

## Xem trước khối HTML (TEST-352)

- Khối ```` ```html ```` (không phân biệt hoa thường, cả `~~~html`) trong **sổ tay** hiện thành khung xem trước thiết kế
  (`components/common/html-preview`); khối trống / chỉ khoảng trắng giữ là mã. Bật bằng prop `htmlPreview` của `Markdown` ở: xem trang,
  tab Xem trước khi soạn, "bản mới nhất" khi xung đột, lịch sử phiên bản, trang chia sẻ `/s/{token}`. **Không** bật ở bình luận việc,
  mô tả dự án, hướng dẫn làm việc / cột, chat, transcript, màn chiếu 3D.
- Thanh trên khung: Màn hình / Mã HTML · Máy tính (1280×800, thu nhỏ theo bề ngang) / Điện thoại (390×760) · phóng to (hộp thoại gần kín
  màn hình). Mỗi khối giữ chế độ riêng. Trong hộp thoại, bấm chuột / chạm vào khung xong focus được trả về hộp thoại để Esc vẫn đóng (khung không chạy script nên không nhận được phím); vẫn cuộn bằng bánh xe / vuốt. Vào khung bằng Tab thì giữ focus để cuộn bằng phím (kể cả khi con trỏ đang nằm trên khung); lúc đó Esc không đóng, Tab tiếp ra khỏi khung rồi Esc.
- **Cách ly (không nới)**: iframe `sandbox=""`, `referrerPolicy="no-referrer"`, `loading="lazy"`; `safe-document.ts` chèn đầu `<head>`
  CSP `default-src 'none'; img-src data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src data: https://fonts.gstatic.com`
  và `meta referrer no-referrer`. CSP không chặn điều hướng khi bấm link nên còn bỏ: `meta[http-equiv]`, `meta[name=referrer]`, `base`,
  `href` / `xlink:href` của `a` / `area` (thẻ khác chỉ giữ `#…` / `data:`), `<set>` / `<animate>` đổi `href`, `iframe` / `frame` / `object` /
  `embed`, `link` (trừ stylesheet Google Fonts — `preconnect` / `dns-prefetch` không bị CSP chặn), `referrerpolicy`; làm cả trong
  `<template>` (shadow root khai báo), phân tích lại tới khi không còn gì để bỏ.
- Ảnh trong khung chỉ nhận `data:`. Mục lục (`utils/headings.ts`) đóng hàng rào đúng CommonMark (cùng ký tự, dài ≥ hàng mở) nên `##`
  trong khối bốn dấu huyền không lọt vào mục lục.
- E2E: `scripts/dev/wiki-html-preview-ui-e2e.ts` ([e2e/projects-6.md](../architecture/e2e/projects-6.md)).
