# Hub văn phòng 3D (`/rt/hub/office`)

> Phần của [office.md](office.md) — hub SignalR, quy tắc server, kiểm tra phiên, họ tên hiển thị.

## Hub `/rt/hub/office` (`Hubs/OfficeRoomHub.cs`, `[Authorize]`, MessagePack)

| Hướng | Tên | Dữ liệu |
| --- | --- | --- |
| server → client | `Welcome` | `{ selfId, mapName, players[] }` |
| | `PlayerJoined` / `PlayerLeft` | `PlayerDto { id, name, x, z, r, anim, look }` / `id` (`look` = nhân vật, [office-avatar.md](office-avatar.md)) |
| | `LookChanged` | `(id, look)` — ai đó đổi nhân vật |
| | `NameChanged` | `(id, name)` — HR đổi họ tên (TEST-69), phát cả văn phòng kể cả chính người đó → FE thay nhãn tên |
| | `Positions` | `PositionDto[]` — chỉ người đã đổi, phát mỗi 100ms (`Simulation/OfficeLoop.cs`) |
| | `Chat` | `{ id, name, text, at, channel: "office"\|"room", roomId?, roomName? }` — FE đăng ký rỗng, không dùng từ TEST-126 (khung chat 3D đọc qua hub chat) |
| | `Teleport` | `(x, z)` — kéo về vị trí hợp lệ |
| | `Kicked` | `reason` |
| client → server | `Move(x, z, r, anim)` | |
| | `SendChat(text)` / `SendRoomChat(text)` | toàn văn phòng / chỉ phòng có tường đang đứng — **FE không còn gọi** (TEST-125: HUD gửi qua hub chat `/rt/hub/chat`, [chat.md](chat.md)); giữ cho client khác (script e2e chat 3D từ TEST-128 đi qua hub chat) |
| | `RefreshLook()` | vừa lưu nhân vật → server đọc lại từ Api rồi phát `LookChanged` (1 lần / 2 s) |
| | `PinScreen` / `ClearScreen` / `GetScreen` ↔ `ScreenChanged` | chiếu tài liệu lên màn hình phòng: [office-documents.md](office-documents.md) |
| | `WatchBot(botUserId)` / `UnwatchBot()` ↔ `BotActivity`, `BotWatchEnded` | xem trực tiếp bot đang làm gì (TEST-95) — chỉ trong phạm vi nghe được (luật voice, server kiểm): [office-bots-activity.md](office-bots-activity.md) |

Quy tắc server:

| Tình huống | Xử lý |
| --- | --- |
| Cookie có `must_change_password` / `must_setup_2fa` | `Context.Abort()` ngay khi kết nối |
| Phiên không còn hợp lệ lúc kết nối (`SessionValidator` hỏi Api → 401/403) | `Kicked(SessionWatch.ExpiredReason)` rồi `Abort` |
| Cùng tài khoản kết nối lần 2 (kể cả từ thiết bị khác) | kết nối cũ nhận `Kicked("Tài khoản vừa đăng nhập ở nơi khác")`, bị `Abort` sau 500ms; thiết bị cũ **vẫn đăng nhập** web |
| `Move` tới ô bị chặn (ngoài sàn, tường, đồ vật — `OfficeMap.CanStand`; cho phép: đúng toạ độ bàn làm việc ±0,05, hoặc trong footprint đồ ngồi được `OfficeMap.Sittable` = chair / beanbag / loungeSofa / loungeSofaCorner — khớp `SITTABLE_PREFABS` ở FE) hoặc quãng đường > `7·min(dt, 1) + 2,5` (đứng yên lâu không tích quãng đường để dịch chuyển xa), hoặc toạ độ NaN / ∞ / anim > 2 (TEST-22). ⚠ Đừng siết thêm (dt 0,2 s, Slack theo nhịp, kiểm đoạn đi cắt tường): đã thử và làm kẹt nhân vật ở cửa phòng — tin vị trí đến dồn theo mạng, đường đi client làm mượt lướt sát góc tường | không cập nhật, gửi `Teleport` về vị trí cũ (NaN / anim lạ: bỏ qua). `SendChat`, `SendRoomChat`, `GetScreen`, `ClearScreen` chỉ nhận từ kết nối hiện tại (như `Move`) |
| `SendChat` | trim, rỗng → bỏ; cắt 200 ký tự; < 1 giây từ lần trước → `HubException("Gửi chậm lại một chút")`. Tin **được lưu** qua Api (module Chat, `ChatApi` bằng `Player.AuthCookie`) rồi `ChatFanout` phát lại (HUD 3D + web) — [chat.md](chat.md) |
| `SendRoomChat` | cùng giới hạn như `SendChat`; server tự xác định phòng theo vị trí (`RoomOf`), đứng ở khu mở → `HubException`; chỉ gửi cho người đang ở trong phòng đó lúc gửi; cũng được lưu (kênh phòng, người gửi tự thành thành viên). `Move` vào phòng có tường → báo Api cấp thành viên (không chặn) |
| Ngắt kết nối | `Presence.Remove(userId, connectionId)` chỉ xoá nếu đúng kết nối hiện tại, rồi gửi `PlayerLeft` |

### Kiểm tra phiên (`Auth/SessionValidator.cs`, `Auth/SessionWatch.cs`)

Realtime không đọc được dữ liệu tài khoản (ranh giới module) nên hỏi Api `GET {Realtime__ApiBaseUrl}/api/auth/me` bằng chính cookie `officehub.auth*` của người dùng (lưu ở `Player.AuthCookie` lúc kết nối):

| Khi | Kết quả |
| --- | --- |
| Kết nối hub, xin token voice | Api 401/403 → từ chối (voice trả 401) |
| `SessionWatch` mỗi `Realtime__SessionCheckSeconds` (30s) cho mọi người online | 401/403 (gồm phiên thiết bị bị thu hồi — [auth-devices.md](auth-devices.md)) → `Kicked("Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại.")`, `Abort` sau 500ms; `fullName` khác `Player.Name` → cập nhật + `NameChanged` |
| Api không trả lời / 5xx | `Unknown` → **cho qua** (ghi log `WRN`), để Api restart không đá cả văn phòng |

**Họ tên hiển thị** (nhãn 3D, tên voice LiveKit) lấy từ `fullName` của `/api/auth/me` (`SessionValidator.CheckWithProfileAsync`), **không** từ claim `FullName` trong cookie (cookie cũ có thể còn tên trước khi HR sửa); Api không trả được → dùng claim. Voice dùng `Player.Name`.

Bot (agent AI qua MCP) cũng hiện trong văn phòng (`PlayerDto.bot` / `status`, sự kiện `BotStatus`) → [office-bots.md](office-bots.md).

Tên hiển thị = claim `full_name`. `anim` (byte) chỉ chuyển tiếp: 0 đứng, 1 đi, 2 ngồi. Không làm (chủ dự án bỏ): trạng thái "Vắng" / nghỉ phép trên avatar, gán chỗ ngồi. Realtime **chưa** phát sự kiện presence sang Attendance.
