# Giữ tài liệu đúng — quy trình chi tiết

> Về [AGENTS.md](../../AGENTS.md) (mục "Giữ tài liệu đúng" là bản tóm tắt; file này là cách làm đầy đủ). Claude Code: SRS + API giao cho subagent `wiki-docs` (`.claude/agents/wiki-docs.md`) sau khi người dùng đồng ý. Rà soát lệch code ↔ tài liệu agent ↔ Sổ tay (chỉ đọc, báo cáo): subagent `docs-audit` (`.claude/agents/docs-audit.md`).

## SRS trong Sổ tay dự án `TEST`

- **Đổi business rule → cập nhật luôn SRS trong Sổ tay dự án `TEST`** (cây trang "SRS OfficeHub", mục 1–11 theo nghiệp vụ), không chỉ sửa `.claude/`. Cách làm: `search_wiki` / `list_wiki_pages` dự án `TEST` tìm trang SRS của nghiệp vụ → `get_wiki_page` → `update_wiki_page` với `baseVersion` vừa đọc (báo người khác đã sửa → đọc lại, gộp, không ghi đè); chưa có trang cho nghiệp vụ mới → `create_wiki_page` dưới mục SRS phù hợp. SRS viết theo góc nhìn nghiệp vụ (ai làm gì, quy tắc, ràng buộc, trạng thái), không chép code / tên class. Trang bị khoá → không sửa, `comment_task` đề xuất nội dung + mention quản lý dự án. Làm cùng lúc với commit của task, ghi trong bình luận kết quả: đã cập nhật trang SRS nào (hoặc "không đổi business rule").

## Đặc tả API trong Sổ tay dự án `TEST`

- **Thêm / sửa / xoá endpoint (REST `/api/*`, hub / route `/rt/*`, route `/mcp*`) → cập nhật luôn đặc tả API trong Sổ tay dự án `TEST`** (cây trang "API OfficeHub", mục 1–11 cùng số với SRS, mỗi nhóm endpoint một trang `n.k API …`). Ghi theo code: method, route, quyền / phạm vi dữ liệu, cột Token AI (đối chiếu `AccessTokenAuth.IsAllowed`), tham số, body + ràng buộc, phản hồi, lỗi riêng, tác dụng phụ. Đổi allowlist token AI → sửa cả trang "11.3 Allowlist route cho token AI" (cây **API**) và "11.4 Bảng route API" (cây **SRS** — SRS 11.3 là "Biến môi trường", không phải allowlist). Cách làm như SRS (`search_wiki` → `get_wiki_page` → `update_wiki_page` với `baseVersion`; nhóm mới → `create_wiki_page` dưới mục phù hợp + thêm dòng vào bảng trang con của mục). Làm cùng commit, ghi trong bình luận kết quả: đã cập nhật trang API nào (hoặc "không đổi API").

## Danh mục sự kiện thông báo

- **Thêm / xoá sự kiện thông báo** (hằng `NotificationCategories`, nơi gọi `NotifyAsync`, phương thức `ITelegramWakeup`, `WebhookEvents`) → sửa danh mục `NotificationCatalog` trong cùng commit (tên, mô tả ai nhận / khi nào, nhóm, kênh, email, loại `target` được phép — `CategoryTargets`). `dotnet test` (NotificationCatalogTests) fail nếu lệch — [.claude/business/notifications-catalog.md](../business/notifications-catalog.md).

## Đối chiếu kế hoạch theo từng task

- **Đối chiếu kế hoạch theo từng task**: khi làm xong một task (trước khi chuyển Chờ review), xem task đó có thuộc mục nào trong kế hoạch ở `docs/` (`BUSINESS_PLAN.md`, `ARCHITECTURE_V2.md`) không. Có → cập nhật mục đó cho khớp (đổi ⏳ → ✅, ghi trạng thái / phần còn lại, sửa lộ trình) **trong cùng commit** với task. Không thuộc kế hoạch → bỏ qua. Nếu thấy mục kế hoạch đã xong / đã bỏ mà vẫn ghi chưa làm, sửa luôn. Chỉ đánh dấu trạng thái mục kế hoạch; **việc còn lại / để sau ghi trên bảng dự án `TEST`**, không thêm danh sách tiến độ vào `docs/` hay `.claude/architecture/progress.md`. Ghi trong bình luận kết quả của task: đã đối chiếu kế hoạch, sửa mục nào (hoặc "không thuộc kế hoạch").
