# Đăng nhập: giao diện (frontend)

> Phần của [auth.md](auth.md) — component, route và hook của `frontend/src/features/auth/`.

## UI (`frontend/src/features/auth/`)

| Component | Route | Ghi chú |
| --- | --- | --- |
| `LoginForm` | `/login` | input `#login`, `#password`; link "Quên mật khẩu?"; 403 `2fa_required` → bước mã (`TwoFactorLoginStep`); sau đăng nhập → `/change-password` nếu `mustChangePassword`, `/setup-2fa` nếu `mustSetupTwoFactor`, ngược lại `safeReturnPath(returnUrl)` hoặc `/` |
| `ChangePasswordForm` | `/change-password` | kiểm tra "nhập lại" khớp ở client; lỗi server hiện `ApiError.messages` |
| `ForgotPasswordForm` | `/forgot-password` | luôn hiện "Nếu email … có tài khoản…" khi thành công |
| `SetPasswordForm` (`AcceptInviteForm`, `ResetPasswordForm`) | `/accept-invite`, `/reset-password` | đọc `uid`, `token` từ query |

Hook: `useMe`, `meQuery`, `useLogin`, `useChangePassword`, `useForgotPassword`, `useResetPassword`, `useLogout`; tiện ích `hasRole(me, ...roles)` (`features/auth/index.ts`). Guard: `routes/guards.ts`. 2FA (`TwoFactorSetupPage`, `TwoFactorCard`…): [auth-2fa.md](auth-2fa.md).
