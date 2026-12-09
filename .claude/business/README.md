# Nghiệp vụ — mục lục

> Nguồn sự thật là code (`backend/src/Modules/*`, `backend/src/OfficeHub.Realtime`, `frontend/src/features/*`); nếu code khác tài liệu, tin code và sửa tài liệu. Về [AGENTS.md](../../AGENTS.md).

OfficeHub là công cụ nội bộ của **một công ty** (~12 nhân sự, 1 văn phòng): văn phòng ảo 3D + quản lý nhân sự. Single-tenant, không có `tenant_id`.

## Khi sửa… đọc…

Mục lục chia theo mảng — mở file mảng, rồi CHỈ mở file module trong đó. Tìm nhanh theo từ khoá: `grep -rn "<từ khoá>" .claude/business/index-*.md`. Module mới → thêm dòng vào file mảng (file > 8 KB thì mở `index-<mảng>-<n+1>.md` và thêm vào bảng này).

| Mảng | File | Số dòng |
| --- | --- | --- |
| AI & bot: MCP, giám sát / mức dùng AI, bot trong 3D, họp agent, đội agent | [index-ai.md](index-ai.md) | 18 |
| Bộ điều phối agent `agent-runner/`: worktree / in_place, nhiều repo, job follow, adapter CLI, dọn dẹp, transcript | [index-agent-runner.md](index-agent-runner.md) | 19 |
| Dự án: thành viên, công việc, cột trạng thái, sổ tay, tài chính dự án, CR | [index-projects.md](index-projects.md) | 21 |
| Kinh doanh & tài sản: kho tài liệu, tài sản / MXH, kinh doanh, báo giá, tài chính | [index-business.md](index-business.md) | 18 |
| Văn phòng 3D & giao tiếp: bản đồ / engine / nhân vật, chat, bảng tin, phòng họp | [index-office.md](index-office.md) | 12 |
| Nhân sự & hệ thống: đăng nhập / 2FA / cache, tổ chức, chấm công, duyệt, nghỉ phép, hợp đồng, lương, báo cáo, thông báo, audit | [index-hr.md](index-hr.md) | 34 |

## Nguyên tắc chung

- **Vai trò** (`Roles`): `admin`, `hr`, `manager`, `employee`. Policy: `AuthPolicies.Hr` = admin|hr (mọi thao tác ghi dữ liệu nhân sự, ca, lịch), `AuthPolicies.Manager` = admin|hr|manager (xem bảng công người khác). Manager chỉ thấy **bản thân + cấp dưới** (theo `ManagerId`, cả gián tiếp, qua `GetSubordinateIdsAsync`). Kiểm tra quyền luôn ở back-end; menu / guard FE chỉ để điều hướng.
- **Dự án theo phòng ban** (TEST-40): nhân viên thuộc đúng phòng ban tham gia dự án (không tính phòng con) được **xem** dự án — chỉ đọc; làm việc / quản lý / ngày công / tài chính / kho tài liệu vẫn theo thành viên hoặc chức năng — [projects-departments.md](projects-departments.md).
- **Tài khoản ≠ nhân viên**: `identity.users` (đăng nhập) và `org.employees` (hồ sơ) liên kết bằng `employees.UserId`. Tài khoản không có hồ sơ (admin seed) đăng nhập được nhưng không chấm công.
- **Múi giờ**: mọi tính toán ngày giờ dùng `Office__TimeZone` (`Asia/Ho_Chi_Minh`). DB lưu `DateTimeOffset` UTC; `WorkDate` là ngày địa phương. FE hiển thị qua `utils/date.ts` cùng múi giờ.
- **Giờ do server quyết định** (chấm công). Không tin giờ trình duyệt.
- **Xoá mềm** dữ liệu nhân sự (`DeletedAt` / `Status = Resigned`); sự kiện chấm công không bao giờ sửa.
- **Lỗi** trả ProblemDetails với `detail` tiếng Việt; validate theo field (400) dùng key camelCase. FE hiển thị qua `fieldErrors` / `errorMessage`.
- **Thông báo tiếng Việt** viết trực tiếp trong code back-end (chưa có i18n).

## Điểm cần lưu ý / nợ kỹ thuật đã biết

Xem [tech-debt.md](tech-debt.md) (SMTP macOS, Realtime fail-open, không transaction chéo module, giới hạn 2FA, CSRF, biến khai báo chưa dùng, shadcn `cn`, IP dev, tính lại bảng công…).
