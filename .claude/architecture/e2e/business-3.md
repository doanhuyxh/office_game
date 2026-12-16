# E2E — Tài liệu, tài sản, MXH, kinh doanh, tài chính (phần 3)

> Về [mục lục e2e](../e2e.md) · dựng môi trường: [setup.md](setup.md).

| Script | Việc |
| --- | --- |
| `youtube-e2e.ts` | TEST-297 kênh YouTube (Tài sản → MXH): **YouTube Data API giả** cổng 5197 (`channels` / `playlistItems` / `videos`, kiểm khoá chỉ ở header) — thêm bằng link / handle / ID, 520 video → lấy 500, đồng bộ lại cập nhật + xoá video mất, lỗi quota / mạng giữ dữ liệu cũ + `SyncError`, chặn bấm dồn < 1 phút (2 lần đợi 61 giây), đổi kênh xoá dữ liệu cũ, quyền HR / người giữ / người ngoài 404, id kênh YouTube vào `/social/facebook/*` → 404, Api thứ 2 thiếu khoá (`NOKEY_API_URL`, tuỳ chọn); TEST-298 khoá trên web `/api/system/settings/youtube` (403 HR / nhân viên, ưu tiên hơn `.env`, hiệu lực ngay, xoá → `.env`, Kiểm tra đúng / sai / hết quota / chưa có khoá, không lộ ở API / DB (`PG_CONTAINER`) / lịch sử sửa) — 82/82 (2026-12-16). Api: `YouTube__ApiUrl=http://localhost:5197/youtube/v3 YouTube__ApiKey=<khoá giả> YouTube__SyncInterval=10:00:00`; `E2E_LOCAL_DB=1 API_URL=… NOKEY_API_URL=… bun scripts/dev/youtube-e2e.ts`; DB mới mỗi lần (~3 phút) |
