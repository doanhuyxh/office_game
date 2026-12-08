# Bot cần chú ý — front-end

> Phần của [office-bots-attention.md](office-bots-attention.md) — giao diện (store, 3D, bản đồ nhỏ, thanh trạng thái) của bot lỗi / chờ người.

## Front-end (TEST-122) — `frontend/src/features/office/`

- **Kiểu / hub**: `types/office.types.ts` (`BotAlertDto`, `BotAlertItemDto`, `PlayerDto.alert`), `api/officeHub.ts` handler `botAlert(id, alert | null)`.
- **Store** `office.store.ts`: `alerts: Record<id, { name, alert }>` — điền từ `PlayerDto.alert` (Welcome xoá hết rồi dựng lại, PlayerJoined), `BotAlert`, gỡ khi `PlayerLeft`, đổi tên theo `NameChanged`.
- **3D** `engine/avatar.ts` `setAlert('error' | 'waiting' | null)`: vòng dưới chân bán kính 0,56–0,68 m (ngoài vòng xanh "của tôi" / "đang nói") — đỏ `#ef4444` nhấp nháy (lỗi), vàng `#f59e0b` đứng yên (chờ người). Bong bóng theo ký hiệu đầu dòng server đặt: `⚠` nền đỏ, `⏳` nền vàng chữ tối (cao 0,21 m, ≤ 32 ký tự); còn lại tím như cũ (0,17 m, ≤ 24). `OfficeScene.setAlert(id, kind)` như `setStatus` (avatar bot / người thật cùng tài khoản / mình), `upsertOther(…, alert)` giữ cảnh báo khi dựng lại avatar, `walkToPlayer(id)`, `snapshot()` kèm `bot` + `alert`.
- **Bản đồ nhỏ**: người thật cam, bot tím, bot chờ người vàng (to hơn), bot lỗi đỏ viền trắng nhấp nháy — vẽ sau cùng.
- **Thanh trạng thái** (`components/bot-attention`): `N người online · M AI · 1 lỗi · 2 chờ duyệt` (chỉ phần > 0; "chờ người" khi có việc chờ phản hồi; bot vừa lỗi vừa chờ đếm vào lỗi). Bấm → bảng nhỏ (lỗi trước, theo tên): ⚠ / ⏳ + tên bot (bấm → `walkToPlayer`), các việc `mã · tên · Chờ duyệt / Chờ phản hồi / loại lỗi` (loại lỗi lấy từ `alert.text`) — bấm mở `link` ở tab mới (chỉ link bắt đầu bằng `/`). Văn bản thuần; đóng ✕ / Esc / bấm ra ngoài (bấm bản đồ nhỏ / camera không đóng). Bảng portal vào `.hud`, mở sang trái cột bản đồ nhỏ / voice (biến CSS `--minimap-w` / `--voice-w`), không che bản đồ (TEST-130); điện thoại ≤ 640 px: trượt từ dưới lên, đáy trên nút camera, đỉnh dưới bản đồ; vùng bấm ≥ 44 px khi cảm ứng.
