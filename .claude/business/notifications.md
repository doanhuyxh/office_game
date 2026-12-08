# Thông báo (module Notification)

> Nguồn sự thật là code (`backend/src/Modules/Notification/`, `backend/src/Modules/Approval/.../Infrastructure/ApprovalNotifications.cs`, `frontend/src/features/notifications/`); nếu code khác tài liệu, tin code và sửa tài liệu. Về [README.md](README.md).

Ba kênh: **chuông trong app** + **email** (chốt 2026-11-05) + **push FCM** (chốt 2026-11-08, Firebase Cloud Messaging). Module khác gửi qua `INotifier.NotifyAsync(NotificationRequest)` (project `Notification.Contracts`) với **Id tài khoản** nhận (admin không có hồ sơ nhân viên vẫn nhận được). Schema `notifications`: [database.md](../architecture/database.md).

> Kênh Telegram đánh thức agent (giao việc cho bot): [notifications-telegram.md](notifications-telegram.md).
>
> **Đối tượng thông báo `target` (TEST-237, TEST-238)**: nơi gửi truyền `NotificationTarget` (type / id / params, bắt buộc), không tự ghép URL; không lưu / trả `link` — URL nút email dựng lúc gửi bằng `NotificationLinkBuilder` — [notifications-target.md](notifications-target.md).
>
> **Danh sách kênh (TEST-43):** `GET /api/system/notification-channels` (chỉ admin, ngoài allowlist token AI) → trang Hệ thống → tab **Kênh thông báo**. Mỗi kênh là một `INotificationChannel` trong `Features/ChannelEndpoints.cs`, đăng ký ở `NotificationModule` (thêm kênh = thêm class + một dòng đăng ký, FE tự hiện): chuông, email (SMTP), push FCM, webhook AI, Telegram. Trả: đã cấu hình / bật, nguồn (`builtin` / `db` / `env` / `user` / `none`), `configGroup` (FE dẫn sang đúng mục ở tab Cấu hình, `?section=` — TEST-234), `health` (`off` / `ok` / `error` = lỗi gần nhất mới hơn lần thành công, trong 24 giờ, **sau** lần lưu cấu hình gần nhất), sự kiện dùng kênh (chip "Dùng cho" lấy từ danh mục sự kiện — [notifications-catalog.md](notifications-catalog.md), TEST-59), lần gửi thành công / lỗi gần nhất (email: bảng `notifications`; webhook / Telegram: bảng hàng đợi; push: chỉ RAM từ lúc Api khởi động — `statsSince`). Không trả giá trị bí mật.

## Gửi (`Infrastructure/Notifier.cs`)

Mỗi tài khoản nhận một dòng `notifications` (bỏ trùng, bỏ tài khoản đã khoá). Email lấy từ `IAccountService.GetManyAsync` (email + `FullName` của tài khoản):

| `EmailStatus` | Khi |
| --- | --- |
| `None` | `SendEmail = false` (thông báo phụ, chỉ app), tài khoản không có email, hoặc người nhận **đã tắt email** (`EmailPolicy.ShouldEmail`; riêng `account_security` vẫn gửi) |
| `Skipped` | Tên miền dành riêng (`EmailPolicy.IsDeliverable`): `.test`, `.example`, `.invalid`, `.localhost`, `.local`, `example.com/net/org` — vd tài khoản thử `@officehub.test`, admin seed `admin@example.com`. Không bao giờ gửi (tránh thư dội lại) |
| `Pending` → `Sent` / `Failed` | Còn lại: worker gửi |

## Email (`Infrastructure/EmailDispatcher.cs`)

`BackgroundService` trong host Api: mỗi **5 giây** lấy ≤ 20 dòng `Pending` có `EmailNextAttemptAt ≤ now`, gửi qua `IEmailSender` (SMTP của `.env`, timeout 15 s), lưu **từng thư**. Lỗi → thử lại sau 1 / 5 / 15 / 60 phút; tới `EmailPolicy.MaxAttempts = 5` → `Failed` (`EmailError` giữ lỗi cuối). Hàng đợi nằm trong DB → khởi động lại không mất thư. Giả định **một** instance Api (VPS đơn); chạy nhiều instance sẽ gửi trùng. Nội dung: tiêu đề, nội dung, nút "Mở OfficeHub" → `App__BaseUrl + Link` (HTML-encode mọi chuỗi).

## Sự kiện phê duyệt (`ApprovalNotifications`, gọi **sau** khi lưu đơn, không bao giờ ném lỗi)

| Khi | Ai nhận | Kênh | `Category` |
| --- | --- | --- | --- |
| Gửi đơn (`SubmitAsync`) | Người duyệt bước đầu | email + app | `approval_requested` |
| Duyệt bước trung gian | Người duyệt bước kế | email + app | `approval_requested` |
| ″ | Người gửi ("X đã duyệt", chờ bước tiếp) | chỉ app | `approval_approved` |
| Duyệt bước cuối | Người gửi (+ ghi chú nếu có) | email + app | `approval_approved` |
| Từ chối | Người gửi (+ lý do) | email + app | `approval_rejected` |
| Người gửi huỷ | Người đang phải duyệt (tính **trước** khi huỷ) | chỉ app | `approval_cancelled` |
| Tạo / thu hồi uỷ quyền duyệt | Người được uỷ quyền (email + app); người uỷ quyền khi HR làm thay (chỉ app) | | `approval_delegation` |

Người duyệt: bước `Manager` → tài khoản của quản lý (`EmployeeRef.UserId`) **+ người được quản lý đó uỷ quyền hôm nay** ([approval-delegation.md](approval-delegation.md)); duyệt thay → tên người quyết định ghi `"X (duyệt thay Y)"`; bước `Hr` → mọi tài khoản vai trò `hr` đang hoạt động (`IAccountService.ListByRoleAsync`), **không có HR thì gửi admin**. Luôn bỏ chính người gửi. `Link` luôn là `/approvals`. Áp dụng cho mọi loại đơn (nghỉ phép, giải trình, tăng ca) — thêm loại đơn mới tự có thông báo.

## Endpoint (`/api/notifications`, đăng nhập, chỉ thấy của chính mình)

| Method | Path | Kết quả |
| --- | --- | --- |
| GET | `/?take=20` (1–100) | Chuông: `{ unreadCount, items: [{ id, category, title, body, target: { type, id, params }, createdAt, read }] }` mới nhất trước |
| GET | `/?page=&pageSize=&unread=true` | Trang `/notifications`: `NotificationPage` = `PagedResult` + `unreadCount` (tổng chưa đọc, không theo bộ lọc); `unread=true` chỉ lấy chưa đọc |
| GET | `/unread-count` | `{ count }` |
| POST | `/{id}/read` | 204; thông báo của người khác → **404** |
| POST | `/read-all` | 204 |
| GET / PUT | `/preferences` | `{ emailEnabled }` — tuỳ chọn email của chính mình (bảng `preferences`, chưa có dòng = bật). Chỉ áp cho thông báo tạo sau đó |

## Chi tiết

| Phần | File |
| --- | --- |
| Kênh push FCM (đăng ký token, gửi lô, FE service worker) | [notifications-push.md](notifications-push.md) |
| UI chuông / trang `/notifications`, âm thanh, email / push ở `/profile`, danh sách thông báo của module khác | [notifications-ui.md](notifications-ui.md) |
