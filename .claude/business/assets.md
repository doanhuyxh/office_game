# Tài sản công ty — thiết bị + dịch vụ / tài khoản (module Assets)

> Nguồn sự thật là code (`backend/src/Modules/Assets/`, `frontend/src/features/assets/`); nếu code khác tài liệu, tin code và sửa tài liệu. Về [README.md](README.md). Schema: [database-workflow.md](../architecture/database-workflow-assets.md).

Tài khoản mạng xã hội (Facebook Business Manager) + đăng bài: [assets-social.md](assets-social.md).

Không nhầm với [documents.md](documents.md) ("tài sản số" = file do công việc sinh ra, **không** tính là tài sản ở module này).

## Phạm vi (chủ dự án chốt 2026-11-08)

- Chỉ tài sản **của công ty** (không BYOD). Hai nhóm: **thiết bị** (máy tính, màn hình, điện thoại, phụ kiện) và **dịch vụ / tài khoản phần mềm** (Figma, Google Workspace, Slack, GitHub…).
- **Không lưu mật khẩu** (chưa có trình quản lý mật khẩu). Chỉ ghi tên đăng nhập / email của tài khoản.
- 2026-11-09 chủ dự án mở lại: **khấu hao** đường thẳng, **biên bản giao nhận** (nhân viên bấm xác nhận trong app), **ảnh / hoá đơn** thiết bị → [assets-handover.md](assets-handover.md).
- Một giai đoạn gồm: đăng ký, cấp phát / thu hồi, thu hồi khi nghỉ việc, nhắc hạn, tổng quan, **và** rà soát quyền định kỳ + kiểm kê + xuất Excel + tool MCP (chủ dự án thêm 2026-11-08) — phần sau ở [assets-review.md](assets-review.md).

## Dữ liệu (schema `assets`, `AssetsDbContext`, migration `InitialAssets`)

Tham chiếu nhân viên bằng `EmployeeId` thuần (không FK chéo schema); tên / trạng thái lấy qua `IEmployeeDirectory`.

| Bảng | Cột chính |
| --- | --- |
| `categories` | `Code` (tiền tố mã: MT, MH, DT, PK, KH), `Name`, `SortOrder`, `IsActive`. Seed 5 loại; HR thêm / sửa |
| `devices` `[Audited]` | `Code` `TB-{loại}-{00001}` (bộ đếm theo loại, bảng `sequences`), `CategoryId`, `Name`, `Brand`, `Model`, `SerialNumber` (duy nhất khi có), `PurchaseDate`, `PurchasePrice` (VND), `WarrantyUntil`, `DepreciationMonths?` (riêng, null = theo loại), `Status`, `HolderEmployeeId`, `Note`, `DeletedAt`, `WarrantyReminded30At/7At` |
| `device_assignments` | `DeviceId`, `EmployeeId`, `AssignedAt/By`, `ReturnedAt/By`, `ReturnNote` — chỉ thêm / đóng, không xoá (lịch sử giao nhận) |
| `services` `[Audited]` | `Name`, `Vendor`, `Plan`, `Url` (chỉ `http(s)://`, TEST-22), `SeatLimit` (null = không giới hạn), `BillingCycle` (None / Monthly / Yearly), `Cost` (VND/kỳ), `RenewalDate`, `OwnerDepartmentId`, `AdminEmployeeId`, `Status` (Active / Cancelled), `RenewalReminded30At/7At` |
| `service_seats` `[Audited]` | `ServiceId`, `EmployeeId`, `AccountLogin`, `Role`, `GrantedAt/By`, `RevokedAt/By`, `Note`. Duy nhất `(ServiceId, AccountLogin)` khi chưa thu hồi |
| `offboarding_notices` | `EmployeeId` (duy nhất), `NotifiedAt` — để job chỉ báo một lần mỗi người |

`DeviceStatus`: `InStock` (trong kho) → `InUse` (đang dùng) ↔ `InStock`; `Repair` (bảo trì, về `InStock`); `Retired` (thanh lý), `Lost` (mất) — hai trạng thái cuối bắt buộc **lý do**, không quay lại.

## Quy tắc (`Domain/AssetRules.cs`, thuần, có test)

- Cấp thiết bị: chỉ khi `InStock`; nhân viên phải **còn làm** (`IsActive`). → `InUse`, mở `device_assignments`, đặt `HolderEmployeeId`.
- Thu hồi: đóng bản ghi giao nhận, → `InStock`. `Lost` khi đang `InUse` cũng đóng bản ghi. `Retired` / `Lost` không cấp được nữa; `Repair` / `Retired` khi đang `InUse` → 409 "Hãy thu hồi trước".
- Cấp ghế (cả khi `SeatLimit` null): dịch vụ `Active` và `ghế đang dùng < SeatLimit` (hết → 409 "Đã hết ghế"). Một nhân viên được nhiều tài khoản trên cùng dịch vụ. Thu hồi ghế ghi `RevokedAt`, không xoá.
- Huỷ dịch vụ (`Cancelled`): tự thu hồi mọi ghế đang dùng.
- Xoá thiết bị (mềm): chỉ khi chưa từng cấp. Còn lại dùng `Retired`.
- Hạn nhắc (đổi hạn → xoá cờ để nhắc lại): `DueReminder(hạn, hôm nay, đã nhắc 30/7)` giống [contracts-reminders.md](contracts-reminders.md) (≤7 ngày → nhắc 7 và đặt cả cờ 30; 8–30 → nhắc 30).

## Quyền

| Ai | Được |
| --- | --- |
| HR / admin (`AuthPolicies.Hr`) | Toàn bộ: danh mục, thiết bị, dịch vụ, cấp / thu hồi, tổng quan. Chỉ HR thấy giá mua / chi phí trên trang Tài sản — riêng **chi phí + ngày gia hạn dịch vụ** người có quyền Xem tài chính thấy trong dự báo dòng tiền (TEST-221) |
| Manager | Xem tài sản đang giữ của bản thân + cấp dưới (`GetSubordinateIdsAsync`), không thấy giá |
| Nhân viên | Chỉ xem tài sản đang giữ của mình (tên, mã, serial, tên đăng nhập; không giá) |

## Thông báo (`INotifier`, ghi cờ ngay sau khi gửi, không ném lỗi)

| Khi | Ai nhận | Kênh | `Category` |
| --- | --- | --- | --- |
| Cấp thiết bị / ghế | Nhân viên được cấp | chuông + email | `asset_assigned` |
| Thu hồi thiết bị / ghế | Nhân viên bị thu hồi | chỉ chuông | `asset_returned` |
| Bảo hành / gia hạn dịch vụ còn ≤ 30, ≤ 7 ngày | HR (không có → admin) + `AdminEmployeeId` của dịch vụ | chuông + email | `asset_expiring` |
| Nhân viên nghỉ việc mà còn giữ thiết bị / ghế (một lần) | HR + quản lý trực tiếp cũ nếu có | chuông + email | `asset_offboarding` |

`AssetsMaintenanceJob` (`BackgroundService` trong Api, 30 giây sau khởi động rồi **mỗi giờ**, giả định một instance Api): nhắc hạn + quét nhân viên đã nghỉ còn giữ tài sản (`IEmployeeDirectory`, so `IsActive`; Organization không gọi sang Assets nên dùng job, không dùng sự kiện). Link thông báo: `/assets`.

## Chi tiết

- [assets-api.md](assets-api.md) — endpoint `/api/assets`, front-end `features/assets` và test.
