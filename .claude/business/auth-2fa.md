# Xác thực 2 lớp (TOTP)

> Nguồn sự thật là code: `Identity/Features/Auth/TwoFactorEndpoints.cs`, `Identity/Domain/TwoFactorRules.cs`, `BuildingBlocks/Auth/TwoFactorGate.cs`, `frontend/src/features/auth/`. Về [auth.md](auth.md) · [README.md](README.md).

Chủ dự án chốt 2026-11-07: **ứng dụng TOTP** (Google / Microsoft Authenticator…), **bắt buộc với admin / HR**, tuỳ chọn với người khác — admin mở rộng phạm vi bắt buộc ở Hệ thống → Cấu hình → Bảo mật → Xác thực 2 lớp (TEST-258, xem dưới). Dùng sẵn `AuthenticatorTokenProvider` + mã dự phòng của ASP.NET Identity (RFC 6238, SHA-1, 30 giây, 6 số, chấp nhận lệch ±2 bước). Khoá + mã dự phòng lưu ở `identity.user_tokens` (`LoginProvider = "[AspNetUserStore]"`, `AuthenticatorKey` / `RecoveryCodes`) — **không có migration**; cờ là `users.TwoFactorEnabled`.

## Endpoint (đăng nhập, cookie; token AI bị chặn vì không có trong danh sách route AI)

| Method | Path | Kết quả |
| --- | --- | --- |
| GET | `/api/auth/2fa/status` | `{ enabled, required, recoveryCodesLeft }` (`required` = bắt buộc theo `TwoFactorPolicy`) |
| POST | `/api/auth/2fa/setup` | `{ reset=false }` → `{ sharedKey, authenticatorUri }`. Chưa có khoá chờ (hoặc `reset`) → tạo khoá mới (đổi security stamp → cấp lại cookie phiên hiện tại); có rồi → trả lại khoá đó (mở trang 2 lần không đổi mã QR). Đã bật → 409 |
| POST | `/api/auth/2fa/enable` | `{ code }` → `{ recoveryCodes[10] }` **một lần**; mã sai → 400 key `code`; đã bật → 409; chưa setup → 409 |
| POST | `/api/auth/2fa/disable` | `{ currentPassword, code }` → 204; xoá khoá + mã dự phòng. Tài khoản thuộc phạm vi 2FA bắt buộc (`TwoFactorPolicy.IsRequiredFor` — admin / hr, và manager / mọi người nếu admin mở rộng, [auth-2fa-policy.md](auth-2fa-policy.md)) → **409**. Sai mật khẩu → 400 `currentPassword`, sai mã → 400 `code` |
| POST | `/api/auth/2fa/recovery-codes` | `{ code }` → 10 mã mới (mã cũ hết hiệu lực) |
| POST | `/api/auth/login/2fa` | ẩn danh: `{ code, isRecoveryCode=false, rememberMe=true }` → 200 `MeResponse` + cookie |

- `sharedKey`: base32 nhóm 4 ký tự thường; `authenticatorUri` = `otpauth://totp/{App__Name}:{email hoặc userName}?secret=…&issuer={App__Name}&digits=6`.
- Mã người dùng gõ: bỏ khoảng trắng / gạch (TOTP); mã dự phòng (`XXXXX-XXXXX`) nhận chữ thường, thiếu gạch.
- `enable` / `disable` / `recovery-codes` / `login/2fa` rate limit `RateLimits.Auth` (30 / phút / IP + path).
- **Mã sai ở `enable` / `disable` / `recovery-codes` cũng cộng số lần sai** (TEST-305, `TwoFactorEndpoints.CheckCodeAsync`) như bước 2 đăng nhập — chống dò mã bằng cookie bị lộ từ nhiều IP. Đang khoá (hoặc lần sai này làm khoá) → **423**, kể cả mã đúng; khoá không đăng xuất phiên đang mở.

## Đăng nhập 2 bước

1. `POST /auth/login` mật khẩu đúng + đã bật 2FA → **403 `title: "2fa_required"`** + cookie tạm `officehub.2fa` (scheme `Identity.TwoFactorUserId`, HttpOnly, **5 phút**, `AuthCookie.ConfigureTwoFactor`). Chưa có cookie đăng nhập.
2. `POST /auth/login/2fa`: cookie tạm hết hạn / không có → 401 `2fa_expired` (FE quay về bước mật khẩu); mã sai → 401 `2fa_invalid`; khoá → 423.

- **Mã sai (TOTP lẫn mã dự phòng) cộng vào số lần sai** chung với mật khẩu: N lần → khoá M phút (cấu hình Bảo mật → Mật khẩu, mặc định 5 / 15). Identity không đếm mã dự phòng → code tự gọi `AccessFailedAsync`. Đúng → reset bộ đếm, ghi `LastLoginAt`.
- Mã dự phòng dùng **một lần**. Đăng nhập bằng mã dự phòng vẫn cấp cookie theo `rememberMe`.
- Không có "ghi nhớ thiết bị này" (không dùng cookie `TwoFactorRememberMe`).

## Chi tiết

| Phần | File |
| --- | --- |
| Chính sách bắt buộc 2FA (`TwoFactorPolicy`), HR đặt lại, lịch sử sửa và UI | [auth-2fa-policy.md](auth-2fa-policy.md) |
