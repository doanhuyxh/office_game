# Đăng nhập & tài khoản (module Identity)

> Nguồn sự thật là code (`backend/src/Modules/Identity/`, `frontend/src/features/auth/`); nếu code khác tài liệu, tin code và sửa tài liệu. Về [README.md](README.md).

Việc **cấp tài khoản cho nhân viên** do HR làm ở module Organization → [organization.md](organization.md). File này mô tả đăng nhập, cookie, mật khẩu, và `IAccountService`.

## Endpoint (`Features/Auth/AuthEndpoints.cs`, `PasswordEndpoints.cs`)

| Method | Path | Auth | Kết quả |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | ẩn danh, rate limit | `{ login, password, rememberMe=true }` → 200 `MeResponse` + cookie |
| POST | `/api/auth/logout` | đăng nhập | 204, đổi security stamp rồi xoá cookie ([auth-sessions.md](auth-sessions.md)) |
| GET | `/api/auth/me` | đăng nhập | `MeResponse { id, userName, email, fullName, roles[], mustChangePassword, avatar, twoFactorEnabled, mustSetupTwoFactor, isBot }`; 401 nếu user không tồn tại hoặc `IsActive=false`. `avatar` = nhân vật 3D (null = mặc định) |
| PUT / DELETE | `/api/auth/avatar` | đăng nhập | Lưu / bỏ nhân vật 3D của chính mình — [office-avatar.md](office-avatar.md) |
| GET / PUT | `/api/me/preferences` | đăng nhập (chính mình) | Tuỳ chọn hiển thị theo tài khoản (TEST-317, TEST-332): `{ theme, display }`, `null` = chưa lưu / xoá, khoá vắng = giữ; sai → 400 — [frontend-theme.md](../architecture/frontend-theme.md) |
| POST | `/api/auth/change-password` | đăng nhập | `{ currentPassword, newPassword }` → 204; sai → 400 ValidationProblem (key = mã lỗi Identity) |
| POST | `/api/auth/forgot-password` | ẩn danh, rate limit | `{ email }` → **luôn 204** |
| POST | `/api/auth/reset-password` | ẩn danh, rate limit | `{ userId, token, newPassword }` → 204 |
| GET | `/api/auth/password-policy` | ẩn danh | Chính sách mật khẩu hiện hành (FE kiểm trước khi gửi) — mục "Mật khẩu" dưới |
| POST | `/api/auth/login/2fa`, `/api/auth/2fa/*` | | Xác thực 2 lớp → [auth-2fa.md](auth-2fa.md) |

## Đăng nhập (`LoginAsync`)

