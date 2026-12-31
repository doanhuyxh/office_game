# Tài khoản: mật khẩu tạm, lời mời, IAccountService, admin đầu tiên

> Phần của [auth.md](auth.md) — mật khẩu tạm / lời mời / quên mật khẩu, hợp đồng `IAccountService`, seed admin đầu tiên.

## Mật khẩu tạm / lời mời / quên mật khẩu

| Luồng | Cách làm | Sau đó |
| --- | --- | --- |
| HR cấp mật khẩu tạm | `CreateWithPasswordAsync` → `MustChangePassword = true` | Đăng nhập được, API khác 403 `password_change_required` ([auth-sessions.md](auth-sessions.md)), FE bắt sang `/change-password`. Đổi xong → cờ về false, `RefreshSignInAsync` cấp cookie mới |
| HR mời qua email | `CreateInvitedAsync` (user **không có mật khẩu**) → bên gọi lưu liên kết → `SendInviteAsync` gửi link `{App__BaseUrl}/accept-invite?uid=&token=` | Không đăng nhập được tới khi đặt mật khẩu |
| Quên mật khẩu | `/forgot-password`: chỉ gửi nếu user tồn tại, `IsActive`, có email; gửi nền qua `PasswordResetMailer` (lỗi SMTP → thử lại sau 1 / 5 / 15 phút, tối đa 4 lần — [auth-sessions.md](auth-sessions.md)) | Link `{App__BaseUrl}/reset-password?uid=&token=` |
| Đặt mật khẩu qua link | `/reset-password` (dùng chung cho mời + quên) | `EmailConfirmed = true`, `MustChangePassword = false`, mở khoá + xoá số lần sai (TEST-306) |

- Token sai / hết hạn / đã dùng, hoặc user bị khoá → 400 `"Link không hợp lệ hoặc đã hết hạn"`. Mật khẩu yếu → 400 ValidationProblem key `newPassword`.
- Email gửi bằng `AccountService.SendLinkAsync` (HTML, nút "Đặt mật khẩu" / "Đặt lại mật khẩu", kèm tên đăng nhập). Tiêu đề: `"Lời mời tham gia {App__Name}"`, `"Đặt lại mật khẩu {App__Name}"`.

## `IAccountService` (project `Identity.Contracts`, impl `Infrastructure/AccountService.cs`)

Module khác **chỉ** thao tác tài khoản qua interface này.

| Hàm | Lỗi trả về (`AccountResult.Errors`) |
| --- | --- |
| `CreateWithPasswordAsync(NewAccount, tempPassword)` | `"Tên đăng nhập '{x}' đã tồn tại"`, `"Email '{x}' đã có tài khoản"`, `"Vai trò không hợp lệ: …"`, lỗi mật khẩu Identity |
| `CreateInvitedAsync(NewAccount)` | như trên + `"Cần email để gửi lời mời"`. **Không gửi email** |
| `SendInviteAsync(userId)` (gửi / gửi lại) | `"Không tìm thấy tài khoản"`, `"Tài khoản đã đặt mật khẩu, không cần mời lại"`, `"Tài khoản không có email"`; SMTP lỗi → **không ném**, trả `Code = AccountErrors.EmailFailed` |
| `ResetToTempPasswordAsync(userId, temp)` | đặt mật khẩu mới + `MustChangePassword`, mở khoá + xoá số lần sai, **đổi security stamp**, thu hồi token AI |
| `SetRolesAsync(userId, roles)` | thay toàn bộ vai trò, **đổi security stamp**, ghi lịch sử thay đổi `Roles` tay vào Audit (`user_roles` không gắn `[Audited]` được); không thu hồi token AI |
| `ResetTwoFactorAsync(userId)` | tắt 2FA + xoá khoá / mã dự phòng, mở khoá + xoá số lần sai, **đổi security stamp**, thu hồi token AI; `"Tài khoản chưa bật xác thực 2 lớp"` |
| `SignOutAllDevicesAsync(userId)` | đổi security stamp + đóng mọi phiên web, ghi audit; **không** thu hồi token AI ([auth-devices.md](auth-devices.md)) |
| `SetActiveAsync(userId, active)` | `false` → đổi security stamp + thu hồi token AI |
| `SetBotAsync(userId, isBot)` | đánh dấu / bỏ đánh dấu tài khoản bot (hiện trong văn phòng 3D khi gọi MCP); `false` = không tìm thấy |
| `SetFullNameAsync(userId, fullName)` | đổi họ tên theo hồ sơ nhân viên; **không** đổi security stamp (claim dựng lại mỗi request; ghi `users` tự xoá cache xác thực — [auth-cache.md](auth-cache.md)); `false` = không tìm thấy |
| `SyncFullNamesAsync(names)` | đồng bộ họ tên hàng loạt, chỉ ghi tài khoản lệch, trả số đã sửa (idempotent) |
| `ListByRoleAsync(role)` | tài khoản đang hoạt động có vai trò đó (vd gửi thông báo cho mọi HR) |
| `GetAsync` / `GetManyAsync` | `AccountInfo { …, InvitePending = PasswordHash == null, TwoFactorEnabled }` |

Vai trò hợp lệ: `Roles.All` = `admin`, `hr`, `manager`, `employee`. Tạo tài khoản không truyền vai trò → `employee`.

## Admin đầu tiên (`Infrastructure/IdentitySeeder.cs`)

Khởi động Api: migrate → tạo 4 vai trò → nếu chưa có user vai trò `admin`: tạo từ `Seed__AdminEmail`/`Seed__AdminPassword`/`Seed__AdminFullName` với vai trò `admin` + `hr`. Thiếu biến → Api dừng: `"Chưa có tài khoản admin. Điền Seed__AdminEmail và Seed__AdminPassword trong .env rồi khởi động lại."`. Admin này **không có hồ sơ nhân viên** → không chấm công được; lần đăng nhập đầu **bị buộc bật 2FA** ([auth-2fa.md](auth-2fa.md)).
