# Đăng nhập: giao diện (frontend)

> Phần của [auth.md](auth.md) — component, route và hook của `frontend/src/features/auth/`.

## UI (`frontend/src/features/auth/`)

| Component | Route | Ghi chú |
| --- | --- | --- |
| `LoginForm` | `/login` | input `#login`, `#password`; link "Quên mật khẩu?"; 403 `2fa_required` → bước mã (`TwoFactorLoginStep`); sau đăng nhập → `/change-password` nếu `mustChangePassword`, `/setup-2fa` nếu `mustSetupTwoFactor`, ngược lại `safeReturnPath(returnUrl)` hoặc `/` |
| `ChangePasswordForm` | `/change-password` | kiểm tra "nhập lại" khớp ở client; lỗi server hiện `ApiError.messages` |
| `ForgotPasswordForm` | `/forgot-password` | luôn hiện "Nếu email … có tài khoản…" khi thành công |
| `SetPasswordForm` (`AcceptInviteForm`, `ResetPasswordForm`) | `/accept-invite`, `/reset-password` | đọc `uid`, `token` từ query |

## Thiết bị đăng nhập (TEST-357)

- `SessionsCard` nằm ở Hồ sơ cá nhân (`/profile`), cạnh thẻ Xác thực 2 lớp; không có trang riêng. API: [auth-devices.md](auth-devices.md), query key `authKeys.sessions` (không bắt đầu bằng `auth` để đăng xuất xoá được cache).
- Đăng xuất phiên khác: `confirmDialog`; `confirmRequired` (hoặc BE trả `errors.confirm`) → hộp có ô "Mật khẩu hoặc mã 2FA". 404 → báo phiên đã kết thúc, tải lại danh sách.
- Thông báo "Phiên đăng nhập đã kết thúc" ở `/login`: cờ `signedInMarker` (localStorage) đặt khi `me` / đăng nhập thành công, xoá khi tự đăng xuất; còn cờ mà tới màn đăng nhập = phiên bị đóng. BE không trả lý do 401 nên một thông báo chung cho bị đá, hết hạn, đổi mật khẩu nơi khác…

- TEST-358: `?section=sessions` (từ thông báo đăng nhập thiết bị mới) cuộn tới `SessionsCard`. HR đăng xuất mọi thiết bị ở menu ⋯ của nhân viên (`features/employees`).

Hook: `useMe`, `meQuery`, `useLogin`, `useChangePassword`, `useForgotPassword`, `useResetPassword`, `useLogout`; tiện ích `hasRole(me, ...roles)` (`features/auth/index.ts`). Guard: `routes/guards.ts`. 2FA (`TwoFactorSetupPage`, `TwoFactorCard`…): [auth-2fa.md](auth-2fa.md).