- `login` khớp `UserName` trước, rồi `Email` (`FindByNameAsync` ?? `FindByEmailAsync`). Tên đăng nhập của nhân viên mặc định = mã nhân viên (`NV001`).
- Không tìm thấy hoặc `IsActive=false` → 401 `"Sai tài khoản hoặc mật khẩu"` (không phân biệt để tránh dò tài khoản).
- Mọi thất bại (sai mật khẩu, không có tài khoản, tài khoản nghỉ / đang khoá, bị chặn) → **cùng 401** `AuthEndpoints.LoginFailedMessage` (không còn 423 ở bước mật khẩu); tài khoản không tồn tại vẫn băm mật khẩu giả → không dò được bằng thời gian ([auth-sessions.md](auth-sessions.md#đăng-nhập--hạn-mức)).
- Đã bật 2FA → 403 `title: "2fa_required"` + cookie tạm → bước 2 `POST /auth/login/2fa`. Admin / hr chưa bật → vào được nhưng bị buộc bật ([auth-2fa.md](auth-2fa.md)).
- Thành công → cập nhật `LastLoginAt`.
- **Mỗi lúc chỉ 1 thiết bị** (chốt 2026-11-08): đăng nhập thành công (bước mật khẩu nếu không 2FA, hoặc sau khi xác thực 2FA xong) → `UserManager.UpdateSecurityStampAsync` đổi security stamp rồi **đăng nhập lại** (`SignInAsync` / 2FA: `SignInWithClaimsAsync` + `amr=mfa`) để cấp cookie stamp mới cho **chính thiết bị vừa đăng nhập**. ⚠ **Không dùng `RefreshSignInAsync`** ở đây: nó chỉ cấp lại khi request đã có cookie đăng nhập — request `/login` chưa có → cookie vừa cấp mang stamp cũ → 401 ngay (lỗi của bản đầu `b063b06`, sửa 2026-11-08). Phản hồi đăng nhập có **2 `Set-Cookie: officehub.auth`**, trình duyệt giữ cái sau. Thiết bị khác (nếu đang mở) có cookie mang stamp cũ → bị 401 ở request kế tiếp (cùng cơ chế "Kiểm tra security stamp ở mọi request" bên dưới) → FE tự chuyển về `/login` (`App.tsx`, `onUnauthorized`). Áp dụng cho web; **không** ảnh hưởng token AI (`ohk_…`, scheme Bearer riêng, không qua stamp cookie). Mở nhiều tab **cùng** trình duyệt vẫn bình thường (không đăng nhập lại = không đổi stamp).

| Quy tắc | Giá trị (`IdentityModule.cs`) |
| --- | --- |
| Mật khẩu | Theo cấu hình Bảo mật → Mật khẩu & đăng nhập sai (nhóm `password`, TEST-260; `AppUserManager` áp mỗi request, lỗi tiếng Việt `ViIdentityErrorDescriber`, FE đọc `GET /api/auth/password-policy` ẩn danh). Mặc định: ≥ 8 ký tự, có chữ số, có chữ thường; không bắt buộc chữ hoa / ký tự đặc biệt. Mật khẩu tạm HR cấp: dài max(10, tối thiểu), có thường + hoa + số (+ đặc biệt nếu bắt buộc) |
| Khoá / chặn | Đăng nhập: `LoginThrottle` — N lần sai / M phút (cấu hình `password`: `maxFailures` 3–20, `blockMinutes` 1–1440; mặc định 5 / 15) **theo tài khoản + IP** (chỉ IP đó bị chặn), 30 lần / giờ / tài khoản từ mọi IP; **không** khoá tài khoản bằng lockout Identity. Lockout Identity (cùng N lần → M phút) còn cho: mã 2FA, mật khẩu hiện tại khi đổi mật khẩu / tắt 2FA, xác nhận tạo token |
| Rate limit (`RateLimits.Auth`) | 30 request / phút / (IP + path) cho login, forgot-password, reset-password, change-password, 2FA → 429. Cookie đăng nhập: trần chung 600 request / phút / người (`CookieRequestsPerMinute`) |
| Token link email | Mời: provider `Default` 72 giờ, mục đích `Invite` (chỉ tài khoản chưa có mật khẩu); quên mật khẩu: provider `PasswordReset1h` **1 giờ**; dùng một lần (đổi security stamp). Quên mật khẩu gửi nền (`PasswordResetMailer`), tối đa 3 email / địa chỉ / giờ |

## Cookie (`BuildingBlocks/Auth/AuthCookie.cs`)

- Scheme `Identity.Application`, tên `officehub.auth`, `HttpOnly`, `SameSite=Lax`, `Secure` theo request, hạn **trượt** theo cấu hình Bảo mật → Phiên đăng nhập (mặc định 7 ngày không hoạt động, không giới hạn tối đa — [auth-sessions.md](auth-sessions.md#thời-hạn-phiên-test-259)).
- Chưa đăng nhập / thiếu quyền → **401 / 403** (không redirect).
- **Kiểm tra security stamp ở mọi request** (`CachedSecurityStampValidator` thay `SecurityStampValidator` trong `IdentityModule.cs`; stamp + claim lấy từ cache trong RAM, xoá ngay khi ghi DB — [auth-cache.md](auth-cache.md)): khoá tài khoản, đổi vai trò, cấp lại mật khẩu tạm → cookie cũ bị từ chối ngay ở request kế tiếp. Bỏ kiểm tra hoặc cache mà không xoá khi đổi stamp sẽ mở lại lỗ hổng "khoá chưa có hiệu lực".
- Claim thêm (`AppClaimsFactory`): `full_name`; `must_change_password = "true"` khi đang dùng mật khẩu tạm; `must_setup_2fa = "true"` khi admin / hr chưa bật 2FA.
- OfficeHub.Realtime đọc cùng cookie ([office.md](office.md)); claim `must_change_password` / `must_setup_2fa` làm hub từ chối kết nối.

## Token truy cập cho AI

`/api/auth/access-tokens` (tạo / liệt kê / thu hồi) và scheme Bearer `AccessToken` (scheme mặc định là policy `OfficeHub`: Bearer `ohk_…` → token, còn lại cookie) → [mcp.md](mcp.md).

## Chi tiết

| Phần | File |
| --- | --- |
| Mật khẩu tạm / lời mời / quên mật khẩu, hợp đồng `IAccountService`, seed admin đầu tiên | [auth-account.md](auth-account.md) |
| Component, route và hook của `frontend/src/features/auth/` | [auth-ui.md](auth-ui.md) |
