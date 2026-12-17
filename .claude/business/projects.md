# Dự án: thành viên, mốc nghiệm thu, công việc, ngày công (module Projects)

> Nguồn sự thật là code (`backend/src/Modules/Projects/`, `frontend/src/features/projects/`); nếu code khác tài liệu, tin code và sửa tài liệu. Kế hoạch: [docs/BUSINESS_PLAN.md](../../docs/BUSINESS_PLAN.md) giai đoạn 2. Về [README.md](README.md).

Chủ dự án chốt 2026-11-08: **"Dự án" là module riêng**; dev outsource là nhân viên → **ngày công tính theo chấm công** (không ghi giờ theo việc), chia theo % phân bổ; **quản lý dự án chỉ thấy ngày công, không thấy tiền**. **Nhiều hợp đồng / dự án, chốt phân bổ hằng tháng, chi phí nhân công + lãi / lỗ (giai đoạn 2b)**: [projects-finance.md](projects-finance.md). **Yêu cầu thay đổi (CR) + phụ lục HĐ**: [projects-changes.md](projects-changes.md). **Công việc: cột trạng thái tự do, quy trình đi lần lượt / cần người duyệt, BOT**: [projects-tasks.md](projects-tasks.md).

## Tách khỏi module Documents (2026-11-08)

- Trước đây dự án + thành viên nằm ở `documents.projects` / `documents.project_members`. Giờ **module Projects sở hữu**; Documents đọc qua `Projects.Contracts.IProjectDirectory` (`RolesOfAsync`, `ListAsync`, `GetAsync`, `TransferMembershipsAsync` cho bàn giao). Quyền kho dự án không đổi: thành viên đọc / ghi, quản lý dự án quản lý kho, dự án đóng → chỉ đọc, HR toàn quyền.
- `ProjectsMigrator` (đăng ký **sau** DocumentsModule) chép dự án **chưa xoá** + thành viên từ bảng cũ qua `Documents.Contracts.ILegacyDocumentProjects`, **giữ nguyên Id** (kho + mã tài liệu không đổi), loại = Nội bộ, ngày bắt đầu = ngày tạo. Idempotent (chỉ thêm Id chưa có); mã trùng với dự án mới → bỏ qua + log. **Bảng cũ giữ nguyên, Documents không ghi nữa** (có thể xoá ở migration sau khi chắc chắn).
- Bỏ: API `/api/documents/projects*`, tab "Dự án" ở `/documents` (thay bằng nút sang `/projects`), **xoá dự án** (giờ chỉ đóng).

## Quyền (`Infrastructure/ProjectServices.cs` → `ProjectAccess` / `ProjectViewer`)

| | Thấy | Quản lý (sửa, thành viên, mốc, nghiệm thu, phân bổ) | Làm việc (tạo / sửa / kéo việc, bình luận) | Ngày công |
| --- | --- | --- | --- | --- |
| Thành viên | ✓ | — | ✓ (dự án đang chạy) | — |
| Quản lý dự án | ✓ | ✓ | ✓ | ✓ |
| HR / admin | mọi dự án | ✓ | ✓ | ✓ |
| Quyền **Xem tài chính** (chức vụ) | mọi dự án (chỉ đọc) | — | — | ✓ |
| Nhân viên **phòng ban tham gia** (không phải thành viên) | ✓ chỉ đọc + tab Phụ lục — [projects-departments.md](projects-departments.md) | — | — | — |
| Người khác | 404 | | | |

**Tạo dự án**: vai trò manager / hr / admin; người tạo (có hồ sơ) = quản lý. Luôn còn ≥ 1 quản lý (bỏ / hạ vai trò người cuối → 409). Xoá việc: quản lý, hoặc người tạo (so Id nhân viên ở hoạt động `Created`, không so tên; còn là thành viên; việc không có lịch sử → chỉ quản lý). **Sửa cột trạng thái**: theo chức vụ (`ManageTaskColumns`) — [projects-tasks.md](projects-tasks.md). Token AI: đọc dự án (+ hướng dẫn) / việc (+ chi tiết, lịch sử) / bình luận / ngày công + tạo / sửa việc (`PUT /tasks/{id}`), chuyển trạng thái, bình luận, tệp bình luận (tải lên / xem), việc phải chờ, người theo dõi, hướng dẫn / mô tả dự án (`PUT …/guide`, `PUT …/description`), sổ tay (đọc / tìm / tạo / sửa / nối / di chuyển) (tool MCP — [mcp.md](mcp.md); danh sách đủ: `AccessTokenAuth.AllowedExact`, SRS 5.2 FR-ACCESS-04); xoá việc và các route còn lại của `/api/projects` → 403.

