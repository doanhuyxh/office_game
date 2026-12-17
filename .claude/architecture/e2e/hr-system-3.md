# E2E — Nhân sự, tài khoản / 2FA, hệ thống, bảo mật, hiệu năng, seed (phần 3)

> Về [mục lục e2e](../e2e.md) · dựng môi trường: [setup.md](setup.md).

| Script | Việc |
| --- | --- |
| `auth-cache-e2e.ts` | TEST-244 cache xác thực trong RAM: làm nóng cache (gọi 2 lần) rồi đổi trạng thái → request KẾ TIẾP bị chặn / thấy quyền mới — đăng nhập thiết bị B → cookie A 401, thu hồi 1 token → 401 (token khác vẫn chạy), thêm vai trò manager → token thấy ngay + cookie 401 (stamp đổi), vai trò hr chưa bật 2FA → token 401, bỏ → chạy lại, HR cấp mật khẩu tạm → cookie + token 401 + đăng nhập mật khẩu tạm 403 `password_change_required`, sai mật khẩu hiện tại 5 lần (lockout) → token 401, HR khoá → cookie + token 401, mở lại token cũ vẫn 401; số câu khi cache nóng (rỗng 0, `/auth/me` 3) — 30/30 (2026-11-26). **Chỉ DB tạm** (lệnh đầu file); dùng ~12 lần đăng nhập → chạy script đăng nhập khác (security-e2e) sau ≥ 1 phút (trần 30 / phút / IP) |
| `admin-guard-e2e.ts` (+ `totp.ts`) | TEST-312 HR không tự gán chức vụ có quyền tài chính / quản lý cột việc (sửa hồ sơ + hàng loạt → 400 `positionId`, cả nhóm không đổi; gán người khác / admin / giữ chức vụ cũ được) · TEST-313 không tự cho mình nghỉ việc, HR không cho admin nghỉ (một người / hàng loạt → 403, cả nhóm không đổi), không đánh dấu bot cho admin; admin vẫn làm được — 19/19 (2026-12-17). "Còn ≥ 1 admin" chỉ có unit test. **Chỉ DB tạm** (lệnh đầu file) |
