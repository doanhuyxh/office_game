# E2E — Dự án, công việc, sổ tay (phần 6)

> Về [mục lục e2e](../e2e.md) · dựng môi trường: [setup.md](setup.md).

| Script | Việc |
| --- | --- |
| `wiki-html-preview-ui-e2e.ts` (+ `cdp.ts`) | TEST-352 khối html trong sổ tay thành khung xem trước (Chrome headless): 5 khối (html / HTML / ~~~ / bốn dấu), Mã HTML / Điện thoại / phóng to + Esc (cả sau khi bấm vào trong khung), 375 px, sáng / tối, lịch sử, xem trước khi soạn, xung đột 409, trang chia sẻ ẩn danh; cách ly: máy chủ "chim mồi" không nhận request nào, Google Fonts không kèm Referer; mô tả / hướng dẫn / bình luận việc vẫn là mã — 50/50 (2026-12-31); `BASE_URL` trỏ nginx (bản build + header bảo mật, cả khi đổi CSP sang chặn thật) 46/46 (bản 47 mục, trước khi thêm ca Esc / link). **Chỉ DB tạm**; lệnh ở đầu file |
