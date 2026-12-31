# Nghiệp vụ — Nhân sự & hệ thống: đăng nhập / 2FA / cache, tổ chức, chấm công, duyệt, nghỉ phép, hợp đồng, lương, báo cáo, thông báo, audit

> Một phần mục lục [README.md](README.md). Chỉ mở file của module cần cho task.

| Khi sửa | Đọc |
| --- | --- |
| Đăng nhập, cookie, mật khẩu, quên mật khẩu, link mời, admin seed, `IAccountService` (+ `ListByRoleAsync`) | [auth.md](auth.md) |
| Tài khoản: mật khẩu tạm, link mời, quên mật khẩu, `IAccountService`, admin seed | [auth-account.md](auth-account.md) |
| Đăng nhập: giao diện FE (form, route, hook) | [auth-ui.md](auth-ui.md) |
| Xác thực 2 lớp (TOTP): bật / tắt, mã dự phòng, đăng nhập 2 bước, bắt buộc admin / HR (cổng 403, token AI), HR đặt lại | [auth-2fa.md](auth-2fa.md) |
| 2FA: ai bắt buộc (`TwoFactorPolicy`), HR đặt lại, lịch sử sửa, giao diện | [auth-2fa-policy.md](auth-2fa-policy.md) |
| Huỷ phiên & token AI: đăng xuất, đổi / đặt lại mật khẩu, khoá, mật khẩu tạm bị chặn ở server, xác nhận lại khi tạo token | [auth-sessions.md](auth-sessions.md) |
| Đăng nhập nhiều thiết bị: phiên theo thiết bị, giới hạn, xem / đá phiên qua API, cookie cũ | [auth-devices.md](auth-devices.md) |
| Cache xác thực trong RAM (HybridCache): ảnh chụp tài khoản / token, xoá cache ngay khi đổi trạng thái, giới hạn 1 bản Api | [auth-cache.md](auth-cache.md) |
| Cache danh mục trong RAM (nhân viên / cây quản lý / phòng ban / chức vụ / quyền tài chính, ca / lịch / ngày lễ): `CatalogCache`, xoá theo tag ở mọi lệnh ghi (cả ExecuteUpdate, commit transaction), giới hạn 1 bản Api | [catalog-cache.md](catalog-cache.md) |
| Hồ sơ nhân viên, phòng ban, chức vụ, nghỉ việc, `IEmployeeDirectory` | [organization.md](organization.md) |
| Phòng ban (cây), chức vụ (cấp bậc, cờ quyền, quyền tài chính), bảng endpoint | [organization-positions.md](organization-positions.md) |
| `IEmployeeDirectory` + cache RAM, giao diện nhân sự / sơ đồ tổ chức | [organization-ui.md](organization-ui.md) |
| Cấp / mời tài khoản, vai trò, bảo vệ admin | [organization-accounts.md](organization-accounts.md) |
| Nút chấm công, cách tính đi muộn / thiếu giờ, bảng công | [attendance.md](attendance.md) |
| Ca làm, lịch tuần, ngày lễ, UI chấm công | [attendance-shifts.md](attendance-shifts.md) |
| Luồng duyệt (quản lý → HR), không tự duyệt, `IApprovalHandler`, thêm loại đơn | [approval.md](approval.md) |
| Uỷ quyền duyệt (quản lý giao người duyệt thay theo khoảng ngày), "duyệt thay" | [approval-delegation.md](approval-delegation.md) |
| Loại phép, quỹ phép năm (cộng dồn, không hết hạn), đơn nghỉ, điều chỉnh của HR | [leave.md](leave.md) |
| Giải trình chấm công (bổ sung giờ vào / ra), nhắc quên chấm ra | [attendance-corrections.md](attendance-corrections.md) |
| Tăng ca (đơn, hệ số theo loại ngày, giới hạn) | [attendance-overtime.md](attendance-overtime.md) |
| Thông báo: chuông in-app + email (hàng đợi, thử lại), ai nhận gì khi gửi / duyệt / từ chối / huỷ đơn, `INotifier` · kênh Telegram đánh thức agent khi giao / trả lại việc cho bot hoặc bot được @nhắc · danh mục sự kiện thông báo + kênh gửi (bắt buộc cập nhật khi thêm / xoá thông báo) | [notifications.md](notifications.md) · [notifications-telegram.md](notifications-telegram.md) · [notifications-catalog.md](notifications-catalog.md) · đối tượng thông báo `target` (type / id / params) + link sinh một chỗ: [notifications-target.md](notifications-target.md) |
| Thông báo đẩy FCM: đăng ký token, gửi lô, service worker | [notifications-push.md](notifications-push.md) |
| Thông báo: giao diện chuông, trang `/notifications`, âm thanh, tuỳ chọn email / push | [notifications-ui.md](notifications-ui.md) |
| Telegram: từng sự kiện đánh thức agent + định dạng tin | [notifications-telegram-events.md](notifications-telegram-events.md) |
| Hợp đồng lao động: loại / thời hạn theo BLLĐ, phụ lục, lương mã hoá, file S3, quyền xem, mẫu hợp đồng Word | [contracts.md](contracts.md) |
| Mẫu hợp đồng Word: upload .docx, trường điền tự động, xuất hợp đồng | [contracts-templates.md](contracts-templates.md) |
| Nhắc hợp đồng sắp hết hạn (30 / 7 ngày), nhắc hết thử việc (7 / 3 ngày, quá hạn) | [contracts-reminders.md](contracts-reminders.md) |
| Hồ sơ cá nhân (tự sửa liên hệ / ảnh; CCCD, ngân hàng, ngày sinh qua HR duyệt; mã hoá; không ra MCP) | [profile.md](profile.md) |
| Mô tả + hướng dẫn phòng ban / chức vụ cho nhân viên và trợ lý AI (`get_my_role`), quyền trưởng phòng | [org-guides.md](org-guides.md) |
| Ký hợp đồng điện tử: OTP email, chữ ký vẽ tay, PDF có trang chứng nhận + SHA-256 | [contracts-esign.md](contracts-esign.md) |
| Bảng lương theo luật VN (BH, thuế TNCN, giảm trừ, thử việc 10 %), kỳ lương, phiếu lương | [payroll.md](payroll.md) · schema [payroll-schema.md](payroll-schema.md) |
| Báo cáo + Excel (bảng công, tiền tăng ca, tiền phép khi nghỉ việc), quy tắc lương giờ / ngày công chuẩn | [reports.md](reports.md) |
| Lịch sử sửa dữ liệu nhân sự (`[Audited]`, interceptor, che lương), nhật ký | [audit.md](audit.md) |
| Nhập nhân viên từ Excel (mẫu, xem trước, nhập hết hoặc không) | [employee-import.md](employee-import.md) |
| Thao tác hàng loạt trên danh sách nhân viên (tích chọn, đổi phòng ban / quản lý / chức vụ, nghỉ việc, xuất Excel) | [employee-bulk.md](employee-bulk.md) |
