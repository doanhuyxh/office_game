# agent-runner: CLI hết hạn mức AI (usage limit)

> Về [agent-runner.md](agent-runner.md) · [README](README.md) · executor: [agent-runner-executor.md](agent-runner-executor.md) · giao diện web: [agent-runner-ui.md](agent-runner-ui.md)

CLI hết hạn mức (hết token của gói, hết credit, 429) không phải lỗi của việc: runner **hoãn rồi tự chạy lại**, không để việc đứng yên với một bình luận "phiên lỗi".

Code: `src/executor/limit.ts` (nhận diện), `src/core/limit.ts` (tạm nghỉ agent, lý do hoãn), `core/session.ts` (`Sessions.run` / `finish`), `runner.ts` (`heldByLimit`, `liftLimit`), `store.ts` (`retryLater`, `release`). Test: `tests/limit.test.ts`.

## Nhận diện

- Adapter gắn `errorKind = usage_limit` (hằng `USAGE_LIMIT`) + `retryAt` (ISO, nếu CLI có báo) qua `markUsageLimit(r, thông báo, mã HTTP?)`:
  - `codex`: `turn.failed` có thông báo giới hạn, vd `You’ve hit your usage limit. … try again at 4:33 PM.` (mẫu thật 2026-12-31, job TEST-354).
  - `claude`: dòng `result` lỗi có `api_error_status: 429` hoặc thông báo giới hạn (`… usage limit reached|<epoch>`, `… resets 4pm`).
  - `custom`: `is_error: true` + `summary` có thông báo giới hạn.
  - `cursor`, `antigravity`: chưa nhận diện (chưa có mẫu thật) → vẫn là phiên lỗi thường.
- Thông báo khớp: `usage limit`, `rate limit`, `hit your limit`, `limit reached`, `quota`, `out of usage`, `credit balance is too low`, `insufficient credits`.
- Giờ mở lại: `|<epoch 10 số>`; `try again at H:MM AM/PM` / `resets [at] H[:MM]am/pm` → **giờ của máy chạy runner**, đã qua giờ đó thì tính sang hôm sau. Dạng khác (kèm ngày, "in 3 days") → coi như không báo giờ.

## Sau phiên

1. `Sessions.run`: agent **tạm nghỉ** tới `giờ mở lại + USAGE_LIMIT_MARGIN_SEC` (60 giây). CLI không báo giờ (hoặc giờ đã qua) → lùi dần theo số lần hết hạn mức liên tiếp: `USAGE_LIMIT_RETRY_MIN` = 15 / 30 / 60 phút (từ lần 3 giữ 60). Một phiên thành công → xoá bộ đếm. Trạng thái tạm nghỉ chỉ ở bộ nhớ (`AgentState.limit`).
2. Job của phiên đó vẫn `failed` (giữ chi phí / token đã dùng, gửi `/mcp/usage` như thường), lý do `hết hạn mức AI — chạy lại sau HH:mm dd/MM`.
3. `Sessions.finish` xếp **job mới cùng việc** (`store.retryLater`): `not_before` = giờ hết tạm nghỉ, lý do `hết hạn mức AI — chờ chạy lại`. Áp cho job việc / theo dõi / chat; **lượt họp không xếp lại** (`finish(…, { retry: false })`, runner bỏ lượt thay như phiên lỗi).
4. Bình luận trên việc (việc + theo dõi): `**🤖 agent-runner** (NV) — HẾT HẠN MỨC AI, runner tự chạy lại sau HH:mm dd/MM` + dòng `- Lỗi CLI: <dòng đầu thông báo của CLI>`. Job chạy lại mà **vẫn hết hạn mức** → không bình luận nữa (`limitRepeat`: lý do hàng đợi của job là `hết hạn mức AI — chờ chạy lại`) — tránh rải bình luận và chạm giới hạn chuỗi bot.
5. Commit đã có trước khi hết hạn mức vẫn được push / tạo PR như phiên lỗi thường; lần chạy lại làm tiếp trên nhánh đó.
6. Văn phòng 3D: `error` = `Hết hạn mức AI` (giữ tới job kế).

Phiên mà CLI báo lỗi (`isError`, không riêng hết hạn mức) giờ có dòng `- Lỗi CLI: …` trong bình luận (dòng đầu `summary`, ≤ 300 ký tự, đã che bí mật); phiên chỉ thoát mã khác 0 hoặc hết giờ thì không có dòng này.

## Trong lúc tạm nghỉ

- Job khác của agent (trừ lượt họp) khi tới lượt bị hoãn tới giờ hết tạm nghỉ (`heldByLimit`, lý do `agent hết hạn mức AI — chờ mở lại`) — không mở phiên CLI, không bình luận. Lượt họp vẫn chạy (lỗi ngay → runner bỏ lượt thay, cuộc họp không kẹt).
- Runner khởi động lại: bộ nhớ mất nhưng job đã hoãn vẫn giữ `not_before`; job mới tới sẽ chạy thử một phiên, hết hạn mức thì tạm nghỉ lại.
- Giao diện web: thẻ agent ghi `Hết hạn mức AI · chạy lại sau …` + nút **Chạy lại ngay** (`POST /api/lift-limit { agent }`, chỉ `live`) → `runner.liftLimit`: xoá tạm nghỉ + bỏ `not_before` của các job đang hoãn vì hạn mức. Dùng khi vừa nạp thêm credit / đổi tài khoản.
- Không có trần số lần thử: không báo giờ thì mỗi 60 phút thử lại một phiên (hết hạn mức thì CLI lỗi ngay, không tốn gì). Muốn dừng hẳn → Huỷ job chờ ở tab Job.
