# Dự án — API

> Phần của [projects.md](projects.md) — bảng endpoint `/api/projects` (dự án, thành viên, phân bổ, mốc, cột, việc, bình luận).

## API (`/api/projects`, đăng nhập)

| Method | Path | Ghi chú |
| --- | --- | --- |
| GET | `?mine&status` | HR / Xem tài chính thấy tất cả trừ khi `mine=true`. Kèm đếm việc (mở / xong / quá hạn), mốc, hợp đồng (số, tên, khách — **không tiền**). **Thứ tự theo người xem** (TEST-275): dự án tôi làm việc gần nhất lên đầu (`lastWorkedAt` giảm dần), chưa từng làm giữ `Status`, `Name` phía sau — [projects-recents.md](projects-recents.md) |
| GET | `/{id}` | Dự án + thành viên + mốc |
| POST / PUT | `/`, `/{id}` | `{ code (≤ 30, chữ không dấu / số / - _, viết hoa, duy nhất; **không đổi sau khi tạo**), name, kind: Internal/Client (Client bắt buộc ≥ 1 salesContractIds — một HĐ chỉ một dự án; HĐ **gắn thêm** phải xem được bên Sales — ISalesContractsLookup.VisibleToAsync: người phụ trách, cấp quản lý của họ, Xem tài chính; HR / admin không tự có. GET /sales-contracts cũng lọc theo quyền này), description? (≤ 2 000), departmentIds? (≤ 20) + leadDepartmentId? (phải nằm trong departmentIds — [projects-departments.md](projects-departments.md)), businessLineId?, startOn? (mặc định hôm nay), endOn?, budgetManDays?, status (PUT), memberIds (POST) }`. Đóng → `ClosedOn` |
| POST / PUT / DELETE | `/{id}/members`, `/{id}/members/{employeeId}` | Thêm (chuông `project_member_added`, link `/projects/{id}`), đổi vai trò, bỏ |
| PUT | `/{id}/allocations` | `{ month, items[{ employeeId, percent \| null }] }` — null = về mặc định; tổng % **đặt tay** của một người ở mọi dự án trong tháng ≤ 100. Tháng đã chốt: chỉ HR / Quản trị tài chính |
| GET | `/{id}/effort` | Từ tháng bắt đầu đến tháng hiện tại / kết thúc / đóng (≤ 24 tháng): mỗi người × tháng = ngày có mặt × % |
| GET | `/sales-contracts?search` · `/sales-contracts/{id}/installments` · `/{id}/installments` | Chọn HĐ bán (manager / HR) · đợt thu của một HĐ / mọi HĐ của dự án mình thấy (không tiền) |
| GET | `/{id}/financials`, `/financials` | Lãi / lỗ — chỉ Xem tài chính ([projects-finance.md](projects-finance.md)) |
| POST / PUT / DELETE | `/{id}/milestones`, `/milestones/{mid}` | Đợt thu phải thuộc một HĐ của dự án, chưa huỷ, chưa gắn mốc khác. Mốc đã nghiệm thu: không xoá, không đổi đợt |
| POST | `/milestones/{mid}/accept` | `{ acceptedOn (≤ hôm nay), note?, force?, uploadIds? }` (`uploadIds`: tệp biên bản / ảnh gắn cùng lúc — TEST-277, tệp lỗi → chưa nghiệm thu) — mốc còn việc chưa xong (`CompletedAt` null) mà `force` ≠ true → **409** "Mốc còn N việc chưa xong" + `openTasks`, `tasks` (≤ 10: `code`, `title`); `force` → nghiệm thu, ghi chú nối "(Nghiệm thu khi còn N việc chưa xong)" (`MilestoneRules`, TEST-276) → `ISalesContractsLookup.MarkAcceptedAsync`: hạn đợt thu sau ngày nghiệm thu thì **kéo về ngày nghiệm thu** (đặt lại mốc nhắc), báo kế toán + người phụ trách HĐ (`receivable_due`); hạn cũ lưu `InstallmentDueBefore` |
| POST | `/milestones/{mid}/unaccept` | `{ reason }` (bắt buộc, ≤ 500) — huỷ nghiệm thu (TEST-278, [projects-milestone-unaccept.md](projects-milestone-unaccept.md)): quản lý dự án / HR; dự án đóng / mốc chưa nghiệm thu / đợt thu đã có tiền thu → 409; `UnmarkAcceptedAsync` trả hạn đợt cũ + báo kế toán |
| POST | `/milestones/{mid}/uploads` · `/milestones/{mid}/attachments` | Tệp nghiệm thu (TEST-277, [projects-milestone-files.md](projects-milestone-files.md)): xin vé `{ fileName, size }` → `{ id, url, contentType, expiresAt }` (PUT thẳng S3) · gắn `{ uploadIds }` → danh sách tệp của mốc. Quản lý dự án / HR; ≤ 10 tệp / mốc; được cả sau khi đã nghiệm thu; dự án đóng 409 |
| GET / DELETE | `/milestone-attachments/{id}` (+ `/preview` ảnh JPEG ≤ 1280, `/content` xem trước pdf / docx / html đã làm sạch (`?raw=true` mã gốc) / chữ — TEST-284) | Xem: ai xem được dự án (link 10 phút). Xoá: quản lý dự án / HR, dự án đang chạy → xoá file S3. `MilestoneDto.attachments` (`id, fileName, contentType, size, isImage, previewKind, url, uploadedByName, uploadedAt`) trả trong `GET /{id}` |
| GET / POST / PUT / DELETE | `/{id}/columns`, `/columns/{cid}`, `/{id}/columns/order` | Cột trạng thái — [projects-tasks.md](projects-tasks.md) |
| GET / POST | `/{id}/tasks` | `columnId` (bỏ trống = cột đầu). Mã `{MÃ DỰ ÁN}-{n}` (n tăng trong dự án, unique; trùng khi tạo đồng thời → thử lại). Người được giao phải là thành viên; mốc thuộc dự án. `description` = Markdown ≤ 20 000; `mediaLinks` ≤ 20 link http/https ≤ 1000 ký tự (`TaskRules`, bỏ trống / trùng; PUT gửi `null` → giữ nguyên) |
| GET | `/tasks/mine` | Việc chưa xong giao cho tôi, mọi dự án (≤ 200). Thêm `awaitingHuman` (tôi là bot + đang chờ người theo `BotWaitRules`; người thật → luôn `false`) và `projectActive` (dự án `Active`) — chỉ tính ở đây, nơi khác mặc định `false` / `true` (TEST-157, cho agent-runner bắt bù việc) |
| GET | `/tasks/{tid}` | Việc + bình luận + lịch sử (`activities`) + `sequential` + `canApprove` + `columns` |
| PUT / POST / DELETE | `/tasks/{tid}`, `/tasks/{tid}/move` | `move { columnId, rank?, note? }` (kéo thả); PUT cũng nhận `columnId`, `note`. Sai quy trình → 409. Vào cột hoàn thành → `CompletedAt`. Đổi hạn / người → nhắc lại |
| GET / POST | `/tasks/{tid}/comments` | Bình luận → chuông người được giao |

Endpoint khác: `PUT /{id}/guide`, `/{id}/description` — [projects.md](projects.md); `GET /{id}/appendix` — [projects-changes.md](projects-changes.md); `PUT /tasks/{tid}/dependencies` — [agent-team-dependencies.md](agent-team-dependencies.md); `/financials/alerts` — [projects-finance.md](projects-finance.md); followers, tệp bình luận, upload link, wiki, CR — file tương ứng trong [index-projects.md](index-projects.md).