## API, schema, giao diện

Chi tiết chuyển sang các file phần:

| Nội dung | File |
| --- | --- |
| Bảng endpoint `/api/projects` | [projects-api.md](projects-api.md) |
| Schema `projects` + giao diện `/projects` | [projects-schema-ui.md](projects-schema-ui.md) |

## Quy tắc (`Domain/EffortRules.cs`, test `tests/OfficeHub.Modules.Projects.Tests`)

- **Ngày công** = `TimesheetTotals.PresentDays` (module Attendance, `IAttendanceReports.MonthAsync`) × % phân bổ.
- % mặc định khi chưa đặt tay: số dự án **đang chạy trong tháng** mà người đó là thành viên (theo bắt đầu / kết thúc / ngày đóng) — 1 → 100 %, n → 100 / n. Đặt 0 % = không tính.
- Thành viên tính theo danh sách **hiện tại** ở tháng chưa chốt; tháng đã chốt chỉ tính dòng % đã lưu (job `AllocationFreezeJob` — [projects-finance.md](projects-finance.md)).
- Việc quá hạn: hạn < hôm nay và chưa ở cột hoàn thành (`CompletedAt` null).
- Hạn việc (tạo / sửa) **không được trước hôm nay** (`EffortRules.DueDateError` → 400 `dueOn`; lịch FE khoá ngày đã qua). Sửa việc mà giữ nguyên hạn cũ đã qua vẫn lưu được.

## Quy trình, cột trạng thái, lịch sử, BOT

Chuyển sang [projects-tasks.md](projects-tasks.md). Còn ở dự án: `Project.Sequential` ("Đi lần lượt") + `WorkGuide` (hướng dẫn làm việc Markdown ≤ 20 000, chỉ ở chi tiết; quản lý dự án sửa qua PUT — `null` = giữ, `""` = xoá; tab "Hướng dẫn"; MCP `get_project` trả kèm để bot làm theo). Chỉ sửa hướng dẫn: `PUT /{id}/guide { workGuide }` (quản lý dự án / HR, dự án đang chạy — đóng → 409, ≤ 20 000, `null` / `""` = xoá, trả `{ workGuide }`; mở cho token AI → tool MCP `update_project_guide`, TEST-35). Chỉ sửa mô tả: `PUT /{id}/description { description }` (TEST-103 — quyền / dự án đóng 409 như `/guide`, ≤ 2 000 như PUT /{id}, `null` / `""` = xoá, trả `{ description }`, chuông "Mô tả: đã sửa"; token AI → tool MCP `update_project_description`).

**Chuông khi sửa thông tin dự án** (TEST-38, chủ dự án chốt 2026-11-12): `PUT /{id}` và `PUT /{id}/guide` so trước / sau (`Domain/ProjectChangeRules.Diff`: tên, loại, trạng thái, mô tả, phòng ban chủ trì, mảng kinh doanh, hợp đồng bán, bắt đầu / kết thúc, ngân sách ngày công, đi lần lượt, hướng dẫn; mô tả / hướng dẫn chỉ ghi "đã sửa") → không đổi gì thì không gửi. Chuông `project_task` "Dự án {Mã} đã được cập nhật", thân "{người sửa} đã sửa: …" (≤ 300 ký tự), link `/projects/{id}` (chỉ đổi hướng dẫn → `?tab=guide`), chỉ app. Nhận: mọi thành viên còn làm có tài khoản; sửa trên web bỏ người sửa, **qua token AI / MCP thì chủ token cũng nhận** và người sửa ghi "BOT (token của X)". Thêm / bớt thành viên, phân bổ, mốc, cột không thuộc chuông này. Một lúc chỉ một người sửa — không xử lý sửa đồng thời.

## Nhắc (`TaskReminderJob`, mỗi giờ, sau 50 s)

Việc chưa xong có người làm, hạn ≤ hôm nay → chuông `project_task` một lần (đổi hạn / người → nhắc lại). Giao việc / bình luận cũng gửi `project_task`.
