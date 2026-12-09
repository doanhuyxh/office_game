# Tài sản — endpoint + giao diện + test

> Phần của [assets.md](assets.md) — endpoint `/api/assets`, front-end `features/assets` và test.

## Endpoint (`/api/assets`, đăng nhập; ghi = HR)

| Method | Path | Ghi chú |
| --- | --- | --- |
| GET/POST/PUT | `/categories` | HR ghi |
| GET | `/devices?search=&categoryId=&status=&holderId=&page=&pageSize=` | HR; phân trang theo quy ước; tìm theo mã, tên, serial, tên người giữ |
| POST/PUT/DELETE | `/devices`, `/devices/{id}` | |
| GET | `/devices/{id}` | chi tiết + lịch sử giao nhận |
| POST | `/devices/{id}/assign` `{ employeeId, note? }` · `/return` `{ note? }` · `/status` `{ status, reason? }` | |
| GET/POST/PUT | `/services`, `/services/{id}` · POST `/services/{id}/cancel` | |
| GET/POST | `/services/{id}/seats` `{ employeeId, accountLogin, role?, note? }` · POST `/seats/{id}/revoke` | |
| GET | `/employees/{id}/holdings` | `{ devices, seats, socials }`; HR, quản lý của người đó, chính chủ |
| GET | `/my` | tài sản của chính mình |
| GET | `/overview` | HR: đếm theo trạng thái, tổng giá mua, sắp hết hạn, ghế chưa dùng, người nghỉ còn giữ |

## Front-end (`features/assets`, route `/assets`, mọi vai trò)

- Không tiêu đề trang; nút hành động trên hàng tab (`PageToolbar`).
- HR: tab **Tổng quan** (đầu tiên, mở mặc định), **Thiết bị** (bảng + sheet chi tiết: cấp, thu hồi, đổi trạng thái, lịch sử), **Dịch vụ** (ghế theo dịch vụ), **Danh mục**. Người khác: chỉ **Của tôi**. Có thêm tab **Rà soát** và **Kiểm kê** ([assets-review.md](assets-review.md)); quản lý thấy thêm khung "Việc cần rà soát" ở tab Của tôi.
- Export `EmployeeHoldings` qua `@/features/assets` để hiện trong chi tiết nhân viên; `ResignDialog` cảnh báo "còn giữ N thiết bị, M ghế" (không chặn nghỉ việc).
- Hộp thoại nhân viên nạp lười `EmployeeHoldings` (tránh vòng import employees ↔ assets). Menu "Tài sản" (nhóm Công việc, sau Tài liệu).

## Test

`tests/OfficeHub.Modules.Assets.Tests/AssetRulesTests.cs` (35: mã, cấp, đổi trạng thái, hết ghế, hạn nhắc, chi phí/tháng) · `ModuleBoundaryTests` (Assets chỉ dùng `Organization/Notification/Identity.Contracts`). **Cho module khác** (TEST-221): project `OfficeHub.Modules.Assets.Contracts` — `IServiceRenewals.ActiveRenewalsAsync` (dịch vụ Active, chu kỳ ≠ None, `Cost` > 0, có `RenewalDate` — `AssetRules.HasRenewalCost`), CÓ SỐ TIỀN: chỉ gọi sau khi kiểm tra quyền Xem tài chính, không ra kênh AI; Finance dùng cho [finance-forecast.md](finance-forecast.md) · `scripts/dev/assets-e2e.ts a|b` trên DB tạm: 97 + 2 kiểm tra đạt 2026-11-08 ([e2e.md](../architecture/e2e.md)).
