# Bot đang làm / rảnh — agent-runner và kiểm thử

> Phần của [office-bots-work.md](office-bots-work.md) — phía agent-runner (`presence.ts`) và phần kiểm thử của trạng thái đang làm / rảnh.

## agent-runner (`src/hub/presence.ts`)

- Khởi động: báo `idle` + **nhịp còn sống 2 phút** (bot rảnh vẫn hiện ở Khu nghỉ thay vì biến mất sau 5 phút).
- Bắt đầu job: `working` + `MÃ · tên việc` (gửi ngay). Thao tác của agent (`onActivity`, chỉ adapter claude có) → **nhãn thô** (`activityLabel`): Đọc code / Sửa code / Chạy kiểm thử / Build / kiểm tra / Thao tác git / Chạy lệnh / Tìm trong code / Suy nghĩ / Lên kế hoạch / Cập nhật OfficeHub — **không gửi lệnh bash, đường dẫn file, lời agent** (cả công ty thấy bong bóng). Gộp tối đa 1 lần / 10 giây. Hết job (`finally`) → `idle` ngay.
- **Job việc hỏng** (TEST-121) → `{ state: "error", task: "MÃ · tên", error, taskId, projectId }` gửi ngay; `error` là loại ngắn (≤ 40 ký tự, `PRESENCE_ERROR_MAX`), không gửi lệnh / đường dẫn / stderr: `Hết giờ` · `CLI báo lỗi` · `Mã thoát N` (phiên hỏng) · `Không push được` (git push lỗi, hoặc runner từ chối push vì chạm `agent-runner/` / agent đổi nhánh) · `Không tạo được PR` · `Không chạy được` (`WorkspaceRefused`) · `Runner lỗi` (ngoại lệ trong `processTask`). Lỗi **giữ** qua nhịp còn sống cho tới job kế (`working`) hoặc runner khởi động lại (`start` → `idle`); `idle()` khi đang lỗi không đổi gì; `clearError()` cho chỗ khác cần xoá. Việc bị bỏ vì không còn giao cho agent → `idle` như cũ. Job chat / họp không báo presence. Máy chủ bản cũ trả 400 cho `error` → ghi log một lần, gửi `idle` thay (vẫn thử `error` ở job hỏng sau).
- URL = `officehub.mcp_url` + `/presence`. Lỗi chỉ ghi log; 401 / 403 → ngừng báo cho agent đó (tài khoản chưa được đánh dấu bot).

## Kiểm thử

`tests/OfficeHub.Realtime.Tests/BotPresenceTests.cs` (6 test bận / rảnh), `BotPresenceReporterTests.Task_label_is_code_and_title`, `agent-runner/tests` (nhãn, gộp, 403, luồng job báo working → idle; TEST-121: error giữ qua idle / nhịp, job kế xoá, 400 → idle, hết giờ / không push / không chạy / không tạo PR trong `flow.test.ts`). E2E `scripts/dev/bot-presence-e2e.ts` — 24/24 (2026-11-13, sau khi bỏ suy từ cột).
