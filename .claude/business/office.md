# Văn phòng 3D & realtime (OfficeHub.Realtime)

> Nguồn sự thật là code (`backend/src/OfficeHub.Realtime/`, `frontend/src/features/office/`, `shared/office-map.json`); nếu code khác tài liệu, tin code và sửa tài liệu. Về [README.md](README.md).

Host riêng, port dev 5090, route `/rt/*`. Không có DB: mọi trạng thái nằm trong RAM (`Simulation/Presence.cs`). Đăng nhập bằng cookie do Api cấp ([auth.md](auth.md#cookie-buildingblocksauthauthcookiecs)).

## Bản đồ v2 (`shared/office-map.json`, schema `shared/schemas/office-map.schema.json`)

Mặt bằng **68 × 30 m (2 040 m²)** = lõi 50 × 30 m chủ dự án duyệt 2026-11-06 (bố trí + lý do: `design/office-1500m2-proposal.md`) + **cánh đông "Nội dung số" x 50–68** (cùng ngày, vào từ Pantry): Studio Nội dung (`studio`, 14 chỗ `ND-xx`, zone `dept-studio`, kênh voice riêng nghe theo khoảng cách), Phòng quay (`film-main`), Livestream 1 / 2 (`live-1`, `live-2`), Phòng thu âm (`recording`) — 4 phòng này `kind: "studio"` + `voice: "room"` (như phòng họp nhưng **không** đặt lịch qua Meetings), Khu chuẩn bị Studio (`studio-prep`, mở) ( bản 24 × 16 cũ: `design/office-3d-proposal.md`). File JSON **sinh bởi `design/tools/gen-map-1500.ts`** → sửa script, không sửa tay JSON (quy trình: `design/README.md`). Đơn vị mét, gốc góc tây-bắc, x sang đông, z xuống nam.

- `rooms[]` (kind office / meeting / booth / open / lounge / lobby / pantry / studio, `zone`, `walls`, `glass`, `doors[]` {side, at, w}, `voice: "room"`), `areas[]` (khu phòng ban trong khu mở, `dept`), `seats[]` (114 chỗ, id `KTH-01`…, `MR-xx` = chỗ chưa gán phòng ban, `KT-01..04` = Kế toán (x 35–40), `YT-01..08` = phòng yên tĩnh (x 40–50, đổi 2026-11-09), `ND-xx` = Studio Nội dung; `facing` n/s/e/w), `objects[]` (`prefab`, w×d, `rot`, `solid`, `action` / `interact`), `outerDoors`, `spawn`, `grid` = 0,5.
- **Lưới va chạm** sinh khi tải (không lưu): ô bị chặn nếu giao tường (dải ±0,05 m dọc cạnh phòng có `walls` + cạnh sàn, trừ cửa) hoặc đồ vật `solid`. Code **giống hệt** ở FE `engine/navGrid.ts` và server `Simulation/NavGrid.cs`.
- **Sửa bản đồ**: sửa JSON → `bun design/tools/render-plan.ts` (vẽ `design/floor-plan.svg`, ghi `shared/office-map.grid.txt`, báo lỗi: cửa không căn lưới / rộng < 1 m, ghế bị chắn, phòng / ghế / máy chấm công không đi tới được, id trùng → exit 1). Test `tests/OfficeHub.Realtime.Tests` so lưới C# với `office-map.grid.txt` → quên chạy script hoặc 2 bản code lệch là test fail.
- `departments.MapZone` = `areas[].id` hoặc `rooms[].zone` (danh sách chọn: `features/employees/utils/mapZones.ts`). Phòng ban thử: `dept-bgd`, `dept-hcns`, `dept-kt`, `dept-kd`, `dept-kth`, `reception`; thêm `quiet` (Phòng yên tĩnh, không gán phòng ban), `dept-studio` (Studio Nội dung — gán cho phòng ban nội dung số khi tạo). Phòng họp: `meeting-hall` (20), `meeting-large` (10), `meeting-small` (6); 4 phòng gọi `booth-1..4`.
- Realtime đọc qua `Realtime__MapPath` (`OfficeMap.Load`, bắt buộc `version: 2`), FE import `@shared/office-map.json`. Docker image Realtime copy thư mục `shared/`.

## Chi tiết

| Phần | File |
| --- | --- |
| Hub `/rt/hub/office`, quy tắc server, kiểm tra phiên | [office-hub.md](office-hub.md) |
| Voice (LiveKit, `VoiceGuard`) | [office-voice.md](office-voice.md) |

## Front-end

Engine 3D, HUD, điều khiển, quy tắc khi sửa: [office-engine.md](office-engine.md).

### Chấm công trong 3D

- Đứng cách object có `action` < 1.8 → `onNearAction("attendance.checkin")` → HUD hiện "Máy chấm công · bấm E để chấm công vào/ra".
- Phím `E` khi đang gần (và không đang ngồi; ngoài ra `E` = ngồi / đứng), hoặc bấm nút HUD (`data-testid="office-check"`) → `useCheck().mutate('office3d')` từ `@/features/attendance` (gọi REST `/api/attendance/check`, **không** qua hub). Quy tắc chấm công: [attendance.md](attendance.md).
- `noProfile` → nút hiện "Không chấm công" và bị tắt.
