# Biên bản / ảnh nghiệm thu mốc (TEST-277)

> Về [projects.md](projects.md) · API [projects-api.md](projects-api.md) · cơ chế tệp dùng lại từ [projects-comment-files.md](projects-comment-files.md) · e2e `milestone-files-e2e.ts` ([../architecture/e2e/projects-5.md](../architecture/e2e/projects-5.md))

Lưu bằng chứng nghiệm thu (PDF đã ký, ảnh chụp, email xác nhận của khách) cho kế toán và khi có tranh chấp. Chủ dự án xác nhận các mặc định dưới đây ngày 2026-12-08.

## Quy tắc (`Domain/MilestoneFileRules.cs` + `CommentFileRules`)

- Tối đa **10 tệp / mốc** (đã gắn + đang gắn thêm); mốc đủ 10 thì xin vé cũng bị chặn (400). Loại / cỡ như bình luận: ảnh ≤ 10 MB, tệp khác ≤ 25 MB, chặn đuôi chạy chương trình, MIME suy từ đuôi.
- Đính kèm được **khi nghiệm thu** (`uploadIds` trong `POST /milestones/{mid}/accept`, tệp lỗi → chưa nghiệm thu) và **sau khi đã nghiệm thu** (bổ sung biên bản ký muộn). Không bắt buộc có tệp.
- Thêm / xoá: chỉ **quản lý dự án + HR**; thành viên → 403, người không xem được dự án → 404. Xem / tải: ai xem được dự án.
- Dự án đã đóng → xin vé / gắn / xoá tệp **409**, vẫn xem / tải được.
- Chỉ lưu khoá S3 `projects/{dự án:N}/milestones/{mốc:N}/{vé:N}/{tên an toàn}`; link xem = presigned GET mỗi lần đọc (web 60 phút, `GET /milestone-attachments/{id}` 10 phút). Xác nhận tệp đã PUT (chép key tạm → key chính, kiểm chữ ký đầu file) dùng chung `CommentFileEndpoints.PromoteAsync`.
- Vé chưa gắn quá 24 giờ → xoá vé + file mồ côi (dọn khi có người xin vé mới, như bình luận). Xoá mốc (chỉ mốc chưa nghiệm thu) → xoá dòng tệp (FK cascade), vé đang treo và file S3.
- Thông báo nghiệm thu gửi kế toán / người phụ trách HĐ (`ISalesContractsLookup.MarkAcceptedAsync`, mốc có đợt thu) ghi thêm "Kèm N tệp biên bản." khi mốc có tệp.
- Chưa có tool MCP cho tệp mốc (chỉ web).

## Giao diện (`features/projects/components`)

- `milestones-panel` → `AcceptDialog`: khung `milestone-file-picker` (nút "Chọn tệp" hoặc kéo thả, xem trước ảnh, bỏ ×); bấm nghiệm thu = tải từng tệp (vé → PUT S3) rồi gửi `uploadIds`.
- `milestone-attachments` dưới mỗi mốc: ảnh thu nhỏ (bấm mở `ImageViewer`), tệp khác = chip tải về; người có quyền thấy nút xoá từng tệp + "Đính kèm biên bản / ảnh" / "Thêm tệp" (hộp thoại chọn tệp). Xoá mốc có tệp → hộp xác nhận ghi số tệp bị xoá.
