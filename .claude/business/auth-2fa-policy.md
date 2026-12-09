# 2FA: ai bắt buộc, đặt lại, giao diện

> Phần của [auth-2fa.md](auth-2fa.md) — chính sách bắt buộc 2FA (`TwoFactorPolicy`), HR đặt lại, lịch sử sửa và UI.

## Ai bắt buộc (`TwoFactorPolicy`, TEST-258)

- **Admin / HR luôn bắt buộc** (kể cả tài khoản bot có vai trò đó). Nhóm cấu hình `two_factor` (`settings.system_settings`, chỉ admin, `PUT /api/system/settings/two_factor` `{ values: { scope } }`) mở rộng: `admin_hr` (mặc định, chưa lưu = giá trị này) · `managers` (+ vai trò manager) · `all` (mọi tài khoản người thật). **Bot** (`users.IsBot`) không bị phạm vi mở rộng bắt.
- Đọc qua `RuntimeConfig.TwoFactor` (cache 30 giây, lưu trên trang xoá cache ngay). Claim `must_setup_2fa` tính lại ở **mọi request** từ ảnh chụp `AuthCache` (`UserAuthSnapshot.ToIdentity(…, TwoFactorSettings)`) → đổi phạm vi có hiệu lực ở request kế tiếp, không cần đăng xuất. Token AI / OAuth `/token` / `/2fa/status` / `/2fa/disable` / `MeResponse.mustSetupTwoFactor` cùng một hàm.

- `AppClaimsFactory` thêm claim `must_setup_2fa = "true"` khi tài khoản bắt buộc mà `TwoFactorEnabled = false`. Security stamp kiểm mọi request → claim tính lại mỗi request; được cấp vai trò hr / admin → stamp đổi → đăng nhập lại là bị buộc ngay.
- `MeResponse` có `twoFactorEnabled`, `mustSetupTwoFactor`. Vẫn **đăng nhập được** (như `mustChangePassword`), FE `requireAuth` chuyển sang `/setup-2fa`.
- **BE chặn** (`app.UseTwoFactorEnrollmentGate()` ngay sau `UseAuthentication` trong `OfficeHub.Api/Program.cs`): phiên có claim gọi `/api/*` → **403 `title: "2fa_setup_required"`**, `"Cần bật xác thực 2 lớp trước khi tiếp tục (bắt buộc với tài khoản của bạn)"`. Miễn (khớp chính xác path): `/api/auth/me`, `logout`, `login`, `login/2fa`, `change-password`, `forgot-password`, `reset-password`, `password-policy`, `2fa/status`, `2fa/setup`, `2fa/enable`, cùng `/api/branding`, `/api/branding/logo` (mảng `Exempt` trong `TwoFactorGate.cs`).
- Realtime: `OfficeRoomHub` từ chối kết nối khi cookie có `must_setup_2fa` (giống `must_change_password`).
- **Token AI** (quyết định 2026-11-07): tài khoản bắt buộc chưa bật 2FA → `AccessTokenHandler` từ chối **mọi** token `ohk_…` của người đó (kể cả token cũ) → 401 `TwoFactorPolicy.TokenBlockedMessage`; OAuth `/token` (đổi mã / refresh) → `invalid_grant` cùng câu. Tạo token mới bị cổng 403. Bật 2FA xong → token cũ hoạt động lại. Người không thuộc phạm vi bắt buộc không bật 2FA vẫn dùng token bình thường.
- Đã bật thì tài khoản bắt buộc **không tự tắt** được (409 `CannotDisableMessage`); đổi điện thoại = nhờ admin / HR khác đặt lại.

## HR đặt lại 2FA (mất điện thoại)

`POST /api/org/employees/{id}/account/reset-2fa` (policy HR) → `IAccountService.ResetTwoFactorAsync`: tắt 2FA, xoá khoá + mã dự phòng, mở khoá đăng nhập, đổi security stamp (mọi phiên bị đăng xuất). Chi tiết + bảo vệ admin: [organization-accounts.md](organization-accounts.md). Người bị đặt lại nhận thông báo `account_security` (chuông + email qua hàng đợi, link `/profile`).

## Lịch sử sửa

`AppUser` là `[Audited]` → bật / tắt / đặt lại ghi trường `TwoFactorEnabled` (`Xác thực 2 lớp`). Khoá và mã dự phòng nằm ở `user_tokens` (không audit) → **không bao giờ** vào nhật ký.

## UI (`frontend/src/features/auth/`)

| Component | Ở đâu | Ghi chú |
| --- | --- | --- |
| `TwoFactorLoginStep` | `/login` bước 2 (khi 403 `2fa_required`) | input `#totp-code` / `#recovery-code`, nút "Dùng mã dự phòng", "← Đăng nhập lại" |
| `TwoFactorSetupPage` | `/setup-2fa` (`requireTwoFactorSetup`: cần phiên, mật khẩu tạm → đổi trước) | QR (`qrcode.react`), khoá nhập tay + sao chép, `#totp-code`, "Tạo mã QR mới" (`reset`), bắt buộc → nút "Đăng xuất", tự nguyện → "Huỷ" |
| `RecoveryCodesPanel` | sau khi bật / tạo lại | 10 mã, sao chép, tải `.txt`; phải tick "Tôi đã lưu mã dự phòng" mới "Tiếp tục" |
| `TwoFactorCard` | `/profile` | trạng thái, số mã dự phòng còn lại, bật (→ `/setup-2fa?returnUrl=/profile`), tạo lại mã, tắt (ẩn khi `required`) |

- `App.tsx`: query / mutation nhận 403 `2fa_setup_required` → làm mới `me` + chuyển `/setup-2fa?returnUrl=…` (không toast).
- HR: menu "Đặt lại 2FA" ở bảng nhân viên (chỉ khi `account.twoFactorEnabled`, không với chính mình, HR không thấy với tài khoản admin) + `AlertDialog` xác nhận; cột Tài khoản ghi "· 2FA".
- E2E: `scripts/dev/twofa-e2e.ts` (TOTP bằng `scripts/dev/totp.ts`) — [../e2e.md](../architecture/e2e.md).
