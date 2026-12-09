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
- `milestone-attachments` dưới mỗi mốc: ảnh thu nhỏ (bấm mở `ImageViewer`), tệp khác = chip (xem trước / tải về — mục dưới); người có quyền thấy nút xoá từng tệp + "Đính kèm biên bản / ảnh" / "Thêm tệp" (hộp thoại chọn tệp). Xoá mốc có tệp → hộp xác nhận ghi số tệp bị xoá.

## Xem trước tệp (TEST-284)

- `MilestoneFileRules.PreviewKind(tên)` theo đuôi → `previewKind` trong DTO: `image` (jpg / png / webp / gif) · `pdf` · `docx` (Word mới; `.doc` cũ không) · `html` (html / htm) · `text` (txt / csv / md) · `none` (xlsx, pptx, zip… chỉ tải về).
- `GET /milestone-attachments/{id}/content` (quyền như xem tệp, không xem được dự án → 404): pdf `application/pdf` inline · docx byte gốc `application/octet-stream` · html = bản đã làm sạch (`?raw=true` = mã gốc) · text — cả hai `text/plain; charset=utf-8`, **không bao giờ `text/html`** (giữ ràng buộc TEST-13 của `FileTypes`). Ảnh / `none` → 400; HTML / chữ > 2 MB → 400 "Tệp quá lớn để xem trước — tải về". Header `nosniff`, `Cache-Control: private, no-store`, CSP `sandbox` (trừ PDF: Chrome không chạy trình xem PDF trong tài liệu sandbox).
- Làm sạch HTML: `BuildingBlocks/Security/HtmlPreview` (HtmlSanitizer, dùng lại được cho tệp bình luận / chat) — bỏ script, `on*`, form / ô nhập, iframe / object / embed / svg, `<link>` / `<style>` / `<meta>` / `<base>`, mọi URL không phải `data:` (ảnh, CSS `url()`); `<a>` mất `href` (địa chỉ http(s) / mailto ghi ở `title`); ảnh không phải `data:` → ô `<span data-blocked="img">Ảnh … từ ngoài — đã chặn</span>`. Số mục đã bỏ (thẻ, thuộc tính, CSS, link, ảnh; không tính `<title>`) trả ở header `X-Preview-Removed` → dải "Chế độ an toàn … (N mục)".
- nginx: `/api/` mặc định `X-Frame-Options: DENY` → riêng đường `/api/projects/milestone-attachments/{id}/content` dùng header SAMEORIGIN (như `/api/system/docs/`) để iframe PDF cùng domain hiện được; site khác vẫn không nhúng được.
- Web: chip tệp có ô màu theo loại (đỏ PDF · Word · cam HTML · xám khác), icon mắt = mở `components/common/file-viewer` (`FileViewerDialog`), icon tải = `none` (tải về như cũ). Trình xem (theo mockup ở bình luận đầu việc): header có Bản xem / Mã nguồn (HTML), ‹ › "Tệp i / n" giữa các tệp xem được của mốc, nút chữ "Mở tab mới" (chỉ PDF) + "Tải về" (nút chính); PDF = `<iframe>` trình xem của trình duyệt; docx = gói `docx-preview` (nạp lười, dải `info` "Bản xem gần đúng…", link chỉ http(s) / mailto); HTML = `<iframe sandbox srcdoc>` không `allow-scripts` / `allow-same-origin` + meta CSP `default-src 'none'; img-src data:; style-src 'unsafe-inline'`, dải `warning` "Chế độ an toàn … (N mục)"; text = `<pre>`. Trạng thái đang tải (khung trang mờ) / lỗi (Thử lại + Tải về).
- Để sau: `.doc`, `.xlsx`, `.pptx` → PDF bằng Gotenberg / LibreOffice nếu cần. e2e `milestone-preview-e2e.ts`.
