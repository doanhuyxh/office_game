# Nhân sự: `IEmployeeDirectory` và giao diện

> Phần của [organization.md](organization.md) — hàm tra cứu `IEmployeeDirectory` + cache RAM, UI `features/employees/`.

## `IEmployeeDirectory` (Organization.Contracts → `Infrastructure/EmployeeDirectory.cs`)

`GetByUserIdAsync`, `GetAsync`, `ListActiveAsync` (không Resigned, theo `Code`), `GetSubordinateIdsAsync` (cấp dưới trực tiếp + gián tiếp, duyệt cây trong RAM — gồm cả người đã nghỉ còn `ManagerId`). Trả `EmployeeRef { Id, Code, FullName, UserId, DepartmentId, DepartmentName, ManagerId, IsActive, JoinedAt, LeftAt, AvatarUrl }`. **Lọc trên `db.Employees` trước khi chiếu sang record** — EF không dịch được `Where` trên record đã chiếu.

Từ TEST-245 các hàm tra cứu trên (cùng `GetManyAsync`, `ListEmployedAsync`, `GetPositionAsync`, `ListDepartmentsAsync`) và `IFinanceAccess` đọc **ảnh chụp trong RAM** (`OrgCatalog`, tag `org:employees` / `org:departments` / `org:positions`), xoá ngay khi ghi `org.employees` / `departments` / `positions` (mọi đường ghi, kể cả gỡ quản lý khi nghỉ việc, nhập Excel / thao tác hàng loạt trong transaction). `SearchActiveAsync`, `GetProfileAsync` (phần hồ sơ), `GetBankAccountsAsync` vẫn đọc DB. Chi tiết: [catalog-cache.md](catalog-cache.md). Không đổi SRS.

## UI (`frontend/src/features/employees/`)

- `EmployeesPage`: tab Nhân viên / Phòng ban / Chức vụ + **Sơ đồ tổ chức** (chỉ admin/HR, `org-chart/`: cây CSS thuần `org-chart/org-chart.css`, không thư viện). 2 chế độ: *theo phòng ban* (thẻ phòng: trưởng phòng, số người, nhân viên sắp theo cấp bậc, thu gọn phòng con) và *theo quản lý trực tiếp* (= người duyệt đơn; cấp dưới không quản lý ai xếp thành cột dọc dưới quản lý, > 8 người thì 2 cột, để sơ đồ không trải ngang). Cảnh báo phòng chưa có trưởng / người cấp dưới chưa có quản lý (nhóm riêng). Phóng to / thu nhỏ bằng CSS `zoom`, tự "Vừa khung"; kéo nền để di chuyển (chuột, bỏ qua nút); nút **"Toàn màn hình"** phủ cả cửa sổ + Fullscreen API (Esc thoát), khi đó thẻ phòng hiện đủ nhân viên (không cuộn trong thẻ) và "Vừa khung" tính cả chiều cao (≤ 150%; sơ đồ quá cao thì không thu dưới 60%, cuộn / kéo phần còn lại). Chỉ hiển thị, dữ liệu từ `GET /departments` + `/employees` (không tính người đã nghỉ). `canEdit = hasRole(me, 'admin', 'hr')`; người khác chỉ xem danh bạ (ẩn cột Tài khoản và menu thao tác).
- `EmployeeTable`: tìm kiếm (debounce 300ms), lọc phòng ban, "Hiện người đã nghỉ", menu từng dòng: Sửa hồ sơ, Cấp tài khoản, Gửi lại lời mời (khi `invitePending`), Đổi vai trò, Cấp lại mật khẩu tạm, Đặt lại 2FA (khi người đó đã bật; không cho chính mình; HR không thấy với admin), Nghỉ việc / Khôi phục.
- `EmployeeFormDialog` (lỗi field từ server qua `fieldErrors`), `account-dialogs/` (`CreateAccountDialog`, `RolesDialog`, `TempPasswordDialog`, `ResignDialog`), `DepartmentsPanel`, `PositionsPanel`.
- `CreateAccountDialog` trả mật khẩu tạm lên cha qua `onTempPassword` (dialog đóng ngay khi tạo xong; **đừng** hiển thị mật khẩu bên trong dialog này). Lựa chọn vai trò `admin` chỉ hiện với admin.

Trợ lý AI (MCP, chỉ HR): `create_department` / `update_department` / `delete_department` gọi đúng các endpoint HR ở trên — [mcp.md](mcp.md).
