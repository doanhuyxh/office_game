---
name: add-notification-event
description: Thêm / xoá một sự kiện thông báo OfficeHub (chuông, email, push, webhook AI, Telegram) — hằng NotificationCategories, NotifyAsync ở nơi phát, NotificationCatalog + CategoryTargets, điều hướng target ở FE, notifications-catalog.md. Dùng khi tính năng cần báo cho ai đó; NotificationCatalogTests fail nếu lệch.
argument-hint: "[nhóm.tên_sự_kiện] [ai nhận, khi nào] — vd: projects.task_due Người làm khi việc tới hạn"
---

Sự kiện: $ARGUMENTS

Nghiệp vụ: [notifications.md](../../business/notifications.md) · danh mục: [notifications-catalog.md](../../business/notifications-catalog.md) · target: [notifications-target.md](../../business/notifications-target.md) · Telegram: [notifications-telegram.md](../../business/notifications-telegram.md).

## 1. Chốt trước

- Ai nhận (theo tài khoản `UserId`), khi nào, có lặp lại không (chống spam: gộp / chỉ gửi một lần).
- Kênh: chuông + push + webhook luôn đi cùng `Category`; email `None` / `Optional` / `Conditional` (cần ghi chú) / `Always` (chỉ bảo mật); Telegram (đánh thức bot) chỉ khi bot cần phản ứng.
- Bấm thông báo mở đâu: loại `target` (`NotificationTargetTypes`) + id.
- Dùng lại category có sẵn được không (một category tách nhiều sự kiện)? Ưu tiên dùng lại.

## 2. Back-end

1. Category mới → hằng trong `NotificationCategories` (`backend/src/Modules/Notification/OfficeHub.Modules.Notification.Contracts/INotifier.cs`), không comment (luật 11).
2. Nơi phát (module nghiệp vụ, qua Contracts `INotifier`): `NotifyAsync(...)` với category, tiêu đề / nội dung **tiếng Việt**, `target`, `SendEmail` khớp chế độ email. Lỗi gửi không được làm hỏng thao tác chính.
3. `NotificationCatalog` (`…/OfficeHub.Modules.Notification/Features/NotificationCatalog.cs`):
   - thêm `new("nhóm.tên", "nhóm", "Tên", "Ai nhận, khi nào.", NotificationCategories.X, EmailMode.…, "ghi chú nếu Conditional")` vào `Events`, đúng thứ tự nhóm `Groups`;
   - `CategoryTargets`: loại target được phép cho category;
   - Telegram / webhook riêng → phương thức `ITelegramWakeup` / `WebhookEvents` + khai báo trong sự kiện.
4. Xoá sự kiện → xoá cả nơi phát, hằng (nếu không còn dùng), dòng catalog.

## 3. Front-end

- Target mới → điều hướng trong `frontend/src/features/notifications/utils/target.ts` + kiểu trong `types/notification.types.ts`.
- Trang Hệ thống → Kênh thông báo tự đọc catalog, không sửa tay.

## 4. Tài liệu (cùng commit)

- [notifications-catalog.md](../../business/notifications-catalog.md): bảng sự kiện + **tổng số** ở tiêu đề "Danh sách sự kiện (N…)".
- File nghiệp vụ của module phát: ghi ai nhận / khi nào.
- Sự kiện webhook mới → [agent-team-webhook.md](../../business/agent-team-webhook.md); Telegram → notifications-telegram.md.

## 5. Kiểm

- `/verify` (BE): `NotificationCatalogTests` + test target fail nếu catalog / nơi phát / target lệch — sửa code, không sửa test.
- Có FE → `bun run build`; kiểm bấm thông báo mở đúng trang (khi người dùng cho chạy dev).
- Đổi nghiệp vụ → hỏi cập nhật SRS trong Sổ tay `TEST` (`wiki-docs`).
