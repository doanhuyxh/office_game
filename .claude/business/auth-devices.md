# Phiên theo thiết bị (TEST-356)

> Đăng nhập nhiều thiết bị (chốt 2026-12-31, thay "mỗi lúc 1 thiết bị" 2026-11-08). Về [auth.md](auth.md) · huỷ phiên / token [auth-sessions.md](auth-sessions.md) · cache [auth-cache.md](auth-cache.md).

## Mô hình

- Mỗi lần đăng nhập (mật khẩu; bật 2FA → **sau bước 2**) tạo một dòng `identity.user_sessions`. Đăng nhập **không đổi security stamp**, thiết bị khác vẫn dùng.
- Mã phiên nằm trong `AuthenticationProperties.Items[".officehub.sid"]` của cookie (giữ qua `RefreshSignInAsync`); `CachedSecurityStampValidator` đưa thành claim `sid` (`ClaimNames.SessionId`).
- Đăng nhập lại trên trình duyệt đang có phiên → phiên cũ kết thúc (`Replaced`), không cộng dồn. Mã phiên cũ phải đọc **trước** `PasswordSignInAsync` (ASP.NET Identity thay `HttpContext.User` khi đăng nhập).
- Cookie có mã phiên nhưng không có dòng, dòng đã thu hồi hoặc của người khác → 401. `OnSigningIn` gán mã ngẫu nhiên (không có dòng) cho cookie chưa có mã → cookie trung gian do `PasswordSignInAsync` / 2FA cấp không dùng được.
- **Cookie cấp trước TEST-356** (không có mã): tạo phiên ở lần gặp đầu, mã = băm (user, security stamp, lúc đăng nhập) → request song song ra một phiên, bản sao đã thu hồi không sống lại. Không đăng xuất hàng loạt khi triển khai.

## Giới hạn và thời hạn

- `session.maxDevices` 1–20, mặc định 5 (Cấu hình → Bảo mật → Phiên đăng nhập). Đăng nhập vượt → thu hồi phiên **lâu không hoạt động nhất** (`DeviceLimit`), không chặn đăng nhập. Hạ giới hạn chỉ áp ở lần đăng nhập kế tiếp.
- Ghi phiên mới + cắt phiên vượt giới hạn chạy trong một transaction, khoá `pg_advisory_xact_lock` theo user: hai đăng nhập cùng lúc xếp hàng, không thu hồi chéo phiên của nhau. Commit xong mới xoá cache phiên lần nữa.
- "Hoạt động gần nhất" ghi tối đa 1 lần / 5 phút / phiên. Request không có `User-Agent` (Realtime hỏi Api) không ghi đè IP / thiết bị.
- Hết hạn theo `idleHours` (cộng 5 phút trễ ghi) / `maxDays` → `Expired`. Cookie quá hạn (có thể là bản sao cũ) không tự kết thúc phiên còn đang dùng.
- `SessionCleaner` chạy mỗi giờ: đánh dấu phiên quá hạn, **xoá dòng đã kết thúc quá 90 ngày** (dài hơn `idleHours` tối đa 30 ngày).

## API (cookie, chỉ của chính mình, rate limit `Auth`, token AI 403)

| Method + path | Body | Kết quả |
| --- | --- | --- |
| `GET /api/auth/sessions` | | `{ confirmRequired, maxDevices, sessions: [{ id, browser, os, userAgent, ip, signedInAt, lastSeenAt, current }] }`, phiên hiện tại đứng đầu |
| `DELETE /api/auth/sessions/{id}` | `{ confirm? }` | 204 · 404 (không có / của người khác / đã kết thúc) · 409 (phiên hiện tại → dùng Đăng xuất) · 400 `errors.confirm` |
| `POST /api/auth/sessions/revoke-others` | `{ confirm? }` | 200 `{ revoked }` · 400 `errors.confirm` |

- `confirm` = mật khẩu hiện tại hoặc mã 2FA, bỏ qua khi **phiên hiện tại** đăng nhập ≤ 10 phút (`ReauthRules.IsRecentLogin`, áp cả tạo token AI). Thiếu / sai → 400 + `AccessFailedAsync`.
- Audit (`audit.changes`, entity `UserSession`): thu hồi bởi người dùng và do vượt giới hạn — ai, phiên nào, `FromSessionId`, lý do.

## Báo đăng nhập thiết bị mới (TEST-358)

- Sự kiện `people.new_device_sign_in`: chuông + email (luôn gửi, không tắt được) cho **chính chủ**: thiết bị, IP, giờ VN; bấm → `/profile?section=sessions` (thẻ Thiết bị đăng nhập).
- Gửi khi đăng nhập (mật khẩu / sau bước 2FA) và: còn **phiên khác đang hoạt động**, hoặc **thiết bị chưa từng thấy** (`SessionRules.ShouldAlertNewSignIn`).
- "Thiết bị" = tên trình duyệt **bỏ số phiên bản** + hệ điều hành, so với mọi phiên còn lưu của tài khoản (kể cả đã đóng, giữ 90 ngày); phiên bị chính chủ đăng xuất không tính là đã thấy.
- Không gửi: lần đăng nhập đầu tiên (`LastLoginAt` trống, gồm sau lời mời / mật khẩu tạm), tài khoản bot, cookie cũ được tạo phiên bù. Lỗi gửi không làm hỏng đăng nhập.

## HR đăng xuất mọi thiết bị (TEST-358)

`POST /api/org/employees/{id}/account/sign-out-all` (`AuthPolicies.Hr`, token AI 403) → 204 · 404 (không có nhân viên / tài khoản) · 403 (chính mình; HR không phải admin với tài khoản admin). Đổi security stamp + đóng mọi phiên (`HrRevoked`), **không** thu hồi token AI. Không trả danh sách thiết bị / IP; audit `AppUser` chỉ ghi ai làm. FE: menu ⋯ của nhân viên.

## Kiểm tra

E2E TEST-358: `scripts/dev/new-sign-in-e2e.ts`. `tests/OfficeHub.Modules.Identity.Tests/AuthCacheTests.cs`; e2e `scripts/dev/session-e2e.ts` (cả cookie cấp trước khi nâng cấp).
