# Kho tài liệu — tài sản + vòng đời

> Phần của [documents.md](documents.md) — mục "Tài sản (`assets`) + vòng đời".

## Tài sản (`assets`) + vòng đời

- Mã `TL-{kho}-{năm}-{00001}` (bộ đếm theo năm, toàn công ty). Người phụ trách mặc định = người tạo.
- **Cấu hình "Duyệt trước khi ban hành" (admin, mặc định TẮT — TEST-111)**: tắt → `POST /assets` ban hành ngay (`AutoPublished`), nháp có sẵn bấm "Ban hành ngay" là ban hành; bật → quy trình dưới đây. Chi tiết: [documents-publish.md](documents-publish.md).
- `Draft` → gửi duyệt (`POST /assets/{id}/submit`, cần hồ sơ nhân viên; luồng duyệt `document_publish`, bước `[Manager]` — không có quản lý thì HR) → `PendingApproval` → duyệt: `Published` + số hiệu `{stt:000}/{năm}/{mã loại}-{mã kho}` (bộ đếm theo loại + kho + năm), `PublishedAt`, hạn lưu trữ tính lại từ ngày ban hành; từ chối / huỷ đơn → về `Draft` (giữ `RejectReason`). Handler idempotent. Người gửi lưu ở `SubmittedByEmployeeId` (có thể là trưởng phòng gửi giúp).
- **Ai duyệt** (`GET /assets/{id}/approvers` → khung "Ai duyệt tài liệu này" trong chi tiết, kèm email): nháp → tính theo người đang xem; đang chờ → theo người đã gửi. `Self` = chức vụ người gửi bật **tự ban hành** (`org.positions.SelfPublishDocuments`, chỉ cấp 1–6 = Chuyên viên trở lên; HR bật ở tab Chức vụ) → nút "Ban hành ngay", `submit` ban hành luôn không tạo đơn; `Manager` = quản lý trực tiếp còn làm (admin duyệt thay được); `Hr` = HR trừ người gửi (không còn → admin) + lý do (chưa có / quản lý đã nghỉ); `None` = không gửi được (chưa có hồ sơ).
- Chỉ `Draft` (và `Published` ban hành tự động — `AutoPublished`) được thay file (phiên bản mới, bản cũ giữ trên S3) và chuyển thùng rác; đổi loại chỉ khi `Draft`. `Published` → `Archived` (lưu trữ, chỉ đọc). Sửa tiêu đề / mô tả / thẻ / thư mục: mọi trạng thái trừ `Destroyed`. Sửa, thay file, xoá, khôi phục, xoá hẳn, gửi duyệt, lưu trữ, đổi người phụ trách, xem nhật ký: **quản lý kho, hoặc người tạo / phụ trách còn quyền ghi kho** (`DocumentAccess.CanActAsync`) — quyền ghi kho thôi không sửa được tài liệu người khác.
- **Thùng rác**: xoá mềm (`DeletedAt`), khôi phục hoặc xoá hẳn (xoá S3 + hồ sơ); quá **30 ngày** job xoá hẳn.
- **Hạn lưu trữ**: `RetentionUntil` = ngày (tạo / ban hành) + `DocType.RetentionYears` (null = vĩnh viễn). Job nhắc HR + người phụ trách một lần khi còn ≤ 30 ngày (`document_retention`). HR: đổi hạn (`PUT /admin/assets/{id}/retention`) hoặc **huỷ** (`POST /admin/assets/{id}/destroy { reason }` bắt buộc lý do): xoá file mọi phiên bản, giữ hồ sơ làm biên bản → `Destroyed`.
- **Xem / tải**: `GET /assets/{id}/file?version=&download=` → presigned GET kèm `Content-Disposition` (inline cho ảnh / video / âm thanh / PDF / text, còn lại attachment; tên UTF-8). Link video / âm thanh 3 giờ, loại khác 15 phút. Mỗi lần gọi ghi `access_logs` (Xem / Tải về, IP).
- `[Audited]` trên `Asset`, `Project`, `DocType` → hiện ở "Lịch sử thay đổi".
