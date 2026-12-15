# Agent-runner: khởi động (log + bắt bù)

> Phần của [agent-runner.md](agent-runner.md) — log từng giai đoạn lúc khởi động (TEST-159) và bắt bù việc đang giao (TEST-158).

## Log lúc khởi động (TEST-159)

`Runner.start` log một dòng `khởi động n/6: …` **trước** mỗi giai đoạn (nhìn log biết đang ở bước nào / kẹt ở đâu): 1 đưa lại job chạy dở → 2 kiểm tra git + agent → 3 bật agent (trạng thái 3D + nghe Telegram, mỗi agent một dòng) → 4 bắt bù việc (hoặc ghi rõ đã tắt bằng cờ / cấu hình) → 5 gửi mức dùng AI + transcript tồn → 6 sẵn sàng (agent đang chạy, `maxParallel`). Trong giai đoạn 2, `checkAgents` nhận `progress: DoctorProgress` (`doctor/finding.ts`): `step` gọi trước từng kiểm tra (dòng `→ kiểm tra CLI …`, `→ chạy thử model … — có thể mất tới 2 phút`), `finding` gọi ngay khi có dòng ✔ / ⚠ / ✘ — không còn chờ kiểm tra xong mọi agent mới in. Thêm bước kiểm tra mới trong `diagnoseAgent` → gọi `report.step(...)` trước nó. Lệnh `doctor` / `run` không truyền `progress` (gom rồi in như cũ).

## Bắt bù lúc khởi động (TEST-158)

Mỗi lần `start` (chủ dự án chốt 2026-11-18), sau khi kiểm tra agent, runner gọi `Runner.catchUp` cho từng agent đang bật — chạy nền, không chặn listener: việc đang giao mà không có tin đánh thức (giao trước khi runner chạy, runner tắt quá 24 giờ, tin Telegram gửi lỗi) vẫn được làm.

1. MCP `list_my_tasks` → `pickStartupTasks` (`validator.ts`, hàm thuần) giữ việc `projectActive = true`, `waitingOn = 0`, `awaitingHuman = false`, theo thứ tự máy chủ trả (hạn). `awaitingHuman` = bot đã báo (chuyển / bình luận), chưa có người thật thao tác lại (`BotWaitRules`, TEST-157) — sau mỗi phiên runner đều bình luận kết quả nên việc vừa chạy (kể cả lỗi) không bị chạy lại tới khi người thật trả lời / trả việc.
2. Việc đã có job chờ / chạy → bỏ (`active`, không đánh dấu `rerun`). Mỗi việc còn lại đi qua `accept()` như tin đánh thức: hỏi lại `get_task`, khoá theo id việc.
3. Rào chắn (`policy.ts`): tối đa `STARTUP_CATCHUP_MAX` = 20 việc / agent / lần khởi động (phần còn lại lần sau); khoá có job kết thúc trong `STARTUP_RECENT_JOB_MIN` = 10 phút → bỏ (`store.finishedSince`, chống khởi động lại liên tục). OfficeHub bản cũ không trả `awaitingHuman` / tool lỗi → bỏ qua cả bước, log `warn`, runner vẫn chạy.
4. Log một dòng `bắt bù lúc khởi động` mỗi agent: `open`, `queued`, `active`, `notQueued`, `recent`, `awaitingHuman`, `blocked`, `inactive`, `invalid`, `overLimit`.

Nút "Đồng bộ việc" ở tab Job ([agent-runner-ui.md](agent-runner-ui.md)) chạy cùng lõi `Runner.syncTasks`, cùng rào chắn, kể cả khi đã tắt bắt bù lúc khởi động.

Tắt: `runner.startup_catchup: false` hoặc `start --no-catchup`. Lệnh `run` / `doctor` / `report` / `usage push` không bắt bù. Điểm yếu đã chấp nhận: người thật bình luận không @nhắc vào việc đang chờ duyệt → lần khởi động sau bot mở một phiên đọc và trả lời. Test: `validator.test.ts`, `catchup.test.ts`, `flow.test.ts` (start → chạy, khởi động lại không chạy lại, hai cách tắt).
