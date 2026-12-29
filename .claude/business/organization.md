# Nhân sự: nhân viên, phòng ban, chức vụ, cấp tài khoản (module Organization)

> Nguồn sự thật là code (`backend/src/Modules/Organization/`, `frontend/src/features/employees/`); nếu code khác tài liệu, tin code và sửa tài liệu. Về [README.md](README.md).

Mọi route dưới `/api/org` yêu cầu đăng nhập. Ghi = policy `AuthPolicies.Hr` (admin | hr). Schema: [database.md](../architecture/database-hr.md#schema-org--orgdbcontext-migration-initialorganization).

## Nhân viên (`Features/Employees/EmployeeEndpoints.cs`)

| Method | Path | Quyền | Ghi chú |
| --- | --- | --- | --- |
| GET | `/employees?search=&departmentId=&status=&includeResigned=&inOffice=&page=&pageSize=` | đăng nhập | Danh bạ liên lạc cho mọi người (có `page` → trang, theo mã NV; không → cả danh sách cho MCP / form). `search` ILIKE `FullName`/`Code`/`Email`. **Chỉ HR**: `includeResigned`, lọc `status`, `account`. `status` / `joinedAt` / `leftAt` = null trừ khi người xem là HR, chính chủ hoặc quản lý (trực tiếp / gián tiếp) — `HrFieldsVisibilityAsync` (chủ dự án chốt 2026-11-06) |
| GET | `/employees/office-presence` | đăng nhập | TEST-347: `{ available, items: [{ employeeId, status, detail }] }` người đang có mặt ở văn phòng ảo. HR thấy tất cả; người khác chỉ mình + cấp dưới; không gồm người đã nghỉ. Không hỏi được Realtime → `available: false`; `GET /employees?inOffice=true` lúc đó trả 409. Ngoài allowlist token AI ([office-bots.md](office-bots.md#trạng-thái-ở-trang-nhân-viên-test-347)) |
| GET | `/employees/me` | đăng nhập | 404 nếu tài khoản chưa gắn hồ sơ |
| GET | `/employees/next-code` | HR | `NV` + số lớn nhất + 1, 3 chữ số (`NV001`) |
| GET | `/employees/{id}` | đăng nhập | `account`, `dateOfBirth`, `note` chỉ HR / chính chủ; `status` / `joinedAt` như danh sách; người đã nghỉ → 404 với người không phải HR |
| GET | `/employees/{id}/summary` | HR / quản lý | Hồ sơ cơ bản cho trợ lý AI (TEST-79, `get_employee`): DTO riêng `EmployeeSummary` (mã, họ tên, phòng ban, chức vụ + cấp, chức danh, quản lý, `joinedAt` / `leftAt`, `status`) — **không** CCCD / ngân hàng / địa chỉ / ngày sinh / ghi chú / tài khoản. HR mọi người; khác: chính mình + cấp dưới (`HrFieldsVisibilityAsync`), còn lại 403; người đã nghỉ → 404 với người không phải HR |
| POST | `/employees` | HR | 201 `EmployeeDetail`. `code` trống → tự sinh; mã được chuyển chữ HOA |
| PUT | `/employees/{id}` | HR | 200 `EmployeeDetail` |
| POST | `/employees/{id}/resign` | HR | `{ leftAt }` → 204 |
| POST | `/employees/{id}/reactivate` | HR | 204 |

UI `/employees`: tab **Nhân viên** chỉ người đang làm; tab **Đã nghỉ việc** (chỉ HR, `?tab=resigned`, gọi `status=Resigned`) liệt kê người đã nghỉ — khôi phục, sửa, xuất Excel; không có "Thêm nhân viên" / nghỉ việc hàng loạt.

### Validate khi tạo / sửa (`ValidateAsync`, 400 theo field)

| Field | Lỗi |
| --- | --- |
| `fullName` | `"Họ tên không được để trống"`, tối đa 200 |
| `code` | `"Mã nhân viên đã tồn tại"`, tối đa 30 |
| `email` | `"Email không hợp lệ"`, `"Email đã được dùng cho nhân viên khác"` (so chữ thường), tối đa 256 |
| `note` | tối đa 2000 (độ dài tính sau trim; nhập Excel dùng chung) |
| `joinedAt` | `"Ngày vào làm không được để trống"` |
| `status` | `"Trạng thái không hợp lệ"`; gửi `Resigned` → `"Dùng chức năng 'Nghỉ việc' để chuyển trạng thái nghỉ việc"`; sửa người **đã nghỉ** mà gửi `Probation` / `Active` → `"Nhân viên đã nghỉ việc — dùng chức năng 'Khôi phục' để đi làm lại"` (`EmployeeStatusRules.ReactivatesViaForm`; gửi `null` thì vẫn sửa được trường khác) |
| `departmentId` / `positionId` | `"Phòng ban không tồn tại"` / `"Chức vụ không tồn tại"` |
| `managerId` | `"Không thể tự quản lý chính mình"`, `"Quản lý không tồn tại hoặc đã nghỉ việc"`, `"Người này đang là cấp dưới, không thể làm quản lý (vòng lặp)"` |

### Nghỉ việc / khôi phục

| Thao tác | Tác động |
| --- | --- |
| `resign` | `leftAt < joinedAt` → 400 `"Ngày nghỉ việc phải sau ngày vào làm"`. `Status = Resigned`, `LeftAt`; gỡ `ManagerId` của mọi cấp dưới và `HeadEmployeeId` của phòng ban (tải entity rồi gán null — để `[Audited]` ghi từng người, TEST-250); `IAccountService.SetActiveAsync(false)` |
| `reactivate` | `Status = Active`, `LeftAt = null`; mở khoá tài khoản. **Không** khôi phục quan hệ quản lý / trưởng phòng đã gỡ |

Không có API xoá nhân viên (giữ dữ liệu chấm công).

## Cấp tài khoản

Mời qua email / mật khẩu tạm, đổi vai trò, bảo vệ vai trò admin → [organization-accounts.md](organization-accounts.md). Nhập hồ sơ hàng loạt từ Excel → [employee-import.md](employee-import.md). Tích chọn + thao tác hàng loạt (đổi phòng ban / quản lý / chức vụ, nghỉ việc, xuất Excel) → [employee-bulk.md](employee-bulk.md).

## Chi tiết

| Phần | File |
| --- | --- |
| Quy tắc phòng ban (cây), chức vụ (cấp bậc, cờ quyền, quyền tài chính), bảng endpoint | [organization-positions.md](organization-positions.md) |
| Hàm tra cứu `IEmployeeDirectory` + cache RAM, UI `features/employees/` | [organization-ui.md](organization-ui.md) |
