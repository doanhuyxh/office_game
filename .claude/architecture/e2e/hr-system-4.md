# E2E — nhân sự, tài khoản, hệ thống (phần 4)

> Về [mục lục e2e](../e2e.md) · dựng môi trường: [setup.md](setup.md).

| Script | Việc |
| --- | --- |
| `new-sign-in-e2e.ts` (+ `cdp.ts`, `totp.ts`) | TEST-358 thông báo đăng nhập thiết bị mới + HR đăng xuất mọi thiết bị (**chỉ DB tạm** + Mailpit + Vite): lần đầu sau lời mời / bot không gửi, thiết bị thứ hai → chuông + email chỉ tới chính chủ, endpoint HR 403 với nhân viên / manager / token AI, mọi phiên 401, token AI còn dùng được, giao diện chuông → thẻ thiết bị, menu HR — 35/35 (2026-12-31); lệnh đầu file |
