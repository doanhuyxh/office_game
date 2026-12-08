# Luồng hoạt động bot — cửa vào, đệm, hub xem

> Phần của [office-bots-activity.md](office-bots-activity.md) — cửa vào `/mcp/activity` và `/rt/internal/bot-activity-feed`, vòng đời đệm, phạm vi xem + hub `WatchBot`.

## Cửa vào

**`POST /mcp/activity`** (host Mcp, sau `BearerGate`, token AI của bot): body `{ events[] }` (không có `userId` — Mcp lấy từ token). Không token 401 · không phải bot 403 · > 5 lần / giây / token 429 · > 256 KB / JSON hỏng / rỗng / > 50 sự kiện / `kind` lạ / thiếu `id` → 400 cả lô · Realtime không nhận 503 · OK 204. Mcp không lưu, không ghi nội dung vào log / nhật ký AI. nginx web: `location = /mcp/activity` (`client_max_body_size 256k`).

**`POST /rt/internal/bot-activity-feed`** (nội bộ Mcp → Realtime): `{ userId, events[] }`, khoá `X-Internal-Key` = `Chat__McpToRealtimeKey` (trống → `Chat__InternalKey`); sai khoá 401, body ≤ 2 MB, cùng luật 400; OK `{ accepted, lastSeq }`. Realtime không kiểm cờ bot — Mcp phải. (Không nhầm với `/rt/internal/bot-activity` = báo presence.)

## Vòng đời đệm (`BotActivityFeed`, khoá theo bot)

- Mỗi bot **200 sự kiện gần nhất của phiên hiện tại** (tràn → bỏ cũ nhất).
- `session_start` → xoá đệm cũ rồi ghi. `session_end` → phát cho người xem rồi xoá đệm (xem sau = đệm rỗng).
- `BotSweeper` (15 s): bot offline (5 phút không gọi tool) hoặc đệm không có sự kiện mới quá 5 phút → xoá, phát `Cleared`.
- Móc: `Appended(userId, e)` (mới / cập nhật, gọi trong khoá bot — người nghe chỉ xếp hàng), `Cleared(userId)`; `Snapshot(userId)` cho người mới mở.

## Phạm vi xem + hub `/rt/hub/office` (`BotWatch`)

**Nghe được** (`OfficeMap.CanHear`, luật voice): cùng kênh voice (`VoiceAt`: phòng có tường chứa điểm, còn lại "open"); phòng `voice: "room"` → cả phòng; còn lại → ≤ `HearRange` **6 m** (PHẢI khớp `VOICE_FAR` FE). Đứng sát nhưng khác bên tường → không.

- `WatchBot(botUserId)` → `BotWatchDto { botId, name, busy, task, events[] }` (đệm hiện tại). Từ chối (HubException): chưa vào hub; không phải bot đang hiện trong 3D (người thật của tài khoản đang trong văn phòng); ngoài phạm vi → "Hãy lại gần hơn để xem". Mỗi kết nối xem **một** bot (gọi lại = đổi). `UnwatchBot()` / ngắt kết nối → thôi.
- `BotActivity(BotActivityDto { botId, events[], busy, task, cleared })` chỉ tới người đang xem bot đó, **gộp ≤ 4 lô / giây** (250 ms); `busy` / `task` đổi cũng đẩy lô (events có thể rỗng); `cleared` → FE xoá bảng.
- `BotWatchGuard` mỗi giây (không theo `Move`): ra ngoài **7 m** (+1 m) hoặc khác kênh quá **3 giây** → `BotWatchEnded(botId, "range")`; bot offline / người thật vào → `"offline"`; người xem rời hub → `"left"`. Sau đó không phát nữa.
