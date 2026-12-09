# Token truy cập AI (module Identity)

> Phần của [mcp.md](mcp.md) — API token, định dạng, xác thực và danh sách route cho phép `AccessTokenAuth.IsAllowed`.

## Token truy cập (module Identity)

| Method | Path | Ghi chú |
| --- | --- | --- |
| GET | `/api/auth/access-tokens` | Token cá nhân của tôi (≤ 50, không gồm access token OAuth), `status` = `Active` / `Expired` / `Revoked` |
| POST | `/api/auth/access-tokens` | `{ name (≤100), expiresInDays ∈ 30/90/180/365 (mặc định 90), confirm (mật khẩu / mã 2FA — bỏ qua nếu vừa đăng nhập ≤ 10 phút) }` → `{ accessToken, token }`; `token` hiện **một lần**. Tối đa 10 token đang dùng / người → 409 |
| DELETE | `/api/auth/access-tokens/{id}` | Thu hồi (đặt `RevokedAt`, giữ dòng) → 204. Chủ token hoặc HR. Tự thu hồi hết khi đổi mật khẩu / khoá ([auth-sessions.md](auth-sessions.md)) |

- Token = `ohk_` + 32 byte ngẫu nhiên base64url. Lưu SHA-256 (`identity.access_tokens.TokenHash`, unique) + `Prefix` để hiển thị. Chỉ quản lý được bằng cookie web (token gọi → 403).
- Xác thực (`Infrastructure/AccessTokenHandler.cs`, scheme `AccessToken`): scheme mặc định của Api là policy `OfficeHub` → có `Authorization: Bearer ohk_…` thì dùng token, ngược lại cookie. Mỗi request kiểm lại token + user (+ grant nếu là token OAuth) qua cache trong RAM, xoá ngay khi thu hồi / khoá / đổi vai trò ([auth-cache.md](auth-cache.md)): token / grant thu hồi, hết hạn, user `IsActive=false`, đang khoá, `MustChangePassword`, admin / hr chưa bật 2FA ([auth-2fa.md](auth-2fa.md)), hoặc `AccessTokens__Enabled=false` → 401. Principal tạo bằng `AppClaimsFactory` (vai trò hiện tại) + claim `access_token_id`; `LastUsedAt` ghi tối đa 5 phút / lần.
- **Danh sách route cho phép** `AccessTokenAuth.IsAllowed` (mặc định chặn; khớp theo đoạn path): route ngoài danh sách → **403** dù token hợp lệ. Cố ý không có: `/api/contracts` (cả mẫu hợp đồng), `/api/reports` (lương / tiền), `/api/payroll`, `/api/org/profile` (hồ sơ cá nhân), `/api/auth/*` trừ `/me`, ghi của `/api/org` (nhân viên, tài khoản, vai trò — **trừ** tạo / sửa / xoá phòng ban cho HR và `PUT …/departments|positions/{id}/guide`; dự án chỉ mở `PUT /api/projects/{id}/guide` + `/description` — TEST-35, TEST-103), **ghi** ca / lịch / ngày lễ (đọc `GET /api/attendance/shifts` + `/holidays` có mở), `/api/leave/balances`, `/api/leave/adjustments`. Route có Id ở giữa (Dự án, Tài liệu) khớp **nguyên path** bằng mẫu `AllowedExact` (Guid) thay vì tiền tố — để `/api/projects/{id}/financials`, `/allocations`, `/milestones/*`, `/api/documents/assets/{id}/archive`, `/protected-file`… vẫn bị chặn (TEST-54 mở `POST /api/documents/assets/text` + `/{id}/submit`; TEST-77 mở GET đọc của `/api/sales`; TEST-78 mở GET đọc của `/api/finance`; TEST-79 đổi `GET /api/org/employees` từ tiền tố sang khớp nguyên path — chỉ danh bạ, `/me`, `/me/role`, `/{id}/summary`; `GET /{id}` (ngày sinh, ghi chú, tài khoản), `/export`, `/import-template`, `/next-code` bị chặn). Thêm endpoint mới cho AI → thêm vào đây + test `tests/OfficeHub.Mcp.Tests/AccessTokenScopeTests.cs`.
- Code module khác nhận biết request từ AI bằng `ClaimsPrincipal.IsAccessToken()` (BuildingBlocks).
