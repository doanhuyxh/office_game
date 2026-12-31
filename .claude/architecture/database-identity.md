# Cơ sở dữ liệu: identity

> Phần của [database.md](database.md) — schema `identity` (tài khoản, token AI, OAuth, tuỳ chọn theo tài khoản).

## Schema `identity` — `OfficeIdentityDbContext` (migration `InitialIdentity`, `AccessTokens`, `OAuth`, `UserAvatars`, `UserIsBot`, `AttemptCounters`, `PasswordResetRequests`, `UserTelegramBot`, `DropUserTelegramBot`, `OAuthGrantDevice`, `UserPreferences`, `AddUserDisplayPreference`)

`UserTelegramBot` (TEST-42) thêm `users.TelegramBot`; `DropUserTelegramBot` (TEST-48) xoá cột + index `ux_users_telegram_bot` (agent nhận việc theo `employee_code`) — [business/notifications-telegram.md](../business/notifications-telegram.md).

Bảng ASP.NET Identity đổi tên: `users`, `roles`, `user_roles`, `user_claims`, `user_logins`, `user_tokens`, `role_claims`. 2FA dùng sẵn `users.TwoFactorEnabled` + `user_tokens` (`[AspNetUserStore]` / `AuthenticatorKey`, `RecoveryCodes`) — không thêm bảng ([business/auth-2fa.md](../business/auth-2fa.md)).

`access_tokens` (token AI, [business/mcp.md](../business/mcp.md)): `UserId` (FK `users`, cascade, `ix_access_tokens_user`), `Name` ≤100, `TokenHash` SHA-256 hex (unique `ux_access_tokens_hash`), `Prefix` ≤20, `CreatedAt`, `ExpiresAt`, `LastUsedAt?`, `RevokedAt?` (thu hồi = đặt giá trị, không xoá dòng), `GrantId?` (FK `oauth_grants`, cascade — access token OAuth 1 giờ, xoá khi hết hạn lúc refresh).

OAuth: `oauth_clients`, `oauth_codes`, `oauth_grants` (FK `users`/client, cascade; secret chỉ SHA-256) — [mcp-oauth.md](../business/mcp-oauth.md); IP + UA thiết bị: [ai-device.md](../business/ai-device.md).

`users` (`AppUser : IdentityUser<Guid>`) thêm: `FullName` (≤200), `MustChangePassword`, `IsActive` (default true), `CreatedAt`, `LastLoginAt`, `IsBot` (default false — tài khoản bot, HR đặt; [business/office-bots.md](../business/office-bots.md)).

`attempt_counters` (TEST-27): `Key` (PK, ≤300 — `s|{userId}|{ip}`, `a|{userId}`, `forgot|{email}`), `Count`, `Until` (index `ix_attempt_counters_until`). Bộ đếm cửa sổ cố định cho `LoginThrottle` + hạn mức email quên mật khẩu; tăng bằng `INSERT … ON CONFLICT DO UPDATE … RETURNING`, dòng hết hạn dọn dần (~0,5 % lần ghi).

`password_reset_requests` (TEST-28): `Id`, `UserId` (FK `users`, cascade), `CreatedAt`, `Attempts`, `NextAttemptAt` (null = xong / bỏ; index), `SentAt`, `Error` (≤500). Hàng đợi email quên mật khẩu — **không lưu token** (tạo lúc gửi). Dòng xong > 1 ngày bị xoá.
`user_sessions` (TEST-356, migration `UserSessions`): `Id` (mã phiên trong cookie), `UserId` (FK `users`, cascade), `SignedInAt`, `LastSeenAt`, `Ip` ≤64, `UserAgent` ≤300, `Browser` / `Os` ≤60, `RevokedAt?`, `EndReason?` (≤30, `SessionEndReason`); index `ix_user_sessions_user` (`UserId`, `RevokedAt`), `ix_user_sessions_revoked`. Dòng đã kết thúc quá 90 ngày bị xoá ([business/auth-devices.md](../business/auth-devices.md)).
`user_avatars`: `UserId` PK (FK `users`, cascade), `Look` jsonb, `UpdatedAt` — nhân vật 3D, không dòng = mặc định ([business/office-avatar.md](../business/office-avatar.md)).
`user_preferences` (TEST-317): `UserId` PK (FK `users`, cascade), `Theme` jsonb? (`{ mode, palette, customs }` đã chuẩn hoá bởi `PreferenceRules`; dòng cũ còn `custom` được đọc thành bộ `legacy`, TEST-354), `Display` jsonb? (TEST-332, migration `AddUserDisplayPreference`: `{ toastPosition, sheetCloseOutside }`; cùng migration bỏ NOT NULL của `Theme`), `UpdatedAt` — tuỳ chọn hiển thị theo tài khoản, cột null = phần đó chưa lưu, cả hai null → xoá dòng, không dòng = dùng bản localStorage ([frontend-theme.md](frontend-theme.md)).

- `UserName` duy nhất (`UserNameIndex`). Email **không bắt buộc**; nếu có thì duy nhất: index `ux_users_email` trên `NormalizedEmail` lọc `IS NOT NULL` (`User.RequireUniqueEmail = false`).
- `PasswordHash` null = tài khoản được mời, chưa đặt mật khẩu (`InvitePending`).
- Vai trò seed: `admin`, `hr`, `manager`, `employee`.
