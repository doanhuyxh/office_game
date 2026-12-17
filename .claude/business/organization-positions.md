# Phòng ban & chức vụ

> Phần của [organization.md](organization.md) — quy tắc phòng ban (cây), chức vụ (cấp bậc, cờ quyền, quyền tài chính), bảng endpoint.

## Phòng ban & chức vụ

Chủ dự án chốt 2026-11-06: **phòng ban mở rộng tự do** (cây nhiều cấp), **chức vụ = cấp bậc** (`Level`, 1 = cao nhất, bắt buộc, nhiều chức vụ được cùng cấp; HR vẫn thêm / sửa / xoá), **chức danh** = công việc cụ thể, chữ tự do trên hồ sơ (`Employee.JobTitle`: Lễ tân, Lập trình viên…).

- Thang mặc định (`Domain/PositionLadder.cs`): 1 Giám đốc · 2 Phó giám đốc · 3 Trưởng phòng · 4 Phó phòng · 5 Trưởng nhóm · 6 Chuyên viên · 7 Nhân viên · 8 Thực tập sinh.
- Chức vụ có cờ **`SelfPublishDocuments`** ("Tự ban hành tài liệu", HR bật trong hộp sửa chức vụ): chỉ cấp 1–`SpecialistLevel` (6, Chuyên viên) — cấp thấp hơn → 400 `selfPublishDocuments`; `IEmployeeDirectory.GetPositionAsync` trả cờ đã xét cấp. Dùng ở kho tài liệu ([documents.md](documents.md)).
- Chức vụ có cờ **`ManageTaskColumns`** ("Quản lý trạng thái công việc", 2026-11-11): HR bật / tắt; `UpsertPositionRequest.manageTaskColumns` null = giữ; `PositionRef.ManageTaskColumns`. Dùng ở module Projects ([projects-tasks.md](projects-tasks.md)); vai trò admin / hr không thay thế.
- Chức vụ có cờ **`PostNewsViaAi`** ("Đăng bảng tin qua AI", 2026-11-27, TEST-265): HR bật / tắt; `UpsertPositionRequest.postNewsViaAi` null = giữ; `PositionRef.PostNewsViaAi`. Người giữ chức vụ được đăng bài Bảng tin qua MCP như admin / HR (hạn mức email giữ nguyên) — [news-api.md](news-api.md#mcp).
- Chức vụ có **quyền tài chính** (`FinancePermissions`, bit: 1 Xem · 2 Ghi sổ · 4 Duyệt chi · 8 Quản trị; Ghi / Duyệt / Quản trị bao hàm Xem — `FinancePermissions.Normalize`). Chủ dự án chốt 2026-11-08: chỉ giám đốc + kế toán xem tiền, cấu hình theo chức vụ ([docs/BUSINESS_PLAN.md](../../docs/BUSINESS_PLAN.md)). **Chỉ admin hoặc người có quyền Quản trị tài chính được đổi** — HR sửa tên / cấp chức vụ bình thường nhưng đổi quyền tài chính → 403; trường `financePermissions` bỏ trống = giữ nguyên. Vai trò `admin` **không** tự có quyền xem tiền. Quyền của một tài khoản = quyền chức vụ của hồ sơ gắn với nó (`IFinanceAccess` ở Organization.Contracts; nhân viên đã nghỉ / không có hồ sơ → không có quyền). `GET /api/org/positions/my-finance` → `{ permissions, canManage }`. `PositionDto.departmentCount` để FE cảnh báo khi bật quyền tiền cho chức vụ dùng chung nhiều phòng (vd "Trưởng phòng") — nên tạo chức vụ riêng như "Kế toán trưởng". **Chưa làm**: bắt buộc 2FA cho người có quyền tài chính (Identity không biết chức vụ — làm ở module Finance), thông báo chuông khi đổi quyền (hiện chỉ có lịch sử `[Audited]`).
- **Không tự gán chức vụ có quyền đặc biệt** (TEST-312, `Domain/PositionGrant.cs`): HR (không phải admin) đổi chức vụ của **chính mình** sang chức vụ có `financePermissions` ≠ 0 hoặc `manageTaskColumns` → 400 key `positionId` ("Không tự gán cho mình…") — ở `PUT /api/org/employees/{id}` và `POST /employees/bulk/update` (cả nhóm không đổi nếu nhóm có chính mình). Gán cho người khác, giữ nguyên chức vụ đang có, hoặc admin → được.
- `OrgMigrator.EnsurePositionLadderAsync` chạy **một lần** khi khởi động (DB chưa có chức vụ, hoặc còn chức vụ `Level = 0`): thêm bậc mặc định còn thiếu; chức vụ cũ khớp tên → gán cấp; tên nằm trong `JobFunctionNames` ("Lễ tân") → chuyển thành chức danh của nhân viên + cấp Nhân viên, xoá mềm chức vụ đó (chủ dự án cho phép áp dụng cả với NV001); còn lại → cấp 7, HR chỉnh. Ghi qua EF → có trong lịch sử sửa (nguồn `system`). Sau đó không seed lại.
- FE: danh sách phòng ban hiển thị dạng cây (`utils/orgTree.ts`), Select phòng ban thụt lề, không chọn được phòng con làm cha. Form nhân viên: đổi phòng ban → tự điền **quản lý trực tiếp = trưởng phòng** (chính họ là trưởng / phòng chưa có trưởng → trưởng phòng cấp cha gần nhất), chỉ khi ô quản lý đang trống hoặc đang là gợi ý cũ; HR sửa tay được.

| | Phòng ban (`/departments`) | Chức vụ (`/positions`) |
| --- | --- | --- |
| Đọc | `GET` (đăng nhập): kèm `employeeCount` (không tính Resigned), `headName` | `GET`: kèm `employeeCount` |
| Ghi (HR) | `POST` → 201 Guid, `PUT /{id}` → 204, `DELETE /{id}` → 204 (xoá mềm) | tương tự, body `{ name, level, sortOrder?, selfPublishDocuments?, financePermissions?, manageTaskColumns?, postNewsViaAi? }`; `level` 1–99 bắt buộc; `GET` sắp theo `level` rồi tên |
| Trùng tên | `"Tên phòng ban đã tồn tại"` | `"Tên chức vụ đã tồn tại"` |
| Ràng buộc khác | cha: `"Phòng ban cha không được là chính nó"`, `"Phòng ban cha không tồn tại"`, `"Không được chọn phòng ban con làm phòng ban cha"`; trưởng phòng: `"Trưởng phòng không tồn tại hoặc đã nghỉ việc"`; độ dài (sau trim): `name` ≤ 150, `code` ≤ 30, `mapZone` ≤ 50 → 400 theo field | — |
| Xoá bị chặn (409) | `"Phòng ban còn phòng ban con, hãy chuyển hoặc xoá phòng ban con trước"`, `"Phòng ban còn nhân viên, hãy chuyển nhân viên sang phòng ban khác trước"` | `"Chức vụ đang có nhân viên, hãy đổi chức vụ cho họ trước"` |

`MapZone` của phòng ban = `areas[].id` hoặc `rooms[].zone` trong `shared/office-map.json` v2 (danh sách: `features/employees/utils/mapZones.ts`; không dùng để xếp chỗ ngồi — chủ dự án bỏ tính năng gán chỗ).

**Hồ sơ cá nhân** (liên hệ, ảnh, CCCD, ngân hàng, yêu cầu HR duyệt): [profile.md](profile.md). **Mô tả + hướng dẫn** phòng ban / chức vụ (cho nhân viên + trợ lý AI, trưởng phòng sửa được phòng mình): [org-guides.md](org-guides.md).
