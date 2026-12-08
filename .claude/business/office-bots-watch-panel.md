# Bảng "Màn hình của bot" — thành phần và hành vi

> Phần của [office-bots-watch.md](office-bots-watch.md) — bảng nổi `BotActivityPanel` (TEST-98): đầu bảng, thân cuộn, từng loại sự kiện, vị trí / đổi cỡ, màu, `data-testid`.

## Bảng "Màn hình của bot" (TEST-98)

`BotActivityPanel({ view, onClose })` — mở khi `view` khác null; đóng: nút ✕, phím `Esc` (bỏ qua khi đang có hộp thoại hoặc đang gõ trong ô nhập), server ngắt (`BotWatchEnded` → hook đặt `view = null`).

- **Đầu bảng**: avatar chữ cái + tên bot, nhãn **● Trực tiếp** (chỉ khi `busy = true`, chưa có `session_end`, không đang kết nối lại), dòng trạng thái có **chấm màu** (TEST-190, `office-bot-dot`, `data-tone` trên bảng): xám xoay "Đang kết nối…" · xanh "Đang làm · MÃ · việc" · vàng `--warning` "Đang rảnh" · đỏ "Mất kết nối, đang thử lại…", dòng phụ `model · thời gian đã chạy · N lượt · $chi phí` (thời gian = `startedAt` → giờ máy, đếm mỗi giây; có `endedAt` thì đứng yên; lệch đồng hồ máy người xem → lệch vài giây, chấp nhận).
- **Thân** (`.bot-act-log`): đang ở cuối (cách đáy ≤ 32 px) → sự kiện mới tự cuộn xuống; người xem cuộn lên → **không** kéo xuống, hiện nút "↓ Về mới nhất". Đổi bot → bám cuối lại.
- **Từng loại sự kiện** (`BotActivityEvent`, `memo` — sự kiện không đổi không vẽ lại):

| `kind` | Vẽ |
| --- | --- |
| `command` | Khối terminal **luôn nền tối**, chữ mono: `title` (mờ) + `$ text`; `ok` và `output` đều chưa có + phiên còn chạy → dấu quay; `output` → dưới vạch đứt, > 12 dòng thì chỉ hiện **12 dòng cuối** (lỗi thường ở cuối) + nút "Xem cả N dòng"; `ok = false` → viền đỏ + nhãn "lỗi" |
| `file_edit` / `file_write` | Đường dẫn + diff: dòng `+` xanh, `-` đỏ, `@@` mờ; > 12 dòng → 12 dòng đầu + nút mở |
| `file_read` / `search` / `tool` (+ loại lạ) | Một dòng: biểu tượng + đường dẫn / mẫu tìm / tiêu đề tool + chữ phụ |
| `thinking` | Nhãn "💭 Suy nghĩ" + chữ nghiêng mờ, > 12 dòng thu gọn |
| `say` | Component `Markdown` chung với `noImages` |
| `session_start` / `session_end` | Vạch ngăn: tên việc · model / tiêu đề · lượt · chi phí |

- **Rỗng / đang kết nối / chậm + Thử lại / mất kết nối giữa chừng / chiều cao khi trống** (TEST-190): [office-bots-watch-states.md](office-bots-watch-states.md).
- **Không tin nội dung**: mọi chuỗi là nút chữ của React — không `dangerouslySetInnerHTML`, không tự biến chuỗi thành link / ảnh; `say` qua `Markdown` (không HTML thô, không tải ảnh, link chỉ mở khi người xem bấm). Thẻ `<script>` / `<img onerror>` hiện nguyên văn.
- **Vị trí** (máy tính > 640 px — TEST-102): bảng nổi dùng chung hook `use-floating-panel` với chat nổi TEST-90 (không có hook thứ hai). Kéo bằng **thanh đầu bảng** (`.bot-act-head`, `office-bot-drag`; hook bỏ qua nhấn trên `button / input / a` → nút Đóng không khởi động kéo; hàng tab, dòng phụ, thân ngoài vùng kéo → bấm / cuộn / chọn chữ bình thường). Đổi cỡ bằng tay nắm góc dưới phải (`office-bot-resize`): nhỏ nhất 320 × 220, to nhất = vùng nhìn trừ lề 8 px; thân `flex: 1` cuộn, `pre` / diff xuống dòng → không tràn; đổi cỡ giữ "ở cuối → bám cuối, đã cuộn lên → đứng yên". Luôn trong vùng nhìn: đổi cỡ cửa sổ / xoay / bàn phím ảo → `fit` của hook (giá trị đã lưu không còn vừa → tạm về mặc định, màn hình rộng lại → về chỗ đã lưu). Cảm ứng: pointer events + `touch-action: none` ở thanh kéo và tay nắm; pointer capture giữ sự kiện trên bảng → kéo không làm nhân vật đi / camera xoay. Mặc định: cột bên phải sát trái bản đồ nhỏ, không lấn quá tâm màn hình + 40 px. Nhớ **chỉ vị trí / kích thước** theo trình duyệt ở localStorage `officehub.office.agent-screen-panel` (mở bot khác / tải lại vẫn dùng; không chứa sự kiện). Điện thoại (≤ 640 px): rộng hết màn hình dưới hàng thẻ trên cùng như `ScreenDocPanel`, không kéo / đổi cỡ.
- **Màu**: token theme app (`--background`, `--foreground`, `--muted`, `--border`, `--destructive`, `--success`, `--info`) → theo sáng / tối như `.screen-doc-md`; không dùng `color-mix()` (Safari cũ — [pitfalls.md](../architecture/pitfalls.md)).
- `data-testid`: `office-bot-watch` (+ `data-bot`, `data-live`), `office-bot-drag`, `office-bot-watch-state`, `office-bot-watch-close`, `office-bot-live`, `office-bot-elapsed`, `office-bot-log`, `office-bot-empty`, `office-bot-latest`, `office-bot-fold`, `office-bot-running`, `office-bot-resize`, TEST-190: `office-bot-dot`, `office-bot-connecting`, `office-bot-slow`, `office-bot-retry`, `office-bot-waiting`, `office-bot-reconnect-bar`, `office-bot-skeleton`; dòng `.bot-watch-line[data-id][data-kind]` (+ `.err`), dòng phụ `.bot-watch-meta`.
- Tab "File đã sửa" (TEST-100, `components/bot-file-list/`): [office-bots-watch-files.md](office-bots-watch-files.md).
- e2e: `bot-watch-e2e.ts` (mục `[127]` menu bấm nhân vật; mục `[190]` trạng thái kết nối — chặn khung `WatchBot` để giả kết nối chậm, `Network.setBlockedURLs` + đóng socket để giả mất kết nối) — chạy lại sau khung chat 3D mới (TEST-128): 143/143 (2026-11-16); luồng Nhắn tin riêng → chat 3D đầy đủ ở `office-chat-full-e2e.ts`.
