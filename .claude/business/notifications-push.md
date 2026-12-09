# Thông báo: push FCM

> Phần của [notifications.md](notifications.md) — kênh push FCM (đăng ký token, gửi lô, FE service worker).

## Push (FCM)

`IPushSender.PushAsync` (project `Notification.Contracts`) — best-effort, không ghi bảng `notifications`, không bao giờ ném lỗi; tắt hoàn toàn nếu thiếu `Firebase__CredentialsPath` ([env.md](../architecture/env.md)). `Notifier.NotifyAsync` tự gọi sau khi lưu chuông/email, nên **mọi** category hiện có (phê duyệt, nghỉ phép, tài sản, hợp đồng, 2FA, Bảng tin…) tự có push — không cần sửa module gọi `INotifier`. Chat gọi `IPushSender` trực tiếp (không qua `INotifier`, vì chủ động không tạo chuông/email — [chat.md](chat.md)).

Bảng `push_tokens` (migration `AddPushTokens`): `UserId`, `Token` (duy nhất), `CreatedAt`, `LastSeenAt`. Đăng ký / huỷ: `PUT` / `DELETE /api/notifications/push-tokens` `{ token }` (DELETE chỉ xoá token của chính tài khoản; PUT chuyển chủ token — đăng nhập tài khoản khác trên cùng máy). Gửi theo lô ≤ 500 token/lần (`SendEachForMulticastAsync`); token bị FCM báo không tồn tại (`Unregistered` / `InvalidArgument`) → xoá luôn khỏi `push_tokens`.

FE: `frontend/src/services/firebase.ts` (`initializeApp` + `getMessaging`, cấu hình `VITE_FIREBASE_*`), service worker gộp vào `public/sw.js` (lắng `push` + `notificationclick`, không cần Firebase SDK trong SW). Công tắc "Bật thông báo đẩy" ở `/profile` + dropdown chuông gọi `Notification.requestPermission()` → `getToken()` → đăng ký token. Tab đang mở: `onMessage()` chỉ phát âm + toast (không gọi `showNotification`, tránh trùng UI). Có push đăng ký thành công → giảm chu kỳ poll chuông (xem mục UI dưới).

**Không push**: kênh Chat `Office` (toàn công ty, quá ồn); Bảng tin loại bài mới không chọn gửi email (giữ nguyên quy tắc chống spam đã chốt).
